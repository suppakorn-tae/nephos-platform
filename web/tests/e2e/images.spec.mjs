/* global document, innerWidth */
import { test, expect } from "@playwright/test";
const releaseId = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01";
const secondId = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02";
const imageId = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b03";
const operationId = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b04";
const release = id => ({ id, family: id === releaseId ? "ubuntu" : "debian", version: "24.04", architecture: "x86_64", size_bytes: 641728512, cloud_init: true, source_url: "https://example.org/image", sha256: "abc", retired: false, refreshed_at: "2026-01-01T00:00:00Z", image_id: null, enabled: false, state: null });
const image = { id: imageId, release_id: releaseId, name: "Ubuntu Server", version: "24.04", enabled: true, location: "nas", size_bytes: 641728512, state: "ready", cached_on: [{ id: "node", name: "forge-1" }], uploaded_at: "2026-01-01T00:00:00Z", etag: '"v1"', linked_orbs: 2, usage_by_node: [], original_available: true };
const op = state => ({ id: operationId, kind: "image.enable", state, target: { type: "image", id: secondId }, steps: [], created_by: { id: "x", name: "Admin" }, created_at: "2026-01-01T00:00:00Z", progress_pct: 62 });
async function setup(page, options = {}) {
  let stale = true, calls = 0; const patches = [], enables = [], refreshes = [];
  await page.route("**/api/v1/auth/session", r => r.fulfill({ json: { auth: "session", is_admin: !options.denied, expires_at: "2027-12-01T00:00:00Z", account: { id: imageId, username: "admin", display_name: "Admin", kind: "local" } } }));
  await page.route("**/api/v1/admin/image-catalog**", async r => {
    const req = r.request();
    if (options.denied) return r.fulfill({ status: 403, contentType: "application/problem+json", body: JSON.stringify({ title: "Admin only", detail: "Administrator access required." }) });
    if (req.method() === "POST" && req.url().includes("/enable")) { enables.push(req.headers()["idempotency-key"]); return r.fulfill({ status: 202, json: op("queued") }); }
    if (req.method() === "POST") { refreshes.push(req.headers()["idempotency-key"]); return r.fulfill({ status: 204 }); }
    return r.fulfill({ json: { items: [release(releaseId), release(secondId)], total_size: 2 } });
  });
  await page.route("**/api/v1/admin/images**", async r => {
    if (r.request().method() === "PATCH") { patches.push({ body: r.request().postDataJSON(), tag: r.request().headers()["if-match"] }); if (stale) { stale = false; return r.fulfill({ status: 412, json: {} }); } return r.fulfill({ json: { ...image, enabled: false, etag: '"v3"' } }); }
    return r.fulfill({ json: { items: options.empty ? [] : [{ ...image, etag: stale ? '"v1"' : '"v2"' }], total_size: options.empty ? 0 : 1 } });
  });
  await page.route("**/api/v1/operations/**", r => { calls++; return r.fulfill({ json: op(calls > 1 ? "succeeded" : "running") }); });
  return { patches, enables, refreshes, calls: () => calls };
}
test("join, operation, stale toggle, refresh and responsive themes", async ({ page }) => {
  const data = await setup(page); await page.setViewportSize({ width: 1440, height: 900 }); await page.goto("/admin/images/");
  await expect(page.getByRole("row", { name: /Ubuntu Server/ })).toHaveCount(1); await expect(page.getByText("612 MiB").first()).toBeVisible();
  await page.screenshot({ path: "/tmp/dex-forge/runs/U15-A16/light-1440.png", fullPage: true });
  await page.getByRole("checkbox", { name: /Enabled Ubuntu/ }).uncheck(); await expect(page.getByText(/This image changed/)).toBeVisible();
  await page.getByRole("button", { name: "Save intended setting" }).click(); await expect(page.getByText(/Existing Orbs keep running/)).toBeVisible();
  expect(data.patches).toEqual([{ body: { enabled: false }, tag: '"v1"' }, { body: { enabled: false }, tag: '"v2"' }]);
  await page.getByRole("button", { name: "Enable", exact: true }).click(); await expect(page.getByText("Downloading 62%")).toBeVisible();
  await page.screenshot({ path: "/tmp/dex-forge/runs/U15-A16/copying-enabling.png", fullPage: true });
  await expect.poll(data.calls).toBe(2); await page.waitForTimeout(1200); expect(data.calls()).toBe(2); expect(data.enables).toHaveLength(1);
  await page.getByRole("button", { name: "Refresh catalog" }).click(); await expect.poll(() => data.refreshes.length).toBe(1);
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; }); await page.screenshot({ path: "/tmp/dex-forge/runs/U15-A16/dark-1440.png", fullPage: true });
  await page.setViewportSize({ width: 320, height: 900 }); await page.screenshot({ path: "/tmp/dex-forge/runs/U15-A16/narrow-320.png", fullPage: true }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});
test("empty and admin gate", async ({ page }) => {
  await setup(page, { empty: true }); await page.goto("/admin/images/"); await expect(page.getByText("No images downloaded yet. Enable a version or import your own image.")).toBeVisible(); await page.screenshot({ path: "/tmp/dex-forge/runs/U15-A16/empty.png", fullPage: true });
});
test("refused read hides actions", async ({ page }) => { await setup(page, { denied: true }); await page.goto("/admin/images/"); await expect(page.getByText("Only administrators can manage images.")).toBeVisible(); await expect(page.getByRole("table")).toHaveCount(0); await expect(page.getByRole("button", { name: "Refresh catalog" })).toHaveCount(0); });
