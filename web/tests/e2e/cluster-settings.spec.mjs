// Exercises A9's static route and previews cluster configuration using a fixture binding.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/admin/settings/";
const settingsURL = "/api/v1/admin/settings";
const csrf = "cluster-settings-test-token";
const node = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", name: "atlas-1", role: "voter", is_leader: true,
  preferred_control: true, leader_rank: 2, health: "ready", cpu_threads: 24, ram_mib: 65536,
  joined_at: "2026-12-19T08:22:00Z",
};
const defaults = [
  ["Number of control nodes", "3"], ["Promote a stand-in after (min)", "5"],
  ["Lease duration (s)", "4"], ["Election timeout (s)", "6"], ["Clock drift margin (s)", "0.5"],
  ["Full resolution (days)", "7"], ["Hourly averages (days)", "365"],
];
const addresses = {
  vip_address: "198.51.100.14",
  nephos_vip: { address: "203.0.113.12", prefix_len: 27, vlan_id: 32 },
};
const field = (page, name) => page.getByRole("spinbutton", { name, exact: true });
const clusterSave = page => page.getByRole("button", { name: "Save cluster configuration" });
const metricsSave = page => page.getByRole("button", { name: "Save monitoring history" });
const serviceAddresses = page => page.getByRole("region", { name: "Service addresses" });

async function screenshot(page, name, fullPage = false) {
  const dir = process.env.CLUSTER_SETTINGS_SCREENSHOT_DIR;
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(dir, name + ".png"), fullPage });
}

async function mockDashboard(page, isAdmin = true) {
  const state = { reads: 0, patches: [], metrics: {}, tag: '"metrics-1"' };
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname === "/api/v1/auth/session") return route.fulfill({ json: {
      is_admin: isAdmin, expires_at: "2099-12-19T08:22:00Z", auth: "session", csrf_token: csrf,
      account: { id: node.id, kind: "local", display_name: "Cluster admin", username: "cluster-admin" },
    } });
    if (pathname === "/api/v1/auth/config") return route.fulfill({ json: {
      cluster_name: "Atlas Lab", nephos_version: "0.2.0", sso: { enabled: false },
    } });
    if (pathname === "/api/v1/admin/cluster") return route.fulfill({ json: {
      status: {
        quorum: "holds", voters_up: 1, voters: 1, nodes: 1, nodes_up: 1, status: "healthy",
        leader: { id: node.id, name: node.name },
      }, capacity: {}, nodes: [node],
    } });
    if (pathname !== settingsURL) return route.fulfill({ status: 404 });
    if (request.method() === "GET") state.reads++;
    if (request.method() === "PATCH") {
      const body = request.postDataJSON();
      const headers = request.headers();
      state.patches.push({ body, headers });
      if (headers["if-match"] !== state.tag) return route.fulfill({ status: 412 });
      state.metrics = { ...state.metrics, ...body.metrics };
      state.tag = '"metrics-saved"';
    }
    return route.fulfill({ json: { metrics: state.metrics }, headers: { ETag: state.tag } });
  });
  return state;
}

let bundle;

const stubNextNavigation = {
  name: "stub-next-navigation",
  setup(build) {
    // A9 uses a public RouteShell, so project routing never runs in the preview.
    build.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "next-navigation", namespace: "preview" }));
    build.onLoad({ filter: /.*/, namespace: "preview" }, () => ({
      contents: "export function useSearchParams() { throw new Error('Unexpected project routing in A9'); }",
    }));
  },
};

async function openClusterFixture(page, config = addresses) {
  // The checked-in client lacks getClusterConfig and updateClusterConfig. Exercise the same
  // feature owner and view using an in-browser fixture binding until the contract is generated.
  bundle ??= build({
    stdin: { loader: "tsx", resolveDir: fileURLToPath(new URL("../..", import.meta.url)), contents: `
      import { createRoot } from "react-dom/client";
      import { ToastProvider } from "./components/feedback/toast";
      import { ApiError } from "./data/client";
      import { SettingsView } from "./app/admin/settings/settings-view";
      import { useClusterSettings } from "./app/admin/settings/use-cluster-settings";
      const binding = {
        getClusterConfig: () => globalThis.readClusterFixture(),
        async updateClusterConfig(input) {
          const { status, violations, data } = await globalThis.writeClusterFixture(input);
          if (status) throw new ApiError(status, "a9-preview", violations);
          return data;
        },
      };
      function Preview() { return <SettingsView {...useClusterSettings(binding)} />; }
      createRoot(document.getElementById("preview")).render(<ToastProvider><Preview /></ToastProvider>);
    ` },
    bundle: true, write: false, jsx: "automatic", loader: { ".css": "empty" }, plugins: [stubNextNavigation],
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const [html, script] = await Promise.all([
    readFile(new URL("../../out/admin/settings/index.html", import.meta.url), "utf8"), bundle,
  ]);
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles?.length).toBeGreaterThan(0);
  const state = { reads: 0, patches: [], config, tag: '"cluster-1"', reject: undefined };
  await mockDashboard(page);
  await page.exposeFunction("readClusterFixture", () => {
    state.reads++;
    return { ...state.config, etag: state.tag };
  });
  await page.exposeFunction("writeClusterFixture", ({ etag, ...patch }) => {
    state.patches.push({ etag, patch });
    if (etag !== state.tag) return { status: 412 };
    if (state.reject) return { status: state.reject, violations: state.reject === 422 ? [
      { field: "/election_timeout_ms", message: "Choose another election timeout." },
      { field: "/lease_ms", message: "Choose another lease duration." },
    ] : [] };
    state.config = { ...state.config, ...patch };
    state.tag = '"cluster-saved"';
    return { data: { ...state.config, etag: state.tag } };
  });
  await page.route("**/a9-preview.js", route => route.fulfill({
    contentType: "text/javascript", body: script.outputFiles[0].text,
  }));
  await page.route("**/a9-preview/", route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>A9 cluster settings preview</title>${styles.join("")}
      <script defer src="/a9-preview.js"></script></head><body><div id="preview"></div></body></html>`,
  }));
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/a9-preview/");
  await expect.poll(async () => (await field(page, "Lease duration (s)").count()) > 0 || errors.length > 0).toBe(true);
  expect(errors).toEqual([]);
  await expect(field(page, "Lease duration (s)")).toBeVisible();
  return state;
}

async function expectNoOverflow(page) {
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth))
    .toBe(await page.evaluate(() => globalThis.document.documentElement.clientWidth));
}

async function expectRenderedFonts(page) {
  await page.evaluate(() => globalThis.document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  // The shared export ships Inter and uses the platform's monospace fallback for code.
  for (const [selector, family] of [[".cluster-settings-main h1", /^Inter/], [".cluster-settings-addresses code", /mono|courier/i]]) {
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts.map(font => font.familyName).join(", ")).toMatch(family);
  }
  await cdp.detach();
}

test("the A9 preview shows schema defaults, identity and dedicated read-only addresses in both themes and at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const state = await openClusterFixture(page);
  for (const [label, value] of defaults) await expect(field(page, label)).toHaveValue(value);
  for (const section of ["Control nodes", "Leader lease", "Network", "Monitoring history", "Service addresses"]) {
    await expect(page.getByRole("heading", { name: section, exact: true })).toBeVisible();
  }
  await expect(page.getByRole("radio", { name: "1500", exact: true })).toBeChecked();
  await expect(page.getByText("Atlas Lab", { exact: true })).toBeVisible();
  await expect(page.getByRole("row", { name: "atlas-1 2" })).toBeVisible();
  await expect(serviceAddresses(page)).toContainText("198.51.100.14");
  await expect(serviceAddresses(page)).toContainText("203.0.113.12/27");
  await expect(serviceAddresses(page)).toContainText("VLAN 32");
  await expect(serviceAddresses(page).locator("input")).toHaveCount(0);
  await expect(clusterSave(page)).toBeDisabled();
  await expect(metricsSave(page)).toBeDisabled();
  await expectRenderedFonts(page);
  await expectNoOverflow(page);
  await screenshot(page, "light-1440", true);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveCSS("background-color", "rgb(19, 20, 22)");
  await expectNoOverflow(page);
  await screenshot(page, "dark-1440", true);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await expectNoOverflow(page);
  await screenshot(page, "narrow-320", true);
  await page.getByRole("link", { name: "Cluster", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(field(page, "Number of control nodes")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(field(page, "Promote a stand-in after (min)")).toBeFocused();
  expect(state.patches).toEqual([]);
});

test("explicit shared and omitted VIPs produce different read-only values", async ({ page }) => {
  const state = await openClusterFixture(page, { vip_address: addresses.vip_address, nephos_vip: null });
  await expect(serviceAddresses(page)).toContainText("Shared with Strata");
  state.config = {};
  await page.reload();
  await expect(field(page, "Lease duration (s)")).toBeVisible();
  await expect(serviceAddresses(page).getByText("Unavailable", { exact: true })).toHaveCount(2);
  expect(state.patches).toEqual([]);
});

test("422 focuses the first inline field and an explicit retry patches only changed fields", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const state = await openClusterFixture(page);
  state.reject = 422;
  const lease = field(page, "Lease duration (s)");
  const election = field(page, "Election timeout (s)");
  await lease.fill("4.25");
  await election.fill("7");
  await clusterSave(page).click();
  await expect(lease).toBeFocused();
  await expect(lease).toHaveAccessibleDescription("Choose another lease duration.");
  await expect(election).toHaveAccessibleDescription("Choose another election timeout.");
  await expect(lease).toHaveValue("4.25");
  await expect(election).toHaveValue("7");
  await expect(serviceAddresses(page)).toContainText("203.0.113.12/27");
  await screenshot(page, "rejected-save-1440", true);
  expect(state.patches).toEqual([{ etag: '"cluster-1"', patch: { lease_ms: 4250, election_timeout_ms: 7000 } }]);
  await lease.fill("4.5");
  await expect(lease).toBeFocused();
  await expect(lease).not.toHaveAttribute("aria-invalid", "true");
  await expect(election).toHaveAttribute("aria-invalid", "true");
  state.reject = undefined;
  await clusterSave(page).click();
  await expect(page.getByText("Cluster configuration saved.", { exact: true })).toBeVisible();
  expect(state.patches).toHaveLength(2);
  expect(state.patches[1]).toEqual({ etag: '"cluster-1"', patch: { lease_ms: 4500, election_timeout_ms: 7000 } });
});

test("412 refreshes the cluster tag, read-only addresses and untouched values while keeping the draft", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const state = await openClusterFixture(page);
  state.config = { vip_address: "198.51.100.19", nephos_vip: null, lease_ms: 4700, election_timeout_ms: 8000 };
  state.tag = '"cluster-new"';
  await field(page, "Lease duration (s)").fill("4.5");
  await clusterSave(page).click();
  await expect(page.getByText(/Cluster configuration changed since you opened/)).toBeVisible();
  await expect(field(page, "Lease duration (s)")).toHaveValue("4.5");
  await expect(field(page, "Election timeout (s)")).toHaveValue("8");
  await expect(serviceAddresses(page)).toContainText("198.51.100.19");
  await expect(serviceAddresses(page)).toContainText("Shared with Strata");
  await screenshot(page, "stale-412-1440", true);
  expect(state.reads).toBe(2);
  expect(state.patches).toHaveLength(1);
  await clusterSave(page).click();
  await expect(page.getByText("Cluster configuration saved.", { exact: true })).toBeVisible();
  expect(state.patches[1]).toEqual({ etag: '"cluster-new"', patch: { lease_ms: 4500 } });
});

test("403 and 409 leave the cluster draft editable", async ({ page }) => {
  const state = await openClusterFixture(page);
  const lease = field(page, "Lease duration (s)");
  await lease.fill("4.25");
  for (const [status, message] of [[403, /no longer have permission/], [409, /current state conflicts/]]) {
    state.reject = status;
    await clusterSave(page).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(message);
    await expect(lease).toHaveValue("4.25");
    await expect(lease).toBeEditable();
  }
  expect(state.patches).toHaveLength(2);
});

test("the exported A9 route saves only changed monitoring fields with If-Match and recovers from a stale tag", async ({ page }) => {
  const state = await mockDashboard(page);
  await page.goto(path);
  await expect(page.getByRole("heading", { name: "Cluster settings", exact: true })).toBeVisible();
  const full = field(page, "Full resolution (days)");
  const hourly = field(page, "Hourly averages (days)");
  await expect(full).toHaveValue("7");
  await expect(hourly).toHaveValue("365");
  state.tag = '"metrics-new"';
  state.metrics = { hourly_days: 400 };
  await full.fill("9");
  await metricsSave(page).click();
  await expect(page.getByText(/Monitoring history changed since you opened/)).toBeVisible();
  await expect(full).toHaveValue("9");
  await expect(hourly).toHaveValue("400");
  expect(state.reads).toBe(2);
  expect(state.patches).toHaveLength(1);
  await metricsSave(page).click();
  await expect(page.getByText("Monitoring history saved.", { exact: true })).toBeVisible();
  expect(state.patches.map(call => call.body)).toEqual([{ metrics: { full_days: 9 } }, { metrics: { full_days: 9 } }]);
  expect(state.patches.map(call => call.headers["if-match"])).toEqual(['"metrics-1"', '"metrics-new"']);
  expect(state.patches[1].headers["x-csrf-token"]).toBe(csrf);
  expect(state.patches[1].headers["content-type"]).toBe("application/merge-patch+json");
  await page.reload();
  await expect(full).toHaveValue("9");
  expect(state.patches).toHaveLength(2);
});

test("a non-admin session makes no Settings read and renders no editing form", async ({ page }) => {
  const state = await mockDashboard(page, false);
  await page.goto(path);
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Only administrators can change cluster settings.");
  await expect(page.getByRole("form")).toHaveCount(0);
  expect(state.reads).toBe(0);
  expect(state.patches).toEqual([]);
});
