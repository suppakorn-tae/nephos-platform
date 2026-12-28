/* global document, innerWidth */
import { URL } from "node:url";
import { test, expect } from "@playwright/test";
const id = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", node = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b03", project = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b04";
const account = { id, username: "admin", display_name: "Admin", kind: "local" };
const base = { id, node: { id: node, name: "forge-1" }, pci_address: "0000:41:00.0", vendor_id: "10de", description: "Accelerator", class: "GPU", state: "assignable", node_up: false, etag: '"v1"' };
const dir = "/tmp/dex-forge/runs/U17-A18";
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
  await page.setViewportSize({ width: 1440, height: 900 }); await page.getByRole("combobox", { name: "Node" }).selectOption(node); await expect.poll(() => reads.some(url => new URL(url).searchParams.get("node") === node)).toBe(true);
  await page.getByLabel("Filter devices").fill("missing"); await expect(page.getByText("No devices match on this page.")).toBeVisible(); await page.getByLabel("Filter devices").fill("");
  await page.getByRole("button", { name: "Edit assignment for Accelerator" }).click(); await page.getByLabel("Project", { exact: true }).selectOption(project); await page.screenshot({ path: `${dir}/edit-assignment.png`, fullPage: true });
  await page.getByRole("button", { name: "Save", exact: true }).click(); await expect(page.getByText(/This device changed/)).toBeVisible(); await expect(page.getByLabel("Project", { exact: true })).toHaveValue(project);
  await page.getByRole("button", { name: "Save", exact: true }).click(); await expect(page.getByText("research", { exact: true })).toBeVisible(); expect(patches).toEqual([{ tag: '"v1"', body: { project_id: project } }, { tag: '"v2"', body: { project_id: project } }]);
});
test("attached refusal prevents a patch", async ({ page }) => {
  let patches = 0; const row = { ...base, state: "attached", project: { id: project, name: "research" }, attached_to: { id, name: "Orb one" } };
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: true, expires_at: "2028-01-01T00:00:00Z", account } }));
  await page.route("**/api/v1/projects**", route => route.fulfill({ json: { items: [{ id: project, name: "research", created_at: "2026-01-01T00:00:00Z" }], total_size: 1 } }));
  await page.route("**/api/v1/admin/devices**", route => { if (route.request().method() !== "GET") patches++; return route.fulfill({ json: { items: [row], total_size: 1 } }); });
  await page.goto("/admin/devices/"); await expect(page.getByText("Orb one", { exact: true })).toBeVisible(); await page.getByRole("button", { name: "Edit assignment for Accelerator" }).click(); await page.getByLabel("Project", { exact: true }).selectOption(""); await page.getByRole("button", { name: "Save", exact: true }).click(); await expect(page.getByText(/RESOURCE_IN_USE/)).toBeVisible(); expect(patches).toBe(0); await page.screenshot({ path: `${dir}/attached-refusal.png`, fullPage: true });
});
test("non-admin sees refusal without device request or table", async ({ page }) => {
  let reads = 0; await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: false, expires_at: "2028-01-01T00:00:00Z", account } })); await page.route("**/api/v1/admin/devices**", route => { reads++; return route.fulfill({ status: 403 }); });
  await page.goto("/admin/devices/"); await expect(page.getByText("Only administrators can view devices.")).toBeVisible(); await expect(page.locator("table")).toHaveCount(0); expect(reads).toBe(0);
});
test("validation, conflict and permission failures preserve the editor", async ({ page }) => {
  let writes = 0;
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: true, expires_at: "2028-01-01T00:00:00Z", account } }));
  await page.route("**/api/v1/projects**", route => route.fulfill({ json: { items: [{ id: project, name: "research", created_at: "2026-01-01T00:00:00Z" }], total_size: 1 } }));
  await page.route("**/api/v1/admin/devices**", route => { if (route.request().method() === "GET") return route.fulfill({ json: { items: [base], total_size: 1 } }); writes++; const status = writes === 1 ? 422 : writes === 2 ? 409 : 403; return route.fulfill({ status, contentType: "application/problem+json", body: JSON.stringify({ violations: [{ field: "/project_id", code: "invalid", message: status === 422 ? "Choose an eligible project." : status === 409 ? "Device is busy." : "Access revoked." }] }) }); });
  await page.goto("/admin/devices/"); await page.getByRole("button", { name: "Edit assignment for Accelerator" }).click(); await page.getByLabel("Project", { exact: true }).selectOption(project);
  await page.getByRole("button", { name: "Save", exact: true }).click(); await expect(page.getByText("Choose an eligible project.")).toBeVisible(); await expect(page.getByLabel("Project", { exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Save", exact: true }).click(); await expect(page.getByText("Device is busy.")).toBeVisible(); await expect(page.getByLabel("Project", { exact: true })).toHaveValue(project);
  await page.getByRole("button", { name: "Save", exact: true }).click(); await expect(page.getByText(/Access revoked/)).toBeVisible(); await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0); await expect(page.getByRole("button", { name: "Edit assignment for Accelerator" })).toHaveCount(0);
});
