/* global document, innerWidth, MutationObserver, window */
import { chooseOption } from "../choose-option.mjs";
import { env } from "node:process";
import { URL } from "node:url";
import { test, expect } from "@playwright/test";
const id = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", node = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b03", project = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b04";
const account = { id, username: "admin", display_name: "Admin", kind: "local" };
const base = { id, node: { id: node, name: "forge-1" }, pci_address: "0000:41:00.0", vendor_id: "10de", description: "Accelerator", class: "GPU", state: "assignable", node_up: false, etag: '"v1"' };
const dir = "/tmp/dex-forge/runs/U17-A62";
const a63Evidence = env.A63_EVIDENCE_DIR;

async function captureA63(page, name) {
  if (!a63Evidence) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${a63Evidence}/${name}.png` });
}
test("list, filters, conditional assignment and stale recovery", async ({ page }) => {
  let row = { ...base }; let patches = []; let reads = [];
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: true, expires_at: "2028-01-01T00:00:00Z", account } }));
  await page.route("**/api/v1/projects**", route => route.fulfill({ json: { items: [{ id: project, name: "research", created_at: "2026-01-01T00:00:00Z" }], total_size: 1 } }));
  await page.route("**/api/v1/admin/devices**", route => {
    const req = route.request(); if (req.method() === "GET") { reads.push(req.url()); return route.fulfill({ json: { items: [row], total_size: 1 } }); }
    patches.push({ tag: req.headers()["if-match"], body: req.postDataJSON() });
    if (patches.length === 1) { row = { ...row, etag: '"v2"' }; return route.fulfill({ status: 412, json: {} }); }
    row = { ...row, state: "assigned", project: { id: project, name: "research" }, etag: '"v3"' }; return route.fulfill({ json: row, headers: { etag: '"v3"' } });
  });
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto("/admin/devices/");
  for (const text of ["Accelerator", "GPU", "0000:41:00.0", "Node down", "assignable", "Marked"]) await expect(page.getByText(text, { exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: /forge-1/ })).toBeVisible();
  await page.screenshot({ path: `${dir}/light-1440.png`, fullPage: true });
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; }); await page.screenshot({ path: `${dir}/dark-1440.png`, fullPage: true });
  await page.setViewportSize({ width: 320, height: 900 }); await page.screenshot({ path: `${dir}/narrow-320.png`, fullPage: true }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  for (const name of ["Device", "PCI address", "Node", "Passthrough", "Project", "Used by", "Actions"]) await expect(page.getByRole("columnheader", { name, exact: true })).toHaveCount(1);
  await page.setViewportSize({ width: 1440, height: 900 }); await chooseOption(page.getByRole("combobox", { name: "Node" }), node); await expect.poll(() => reads.some(url => new URL(url).searchParams.get("node") === node)).toBe(true);
  await page.getByLabel("Filter devices").fill("missing"); await expect(page.getByText("No devices match on this page.")).toBeVisible(); await page.getByLabel("Filter devices").fill("");
  await page.getByRole("button", { name: "Edit assignment for Accelerator" }).click();
  await expect(page.getByRole("heading", { name: "Device assignment" })).toBeVisible();
  await expect(page.getByLabel("Project", { exact: true })).not.toBeDisabled();
  await chooseOption(page.getByLabel("Project", { exact: true }), project); await page.screenshot({ path: `${dir}/edit-assignment.png`, fullPage: true });
  await page.getByRole("button", { name: "Save assignment", exact: true }).click(); await expect(page.getByText(/This device changed/)).toBeVisible(); await expect(page.getByLabel("Project", { exact: true })).toHaveAttribute("data-value", project);
  await page.getByRole("button", { name: "Save assignment", exact: true }).click(); await expect(page.getByRole("dialog")).toHaveCount(0); await expect(page.getByText("research", { exact: true })).toBeVisible(); expect(patches).toEqual([{ tag: '"v1"', body: { project_id: project } }, { tag: '"v2"', body: { project_id: project } }]);
});
test("A63 shows the observed attachment and returns keyboard focus to A18", async ({ page }) => {
  let writes = 0;
  const assignedProject = { id: project, name: "ml", created_at: "2026-01-01T00:00:00Z" };
  const attached = {
    ...base, description: "NVIDIA A100 80GB", node_up: true, state: "attached", project: assignedProject,
    attached_to: { id, name: "train-3" },
  };
  const inventory = [
    { description: "NVIDIA RTX A4000", class: "GPU", pci_address: "0000:81:00.0" },
    { description: "NVIDIA RTX 4090", class: "GPU", pci_address: "0000:01:00.0" },
    { description: "Coral TPU", class: "USB", pci_address: "0000:05:00.0" },
    { description: "Intel X710 NIC", class: "Network", pci_address: "0000:03:00.0" },
  ];
  const rows = [attached, ...inventory.map((device, index) => ({
    ...base, ...device, id: `0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b1${index}`, node_up: true,
  }))];
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: true, expires_at: "2028-01-01T00:00:00Z", account } }));
  await page.route("**/api/v1/projects**", route => route.fulfill({ json: { items: [assignedProject], total_size: 1 } }));
  await page.route("**/api/v1/admin/devices**", route => {
    if (route.request().method() !== "GET") writes++;
    return route.fulfill({ json: { items: rows, total_size: rows.length } });
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/admin/devices/");
  const filter = page.getByRole("textbox", { name: "Filter devices" });
  const trigger = page.getByRole("button", { name: `Edit assignment for ${attached.description}` });
  const dialog = page.getByRole("dialog", { name: "Device in use" });
  const closeDrawer = dialog.getByRole("button", { name: "Close drawer" });
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  const back = dialog.getByRole("button", { name: "Back to devices" });
  const open = async () => {
    await trigger.focus();
    await page.keyboard.press("Enter");
    await chooseOption(page.getByRole("combobox", { name: "Project", exact: true }), "");
    await page.getByRole("button", { name: "Save assignment" }).press("Enter");
    await expect(dialog).toBeVisible();
  };

  await open();
  for (const value of [attached.description, attached.node.name, assignedProject.name, attached.attached_to.name]) {
    await expect(dialog.getByText(value, { exact: true })).toBeVisible();
  }
  await expect(dialog.getByRole("alert")).toContainText("Detach the device from train-3");
  await expect(dialog.getByRole("button")).toHaveCount(3);
  await expect(dialog.getByRole("combobox")).toHaveCount(0);
  await expect(closeDrawer).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(back).toBeFocused();
  await expect(back).toHaveAttribute("data-variant", "primary");

  expect(await dialog.boundingBox()).toEqual({ x: 920, y: 48, width: 520, height: 852 });
  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const heading = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#device-in-use-title" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId: heading.nodeId });
  expect(fonts).toEqual([expect.objectContaining({ familyName: "Inter Variable", isCustomFont: true })]);
  await cdp.detach();
  const background = () => dialog.evaluate(element => window.getComputedStyle(element).backgroundColor);
  const light = await background();
  await captureA63(page, "in-use-light-1440");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(background).not.toBe(light);
  await captureA63(page, "in-use-dark-1440");
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const drawer = await dialog.boundingBox();
    expect(drawer.x + drawer.width).toBe(width);
    for (const control of [closeDrawer, close, back]) {
      const bounds = await control.boundingBox();
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(900);
    }
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  }
  await captureA63(page, "in-use-dark-320");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await filter.fill("NVIDIA");
  await open();
  await back.click();
  await expect(dialog).toHaveCount(0);
  await expect(filter).toHaveValue("NVIDIA");
  await expect(trigger).toBeFocused();
  await open();
  await close.click();
  await expect(dialog).toHaveCount(0);
  await open();
  await page.reload();
  await expect(trigger).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(writes).toBe(0);
});
test("non-admin sees refusal without device request or table", async ({ page }) => {
  let reads = 0; await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: false, expires_at: "2028-01-01T00:00:00Z", account } })); await page.route("**/api/v1/admin/devices**", route => { reads++; return route.fulfill({ status: 403 }); });
  await page.goto("/admin/devices/"); await expect(page.getByText("Only administrators can view devices.")).toBeVisible(); await expect(page.locator("table")).toHaveCount(0); expect(reads).toBe(0);
});
test("A63 presents a reassignment conflict from the owner and clears access on denial", async ({ page }) => {
  let reads = 0;
  const writes = [];
  const row = { ...base, description: "PCI capture adapter", node: { id: node, name: "capture-east" },
    state: "assigned", project: { id, name: "imaging" } };
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: true, expires_at: "2028-01-01T00:00:00Z", account } }));
  await page.route("**/api/v1/projects**", route => route.fulfill({ json: { items: [{ id: project, name: "research", created_at: "2026-01-01T00:00:00Z" }], total_size: 1 } }));
  await page.route("**/api/v1/admin/devices**", route => {
    const req = route.request();
    if (req.method() === "GET") {
      reads++;
      return route.fulfill({ json: { items: [row], total_size: 1 } });
    }
    writes.push({ tag: req.headers()["if-match"], body: req.postDataJSON() });
    const status = writes.length === 1 ? 422 : writes.length === 2 ? 409 : 403;
    const problem = status === 422 ? { violations: [
      { field: "/project_id", code: "invalid", message: "Choose an eligible project." },
      { field: "/assignable", code: "invalid", message: "Check passthrough." },
    ] } : status === 409 ? { code: "RESOURCE_IN_USE", detail: "Device is busy with a workload." } : { code: "FORBIDDEN", detail: "Access revoked." };
    return route.fulfill({ status, contentType: "application/problem+json", body: JSON.stringify(problem) });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin/devices/");
  const trigger = page.getByRole("button", { name: `Edit assignment for ${row.description}` });
  const save = page.getByRole("button", { name: "Save assignment", exact: true });
  const select = page.getByLabel("Project", { exact: true });
  await trigger.click();
  await chooseOption(select, project);
  await page.getByRole("button", { name: "Save assignment", exact: true }).click(); await expect(page.getByText("Choose an eligible project.")).toBeVisible(); await expect(page.getByLabel("Passthrough")).toBeFocused();
  await save.click();
  const dialog = page.getByRole("dialog", { name: "Device in use" });
  await expect(dialog.getByRole("alert")).toContainText("Device is busy with a workload.");
  for (const value of [row.description, row.node.name, row.project.name, "Unavailable"]) {
    await expect(dialog.getByText(value, { exact: true })).toBeVisible();
  }
  await expect(dialog.getByRole("button", { name: "Close drawer" })).toBeFocused();
  await captureA63(page, "reassignment-conflict-1440");
  await page.reload();
  await expect(trigger).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(reads).toBe(2);
  expect(writes).toHaveLength(2);

  await trigger.click();
  await chooseOption(select, project);
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: "Only administrators can change devices." }))
    .toContainText("Access revoked.");
  await expect(trigger).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await captureA63(page, "denial-1440");
  expect(writes).toEqual(Array.from({ length: 3 }, () => ({ tag: '"v1"', body: { project_id: project } })));
});
test("non-admin session on refresh closes an open editor", async ({ page }) => {
  let admin = true;
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: admin, expires_at: "2028-01-01T00:00:00Z", account } }));
  await page.route("**/api/v1/projects**", route => route.fulfill({ json: { items: [], total_size: 0 } }));
  await page.route("**/api/v1/admin/devices**", route => route.fulfill({ json: { items: [base], total_size: 1 } }));
  await page.goto("/admin/devices/"); await page.getByRole("button", { name: "Edit assignment for Accelerator" }).click();
  await expect(page.getByRole("heading", { name: "Device assignment" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Device assignment" })).toHaveCount(0);
  admin = false;
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText("Only administrators can view devices.")).toBeVisible();
  await expect(page.locator("table")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Device assignment" })).toHaveCount(0);
});
test("list 403 on refresh closes an open editor", async ({ page }) => {
  let forbidden = false;
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: true, expires_at: "2028-01-01T00:00:00Z", account } }));
  await page.route("**/api/v1/projects**", route => route.fulfill({ json: { items: [], total_size: 0 } }));
  await page.route("**/api/v1/admin/devices**", route => forbidden ? route.fulfill({ status: 403, contentType: "application/problem+json", body: JSON.stringify({ detail: "List access revoked." }) }) : route.fulfill({ json: { items: [base], total_size: 1 } }));
  await page.goto("/admin/devices/"); await page.getByRole("button", { name: "Edit assignment for Accelerator" }).click();
  await expect(page.getByRole("heading", { name: "Device assignment" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Device assignment" })).toHaveCount(0);
  forbidden = true;
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText(/List access revoked/)).toBeVisible();
  await expect(page.locator("table")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Device assignment" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Edit assignment for Accelerator" })).toHaveCount(0);
});
test("stale save response cannot reopen editor after permission loss", async ({ page }) => {
  let admin = true; let reads = 0; let releasePatch;
  const patchGate = new Promise(resolve => { releasePatch = resolve; });
  let patchStarted; const started = new Promise(resolve => { patchStarted = resolve; });
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: admin, expires_at: "2028-01-01T00:00:00Z", account } }));
  await page.route("**/api/v1/projects**", route => route.fulfill({ json: { items: [{ id: project, name: "research", created_at: "2026-01-01T00:00:00Z" }], total_size: 1 } }));
  await page.route("**/api/v1/admin/devices**", async route => {
    if (route.request().method() === "GET") { reads++; return route.fulfill({ json: { items: [base], total_size: 1 } }); }
    patchStarted(); await patchGate; return route.fulfill({ status: 412, json: {} });
  });
  await page.goto("/admin/devices/"); await page.getByRole("button", { name: "Edit assignment for Accelerator" }).click();
  await expect(page.getByRole("heading", { name: "Device assignment" })).toBeVisible();
  await chooseOption(page.getByLabel("Project", { exact: true }), project); await page.getByRole("button", { name: "Save assignment", exact: true }).click(); await started;
  // Release the held PATCH so the 412 returns and the dialog leaves the busy state.
  const response = page.waitForResponse(r => r.request().method() === "PATCH" && r.status() === 412); releasePatch(); await response;
  await expect(page.getByText(/This device changed/)).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Device assignment" })).toHaveCount(0);
  admin = false;
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText("Only administrators can view devices.")).toBeVisible();
  await page.evaluate(() => { window.editorReopened = false; new MutationObserver(() => { if ([...document.querySelectorAll("h2")].some(h => h.textContent === "Device assignment")) window.editorReopened = true; }).observe(document.body, { childList: true, subtree: true }); });
  releasePatch(); await response;
  await page.waitForTimeout(250); expect(await page.evaluate(() => window.editorReopened)).toBe(false);
  await expect(page.locator("table")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Device assignment" })).toHaveCount(0);
  await expect(page.getByText("Only administrators can view devices.")).toBeVisible(); expect(reads).toBe(2);
});
test("malformed device is rejected", async ({ page }) => {
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: true, expires_at: "2028-01-01T00:00:00Z", account } }));
  await page.route("**/api/v1/admin/devices**", route => route.fulfill({ json: { items: [{ ...base, node: { id: node } }], total_size: 1 } }));
  await page.goto("/admin/devices/"); await expect(page.getByText("Invalid response")).toBeVisible(); await expect(page.locator("table")).toHaveCount(0);
});
