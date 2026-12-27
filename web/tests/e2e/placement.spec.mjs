// Exercises the exported A10 route with intercepted admin settings and cluster responses.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";

const url = "/admin/placement/";
const settingsURL = "/api/v1/admin/settings";
const csrf = "placement-test-token";
const node = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", name: "forge-1", role: "voter",
  is_leader: true, health: "ready", cpu_threads: 24, ram_mib: 65536,
  allocated: { millivcpu: 15000, ram_mib: 25600, running_workloads: 9 },
  joined_at: "2026-12-19T08:22:00Z",
};
const initialValues = [
  ["CPU overcommit (×)", "1.5"], ["Disk overcommit (×)", "2"],
  ["Base RAM (GiB)", "1"], ["RAM per running Orb (MiB)", "50"],
  ["Host CPU reserve (vCPU)", "0.5"], ["Orbs can grow live to (× boot)", "2"],
  ["Control plane", "300"], ["System services", "200"], ["All workloads", "100"],
];
const field = (page, name) => page.getByRole("spinbutton", { name, exact: true });
const save = page => page.getByRole("button", { name: "Save", exact: true });
const cancel = page => page.getByRole("button", { name: "Cancel", exact: true });

async function screenshot(page, name, fullPage = false) {
  const dir = process.env.PLACEMENT_SCREENSHOT_DIR;
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(dir, name + ".png"), fullPage });
}

async function openPlacement(page, { placement = {}, sample = node, isAdmin = true } = {}) {
  const state = { placement, etag: '"settings-1"', reads: 0, sessions: 0, patches: [] };
  const json = data => ({ json: data });
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname === "/api/v1/auth/session") {
      state.sessions++;
      return route.fulfill(json({
        is_admin: isAdmin, expires_at: "2099-12-19T08:22:00Z", auth: "session", csrf_token: csrf,
        account: { id: node.id, kind: "local", display_name: "Placement admin", username: "placement-admin" },
      }));
    }
    if (pathname === "/api/v1/admin/cluster") {
      return route.fulfill(json({
        status: {
          quorum: "holds", voters_up: 1, voters: 1, nodes: 1, nodes_up: 1, status: "healthy",
          leader: { id: sample.id, name: sample.name },
        },
        capacity: {}, nodes: [sample],
      }));
    }
    if (pathname === settingsURL && request.method() === "GET") {
      state.reads++;
      if (state.readFailed) return route.fulfill({ status: 503 });
      return route.fulfill({ ...json({ placement: state.placement }), headers: { ETag: state.etag } });
    }
    if (pathname === settingsURL && request.method() === "PATCH") {
      const body = request.postDataJSON();
      const headers = request.headers();
      state.patches.push({ body, headers });
      await state.patchGate;
      const status = headers["if-match"] !== state.etag ? 412 : state.reject;
      if (status) {
        return route.fulfill({
          status, contentType: "application/problem+json",
          body: JSON.stringify({
            status, request_id: "placement-test-request",
            violations: status === 422 ? [
              { code: "invalid", field: "/placement/cpu_overcommit", message: "Choose another CPU ratio." },
              { code: "invalid", field: "/placement/system_cpu_weight", message: "Choose another system weight." },
            ] : [],
          }),
        });
      }
      state.placement = { ...state.placement, ...body.placement };
      state.etag = '"settings-saved"';
      return route.fulfill({ ...json({ placement: state.placement }), headers: { ETag: state.etag } });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto(url);
  await expect(page.getByRole("heading", { name: "Placement", exact: true })).toBeVisible();
  if (isAdmin) await expect(field(page, initialValues[0][0])).toBeVisible();
  return state;
}

async function noHorizontalOverflow(page) {
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth))
    .toBe(await page.evaluate(() => globalThis.document.documentElement.clientWidth));
}

test("renders the defaults, current formulas and keyboard order in both themes and at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await openPlacement(page);
  for (const [name, value] of initialValues) await expect(field(page, name)).toHaveValue(value);
  for (const section of ["Cluster defaults", "Node headroom", "Live growth", "CPU weights", "forge-1 right now"]) {
    await expect(page.getByRole("heading", { name: section, exact: true })).toBeVisible();
  }
  await expect(page.getByText("Most free RAM first", { exact: true })).toBeVisible();
  await expect(page.getByText("Existing Orbs keep their resources.", { exact: true })).toBeVisible();
  await expect(page.getByText("35.25 = (24 − 0.5) × 1.5")).toBeVisible();
  await expect(page.getByText("15 allocated · 20.25 free")).toBeVisible();
  await expect(page.getByText("1.439 GiB (1 GiB + 9 × 50 MiB)")).toBeVisible();
  await expect(page.getByText("37.561 GiB")).toBeVisible();
  await page.evaluate(() => globalThis.document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", {
    nodeId: root.nodeId, selector: 'label[for="placement-cpu_overcommit"]',
  });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont)).toBe(true);
  await cdp.detach();

  await page.getByRole("link", { name: "Cluster", exact: true }).focus();
  for (const [name] of initialValues) {
    await page.keyboard.press("Tab");
    await expect(field(page, name)).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(cancel(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(save(page)).toBeFocused();
  await save(page).blur();

  const panel = page.getByRole("region", { name: "Cluster defaults" });
  const colors = [];
  for (const theme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    colors.push(await panel.evaluate(element => globalThis.getComputedStyle(element).backgroundColor));
    await noHorizontalOverflow(page);
    await screenshot(page, theme + "-1440");
  }
  expect(colors[0]).not.toEqual(colors[1]);
  await page.emulateMedia({ colorScheme: "light" });
  for (const width of [1024, 768, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await noHorizontalOverflow(page);
  }
  await page.setViewportSize({ width: 320, height: 800 });
  await noHorizontalOverflow(page);
  for (const [name] of initialValues) await expect(field(page, name)).toBeVisible();
  await expect(save(page)).toBeVisible();
  await screenshot(page, "narrow-320", true);
  await page.emulateMedia({ colorScheme: "dark" });
  await noHorizontalOverflow(page);
  expect(state.patches).toEqual([]);
});

test("Save sends one changed-fields PATCH with If-Match and a session CSRF header", async ({ page }) => {
  const state = await openPlacement(page);
  const heldPatch = Promise.withResolvers();
  state.patchGate = heldPatch.promise;
  await field(page, "CPU overcommit (×)").fill("1.50");
  await field(page, "Disk overcommit (×)").fill("3.25");
  const cpuReserve = field(page, "Host CPU reserve (vCPU)");
  await cpuReserve.fill("0.75");
  await cpuReserve.press("Enter");
  await expect(page.getByRole("button", { name: "Saving…", exact: true })).toHaveAttribute("aria-busy", "true");
  await cpuReserve.press("Enter");
  expect(state.patches).toHaveLength(1);
  heldPatch.resolve();
  await expect(page.getByText("Placement settings saved.", { exact: true })).toBeVisible();
  expect(state.sessions).toBe(1);
  expect(state.patches).toHaveLength(1);
  expect(state.patches[0].headers["if-match"]).toBe('"settings-1"');
  expect(state.patches[0].headers["x-csrf-token"]).toBe(csrf);
  expect(state.patches[0].headers["content-type"]).toBe("application/merge-patch+json");
  expect(state.patches[0].body).toEqual({ placement: { disk_overcommit: 3.25, host_reserve_millivcpu: 750 } });
});

test("a 422 maps field messages, focuses the first field and keeps the editable draft", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const state = await openPlacement(page);
  state.reject = 422;
  const cpu = field(page, "CPU overcommit (×)");
  const system = field(page, "System services");
  await cpu.fill("1.75");
  await system.fill("250");
  await save(page).click();
  await expect(cpu).toHaveValue("1.75");
  await expect(cpu).toBeFocused();
  await expect(cpu).toHaveAccessibleDescription(/Choose another CPU ratio/);
  await expect(system).toHaveValue("250");
  await expect(system).toHaveAccessibleDescription("Choose another system weight.");
  await screenshot(page, "rejected-save-1440", true);
  expect(state.patches).toHaveLength(1);
  await cpu.fill("1.8");
  await expect(cpu).not.toHaveAttribute("aria-invalid", "true");
  await expect(system).toHaveAttribute("aria-invalid", "true");
  state.reject = undefined;
  await save(page).click();
  await expect(page.getByText("Placement settings saved.", { exact: true })).toBeVisible();
  expect(state.patches).toHaveLength(2);
});

test("a 412 refreshes the tag and untouched fields while preserving the draft for review", async ({ page }) => {
  const state = await openPlacement(page, { placement: { cpu_overcommit: 2, system_cpu_weight: 220 } });
  state.placement = { cpu_overcommit: 2.5, system_cpu_weight: 225 };
  state.etag = '"settings-new"';
  await field(page, "CPU overcommit (×)").fill("1.75");
  await save(page).click();
  await expect(page.getByText(/Placement settings changed since you opened this page/)).toBeVisible();
  expect(state.reads).toBe(2);
  expect(state.sessions).toBe(1);
  expect(state.patches).toHaveLength(1);
  await expect(field(page, "CPU overcommit (×)")).toHaveValue("1.75");
  await expect(field(page, "System services")).toHaveValue("225");
  await expect(page.getByText("58.75 = (24 − 0.5) × 2.5")).toBeVisible();
  await save(page).click();
  await expect(page.getByText("Placement settings saved.", { exact: true })).toBeVisible();
  expect(state.patches).toHaveLength(2);
  expect(state.patches[1].headers["if-match"]).toBe('"settings-new"');
  expect(state.patches[1].body).toEqual({ placement: { cpu_overcommit: 1.75 } });
});

test("a failed stale refresh leaves the draft available and Retry refresh performs only a read", async ({ page }) => {
  const state = await openPlacement(page);
  state.etag = '"settings-new"';
  state.readFailed = true;
  const cpu = field(page, "CPU overcommit (×)");
  await cpu.fill("1.75");
  await save(page).click();
  await expect(page.getByText(/Couldn’t refresh placement settings/)).toBeVisible();
  await expect(cpu).toHaveValue("1.75");
  await expect(save(page)).toBeDisabled();
  state.readFailed = false;
  await page.getByRole("button", { name: "Retry refresh" }).click();
  await expect(page.getByText(/Placement settings changed since you opened this page/)).toBeVisible();
  expect(state.reads).toBe(3);
  expect(state.patches).toHaveLength(1);
});

test("overcommit and weight bounds block invalid drafts, and cancel then reload does not save", async ({ page }) => {
  const state = await openPlacement(page);
  const cpu = field(page, "CPU overcommit (×)");
  const disk = field(page, "Disk overcommit (×)");
  const control = field(page, "Control plane");
  const system = field(page, "System services");
  await cpu.fill("0.99");
  await disk.fill("0.5");
  await control.fill("10001");
  await system.fill("1.5");
  await save(page).click();
  await expect(cpu).toBeFocused();
  await expect(cpu).toHaveAccessibleDescription(/Enter 1 or more/);
  await expect(disk).toHaveAccessibleDescription(/Enter 1 or more/);
  await expect(control).toHaveAccessibleDescription("Use a whole number from 1 to 10,000.");
  await expect(system).toHaveAccessibleDescription("Use a whole number from 1 to 10,000.");
  expect(state.patches).toEqual([]);
  await cancel(page).click();
  await expect(cpu).toBeFocused();
  await expect(cpu).toHaveValue("1.5");
  await expect(control).toHaveValue("300");
  await page.reload();
  await expect(cpu).toHaveValue("1.5");
  await expect(save(page)).toBeDisabled();
  expect(state.reads).toBe(2);
  expect(state.patches).toEqual([]);
});

test("live node overrides and missing allocation values keep the actual inputs in the formula", async ({ page }) => {
  await openPlacement(page, {
    placement: { cpu_overcommit: 2, host_reserve_base_mib: 2048 },
    sample: { ...node, name: "atlas", cpu_threads: 16, cpu_overcommit: 1.25, allocated: {} },
  });
  await expect(page.getByRole("heading", { name: "atlas right now" })).toBeVisible();
  await expect(page.getByText("19.375 = (16 − 0.5) × 1.25")).toBeVisible();
  await expect(page.getByText("2 GiB + running Orbs × 50 MiB")).toBeVisible();
  await expect(page.getByText("64 GiB − reserve − allocated")).toBeVisible();
});

test("non-admin sessions never read Settings or expose the form", async ({ page }) => {
  const state = await openPlacement(page, { isAdmin: false });
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Only administrators can change placement settings.");
  await expect(page.getByRole("spinbutton")).toHaveCount(0);
  expect(state.reads).toBe(0);
  expect(state.patches).toEqual([]);
});
