// Exercises the exported A9 cluster settings route and its A48 timing states.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";

const path = "/admin/settings/";
const settingsURL = "/api/v1/admin/settings";
const clusterConfigURL = "/api/v1/admin/cluster/config";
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
const leaseGroup = page => page.getByRole("region", { name: "Leader lease", exact: true });
const scale = page => leaseGroup(page).getByRole("figure", { name: "Leader lease timing scale" });
const refusal = page => leaseGroup(page).getByRole("region", { name: "Changes were not saved" });

async function screenshot(page, name, fullPage = false, dir = process.env.CLUSTER_SETTINGS_SCREENSHOT_DIR) {
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(dir, name + ".png"), fullPage });
}

const a48Screenshot = (page, name) => screenshot(page, "a48-" + name, true, process.env.A48_SCREENSHOT_DIR ?? "");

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

async function openClusterFixture(page, config = addresses) {
  const state = { reads: 0, patches: [], config, tag: '"cluster-1"', reject: undefined };
  await mockDashboard(page);
  await page.route(`**${clusterConfigURL}`, route => {
    const request = route.request();
    if (request.method() === "GET") state.reads++;
    if (request.method() === "PATCH") {
      const etag = request.headers()["if-match"];
      const patch = request.postDataJSON();
      state.patches.push({ etag, patch });
      if (etag !== state.tag) return route.fulfill({ status: 412 });
      if (state.reject) return route.fulfill({
        status: state.reject, contentType: "application/problem+json", json: {
          request_id: "a48-test-request",
          violations: state.reject === 422 ? [
            { field: "/election_timeout_ms", code: "invalid", message: "Choose another election timeout." },
            { field: "/lease_ms", code: "invalid", message: "Choose another lease duration." },
          ] : [],
        },
      });
      state.config = { ...state.config, ...patch };
      state.tag = '"cluster-saved"';
    }
    return route.fulfill({ json: state.config, headers: { ETag: state.tag } });
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(path);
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

test("A9 shows safe defaults, identity and dedicated read-only addresses in both themes and at 320px", async ({ page }) => {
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
  await expect(scale(page).getByRole("definition")).toHaveText(["4 s", "0.5 s", "6 s", "4.5 s"]);
  await expect(scale(page)).toHaveAccessibleDescription("Lease and drift are 1.5 s below the timeout.");
  await expect(leaseGroup(page).getByRole("status")).toHaveCount(0);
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

test("A48 blocks an unsafe draft, shows overflow in both themes and at 320px, and saves after correction", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const state = await openClusterFixture(page);
  const lease = field(page, "Lease duration (s)");
  const election = field(page, "Election timeout (s)");
  const drift = field(page, "Clock drift margin (s)");
  await lease.fill("5.6");
  const warning = leaseGroup(page).getByRole("status");
  const diagnosis = "Lease plus drift is 6.1 s, above the 6 s timeout.";
  const correction = "Reduce the lease to less than 5.5 s or increase the timeout above 6.1 s.";
  await expect(warning.getByText(diagnosis, { exact: true })).toBeVisible();
  await expect(warning.getByText(correction, { exact: true })).toBeVisible();
  await expect(clusterSave(page)).toBeDisabled();
  await expect(clusterSave(page)).toHaveAccessibleDescription(`${diagnosis} ${correction}`);
  await expect(scale(page)).toHaveAccessibleDescription("Lease and drift exceed the timeout by 0.1 s.");
  await expect(scale(page).locator(".cluster-settings-overflow-bar")).toBeVisible();
  await expect(serviceAddresses(page)).toContainText("203.0.113.12/27");
  await page.getByRole("form", { name: "Cluster configuration" }).dispatchEvent("submit");
  await expect(lease).toHaveValue("5.6");
  await expect(lease).toBeEditable();
  await expect(election).toBeEditable();
  await expect(drift).toBeEditable();
  await expectNoOverflow(page);
  await a48Screenshot(page, "unsafe-light-1440");

  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveCSS("background-color", "rgb(19, 20, 22)");
  await expectNoOverflow(page);
  await a48Screenshot(page, "unsafe-dark-1440");

  await page.setViewportSize({ width: 320, height: 900 });
  await expectNoOverflow(page);
  await page.emulateMedia({ colorScheme: "light" });
  await expectNoOverflow(page);
  await a48Screenshot(page, "unsafe-narrow-320");
  expect(state.patches).toEqual([]);

  await election.fill("6.101");
  await expect(warning).toHaveCount(0);
  await expect(scale(page)).toHaveAccessibleDescription("Lease and drift are 0.001 s below the timeout.");
  await clusterSave(page).click();
  await expect(page.getByText("Cluster configuration saved.", { exact: true })).toBeVisible();
  expect(state.patches).toEqual([{ etag: '"cluster-1"', patch: { lease_ms: 5600, election_timeout_ms: 6101 } }]);
});

test("A48 treats equality as unsafe and enables an explicit save one millisecond below it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const state = await openClusterFixture(page);
  const lease = field(page, "Lease duration (s)");
  await lease.fill("5.5");
  await expect(leaseGroup(page).getByRole("status")).toContainText("Lease plus drift is 6 s, equal to the 6 s timeout.");
  await expect(leaseGroup(page).getByRole("status")).toContainText("Reduce the lease to less than 5.5 s or increase the timeout above 6 s.");
  await expect(scale(page)).toHaveAccessibleDescription("Lease and drift meet the timeout. Equality is unsafe.");
  await expect(scale(page).locator(".cluster-settings-overflow-bar")).toHaveCount(0);
  await expect(clusterSave(page)).toBeDisabled();
  await lease.press("Enter");
  await expect(lease).toHaveValue("5.5");
  await a48Screenshot(page, "equality-1440");
  await lease.fill("5.499");
  await expect(clusterSave(page)).toBeEnabled();
  await expect(clusterSave(page)).not.toHaveAttribute("aria-describedby");
  expect(state.patches).toEqual([]);
});

test("a timing 422 focuses the refusal panel, keeps the timing editable and waits for an explicit retry", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const state = await openClusterFixture(page);
  state.reject = 422;
  const lease = field(page, "Lease duration (s)");
  const election = field(page, "Election timeout (s)");
  const drift = field(page, "Clock drift margin (s)");
  await lease.fill("5.6");
  await election.fill("6.2");
  await clusterSave(page).click();
  await expect(refusal(page)).toBeFocused();
  await expect(refusal(page)).toContainText("Cluster settings / Leader lease");
  await expect(refusal(page)).toContainText("Your draft is still available.");
  await expect(refusal(page).getByRole("definition")).toHaveText(["5.6 s", "0.5 s", "6.2 s", "6.1 s"]);
  await expect(refusal(page)).toContainText("Lease and drift are 0.1 s below the timeout.");
  await expect(refusal(page)).toContainText("Request ID a48-test-request");
  await expect(lease).toHaveAccessibleDescription("Choose another lease duration.");
  await expect(election).toHaveAccessibleDescription("Choose another election timeout.");
  await expect(lease).toHaveValue("5.6");
  await expect(election).toHaveValue("6.2");
  await expect(drift).toHaveValue("0.5");
  await expect(lease).toBeEditable();
  await expect(election).toBeEditable();
  await expect(drift).toBeEditable();
  await expect(serviceAddresses(page)).toContainText("203.0.113.12/27");
  await page.keyboard.press("Shift+Tab");
  await expect(drift).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(refusal(page)).toBeFocused();
  await a48Screenshot(page, "server-refusal-1440");
  expect(state.patches).toEqual([{ etag: '"cluster-1"', patch: { lease_ms: 5600, election_timeout_ms: 6200 } }]);
  await lease.fill("4.5");
  await expect(lease).not.toHaveAttribute("aria-invalid", "true");
  await expect(election).toHaveAttribute("aria-invalid", "true");
  await expect(refusal(page)).toContainText("5.6 s");
  expect(state.patches).toHaveLength(1);
  state.reject = undefined;
  await clusterSave(page).click();
  await expect(page.getByText("Cluster configuration saved.", { exact: true })).toBeVisible();
  expect(state.patches).toHaveLength(2);
  expect(state.patches[1]).toEqual({ etag: '"cluster-1"', patch: { lease_ms: 4500, election_timeout_ms: 6200 } });
});

test("412 refreshes the cluster tag, read-only addresses and untouched values while keeping the draft", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const state = await openClusterFixture(page);
  state.config = { vip_address: "198.51.100.19", nephos_vip: null, lease_ms: 4200, election_timeout_ms: 5000 };
  state.tag = '"cluster-new"';
  const lease = field(page, "Lease duration (s)");
  await lease.fill("4.5");
  await clusterSave(page).click();
  await expect(page.getByText(/Cluster configuration changed since you opened/)).toBeVisible();
  await expect(lease).toHaveValue("4.5");
  await expect(field(page, "Election timeout (s)")).toHaveValue("5");
  await expect(clusterSave(page)).toBeDisabled();
  await expect(scale(page)).toHaveAccessibleDescription("Lease and drift meet the timeout. Equality is unsafe.");
  await expect(serviceAddresses(page)).toContainText("198.51.100.19");
  await expect(serviceAddresses(page)).toContainText("Shared with Strata");
  await screenshot(page, "stale-412-1440", true);
  expect(state.reads).toBe(2);
  expect(state.patches).toHaveLength(1);
  await lease.fill("4.499");
  await clusterSave(page).click();
  await expect(page.getByText("Cluster configuration saved.", { exact: true })).toBeVisible();
  expect(state.patches[1]).toEqual({ etag: '"cluster-new"', patch: { lease_ms: 4499 } });
});

test("403 and 409 leave the cluster draft editable", async ({ page }) => {
  const state = await openClusterFixture(page);
  const lease = field(page, "Lease duration (s)");
  await lease.fill("4.25");
  state.reject = 403;
  await clusterSave(page).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(/no longer have permission/);
  await expect(lease).toHaveValue("4.25");
  await expect(lease).toBeEditable();
  state.reject = 409;
  await clusterSave(page).click();
  await expect(refusal(page)).toBeFocused();
  await expect(refusal(page)).toContainText(/current state conflicts/);
  await expect(refusal(page)).toContainText("Your draft is still available.");
  await expect(refusal(page)).toContainText("4.25 s");
  await expect(lease).toHaveValue("4.25");
  await expect(lease).toBeEditable();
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
