/* global document, innerWidth */
import { test, expect } from "@playwright/test";
const account = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", username: "admin", display_name: "Admin", kind: "local" };
const small = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", series: "z2", name: "small", full_name: "z2.small", millivcpu: 1000, ram_mib: 1024, workload_count: 3, etag: '"v1"' };
const micro = { ...small, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b03", name: "micro", full_name: "z2.micro", millivcpu: 250, ram_mib: 512, workload_count: 0 };
test("catalog, create, stale edit and in-use refusal", async ({ page }) => {
  let rows = [small, micro]; let stale = true; let lists = 0; let deletes = 0; const posts = []; const patches = [];
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: true, expires_at: "2028-01-01T00:00:00Z", account } }));
  await page.route("**/api/v1/sizes**", route => { lists++; return route.fulfill({ json: { items: rows, total_size: rows.length } }); });
  await page.route("**/api/v1/admin/sizes**", route => { const req = route.request();
    if (req.method() === "POST") { posts.push({ body: req.postDataJSON(), key: req.headers()["idempotency-key"] }); const body = req.postDataJSON(); const created = { ...micro, ...body, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b04", full_name: `${body.series}.${body.name}` }; rows = [...rows, created]; return route.fulfill({ status: 201, json: created }); }
    if (req.method() === "PATCH") { patches.push({ body: req.postDataJSON(), tag: req.headers()["if-match"] }); if (stale) { stale = false; rows = rows.map(r => r.id === small.id ? { ...r, etag: '"v2"' } : r); return route.fulfill({ status: 412, json: {} }); } rows = rows.map(r => r.id === small.id ? { ...r, ...req.postDataJSON(), etag: '"v3"' } : r); return route.fulfill({ json: rows[0] }); }
    deletes++; return route.fulfill({ status: 409, json: {} }); });
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto("/admin/sizes/");
  await expect(page.getByText("z2.small", { exact: true })).toBeVisible(); await expect(page.getByText("0.25", { exact: true })).toBeVisible(); await expect(page.getByText("512 MiB", { exact: true })).toBeVisible(); await expect(page.getByText("Spark and Cube only")).toBeVisible();
  await page.screenshot({ path: "/tmp/dex-forge/runs/U14-A15/light-1440.png", fullPage: true });
  await page.getByRole("button", { name: "Add series" }).click(); await page.getByLabel("Series", { exact: true }).last().fill("p3"); await page.getByLabel("Name", { exact: true }).fill("nano"); await page.getByLabel("CPU (millicpu)").fill("125"); await page.getByLabel("RAM (MiB)").fill("256");
  await page.screenshot({ path: "/tmp/dex-forge/runs/U14-A15/create.png", fullPage: true }); await page.getByRole("button", { name: "Create size" }).click(); await expect(page.getByText("p3.nano")).toBeVisible();
  expect(posts).toHaveLength(1); expect(posts[0].key).toBeTruthy(); expect(posts[0].body).toEqual({ series: "p3", name: "nano", millivcpu: 125, ram_mib: 256 });
  await page.getByRole("button", { name: "Edit z2.small" }).click(); await page.getByLabel("RAM (MiB)").fill("2048"); await page.getByRole("button", { name: "Save size" }).click(); await expect(page.getByText(/This size changed/)).toBeVisible(); await expect(page.getByLabel("RAM (MiB)")).toHaveValue("2048"); expect(lists).toBeGreaterThanOrEqual(3);
  await page.getByRole("button", { name: "Save size" }).click(); await expect(page.getByText("2 GiB")).toBeVisible(); expect(patches).toEqual([{ body: { ram_mib: 2048 }, tag: '"v1"' }, { body: { ram_mib: 2048 }, tag: '"v2"' }]);
  await page.getByRole("button", { name: "Delete z2.small" }).click(); await page.getByRole("button", { name: "Delete size", exact: true }).click(); await expect(page.getByText(/3 workloads use this size/)).toBeVisible(); expect(deletes).toBe(0);
  await page.screenshot({ path: "/tmp/dex-forge/runs/U14-A15/in-use.png", fullPage: true }); await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; }); await page.screenshot({ path: "/tmp/dex-forge/runs/U14-A15/dark-1440.png", fullPage: true }); await page.setViewportSize({ width: 320, height: 900 }); await page.screenshot({ path: "/tmp/dex-forge/runs/U14-A15/narrow-320.png", fullPage: true }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});
test("non-admins can read but cannot mutate", async ({ page }) => {
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: false, expires_at: "2028-01-01T00:00:00Z", account } })); await page.route("**/api/v1/sizes**", route => route.fulfill({ json: { items: [small], total_size: 1 } }));
  await page.goto("/admin/sizes/"); await expect(page.getByText("z2.small", { exact: true })).toBeVisible(); await expect(page.getByText("Only administrators can change sizes.")).toBeVisible(); await expect(page.getByRole("button", { name: "Add size" })).toBeDisabled(); await expect(page.getByRole("button", { name: "Edit z2.small" })).toBeDisabled(); await expect(page.getByRole("button", { name: "Delete z2.small" })).toBeDisabled();
});
test("validation focuses the rejected field and delete conflict stays open", async ({ page }) => {
  let count = 0;
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: true, expires_at: "2028-01-01T00:00:00Z", account } }));
  await page.route("**/api/v1/sizes**", route => route.fulfill({ json: { items: [micro], total_size: 1 } }));
  await page.route("**/api/v1/admin/sizes**", route => { count++; return route.request().method() === "PATCH" ? route.fulfill({ status: 422, contentType: "application/problem+json", body: JSON.stringify({ violations: [{ field: "/ram_mib", code: "invalid", message: "RAM is unavailable." }] }) }) : route.fulfill({ status: 409, json: {} }); });
  await page.goto("/admin/sizes/"); await page.getByRole("button", { name: "Edit z2.micro" }).click(); await page.getByLabel("RAM (MiB)").fill("768"); await page.getByRole("button", { name: "Save size" }).click();
  await expect(page.getByText("RAM is unavailable.")).toBeVisible(); await expect(page.getByLabel("RAM (MiB)")).toBeFocused(); await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Delete z2.micro" }).click(); await page.getByRole("button", { name: "Delete size", exact: true }).click(); await expect(page.getByText(/Cannot delete z2.micro/)).toBeVisible(); await expect(page.getByRole("button", { name: "Delete size", exact: true })).toBeVisible(); expect(count).toBe(2);
});
