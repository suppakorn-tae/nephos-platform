/* global document, innerWidth */
import { test, expect } from "@playwright/test";
const account = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", username: "admin", display_name: "Admin", kind: "local" };
const recipe = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", name: "quartz", title: "Quartz", versions: ["9", "8", "7"], offered_versions: ["9", "8"], works_on: ["Debian", "Fedora"], etag: '"v1"' };
const dir = "/tmp/dex-forge/runs/U14-A17";
test("list, conditional editor recovery, idempotent create and delete", async ({ page }) => {
  let rows = [recipe]; let file = "versions: [9, 8]"; let tag = '"v1"'; let puts = []; let posts = []; let deletes = []; let response = "stale";
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: true, expires_at: "2028-01-01T00:00:00Z", account } }));
  await page.route("**/api/v1/recipes**", route => route.fulfill({ json: { items: rows, total_size: rows.length } }));
  await page.route("**/api/v1/admin/recipes**", route => { const req = route.request();
    if (req.method() === "GET") return route.fulfill({ json: { file }, headers: { etag: tag } });
    if (req.method() === "PUT") { puts.push({ tag: req.headers()["if-match"], body: req.postDataJSON() });
      if (response === "stale") { response = "invalid"; tag = '"v2"'; file = "versions: [10]"; return route.fulfill({ status: 412, json: {} }); }
      if (response === "invalid") { response = "ok"; return route.fulfill({ status: 422, contentType: "application/problem+json", body: JSON.stringify({ violations: [{ field: "/file", code: "invalid", message: "Invalid YAML at line 1." }] }) }); }
      file = req.postDataJSON().file; tag = '"v3"'; rows = rows.map(r => ({ ...r, offered_versions: ["11"], etag: tag })); return route.fulfill({ json: rows[0], headers: { etag: tag } }); }
    if (req.method() === "POST") { posts.push({ key: req.headers()["idempotency-key"], body: req.postDataJSON() }); if (posts.length === 1) return route.fulfill({ status: 409, json: {} }); const created = { ...recipe, ...req.postDataJSON(), id: "new-id" }; rows = [...rows, created]; return route.fulfill({ status: 201, json: created }); }
    deletes.push(req.headers()["if-match"]); if (deletes.length === 1) return route.fulfill({ status: 409, json: {} }); rows = rows.filter(r => r.id !== recipe.id); return route.fulfill({ status: 204 });
  });
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto("/admin/recipes/");
  await expect(page.getByText("Quartz", { exact: true })).toBeVisible(); await expect(page.getByText("9, 8", { exact: true })).toBeVisible(); await expect(page.getByText("Debian, Fedora")).toBeVisible(); await expect(page.getByText("Unknown", { exact: true })).toBeVisible();
  await page.screenshot({ path: `${dir}/light-1440.png`, fullPage: true });
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; }); await page.screenshot({ path: `${dir}/dark-1440.png`, fullPage: true });
  await page.setViewportSize({ width: 320, height: 900 }); await page.screenshot({ path: `${dir}/narrow-320.png`, fullPage: true }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.setViewportSize({ width: 1440, height: 900 }); await page.getByRole("button", { name: "Edit Quartz" }).click(); await expect(page.getByLabel("Recipe file")).toHaveValue(file);
  await page.getByLabel("Recipe file").fill("versions: [11]"); await page.screenshot({ path: `${dir}/editor.png`, fullPage: true }); await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/This file changed/)).toBeVisible(); await expect(page.getByLabel("Recipe file")).toHaveValue("versions: [11]"); await expect(page.getByText("versions: [10]")).toBeVisible(); await page.screenshot({ path: `${dir}/stale-save.png`, fullPage: true });
  await page.getByRole("button", { name: "Save", exact: true }).click(); await expect(page.getByText("Invalid YAML at line 1.")).toBeVisible(); await expect(page.getByLabel("Recipe file")).toHaveValue("versions: [11]");
  await page.getByRole("button", { name: "Save", exact: true }).click(); await expect(page.getByText("11", { exact: true })).toBeVisible(); expect(puts).toEqual([{ tag: '"v1"', body: { file: "versions: [11]" } }, { tag: '"v2"', body: { file: "versions: [11]" } }, { tag: '"v2"', body: { file: "versions: [11]" } }]);
  await page.getByRole("button", { name: "Add recipe" }).click(); await page.getByLabel("Name", { exact: true }).fill("new-recipe"); await page.getByLabel("Display name", { exact: true }).fill("New recipe"); await page.getByLabel("Suggested PCI vendor (optional)").fill("10de"); await page.getByLabel("Recipe file").fill("versions: [1]"); await page.getByRole("dialog", { name: "Add recipe" }).getByRole("button", { name: "Add recipe" }).click(); await expect(page.getByText(/already exists/)).toBeVisible(); await page.getByRole("dialog", { name: "Add recipe" }).getByRole("button", { name: "Add recipe" }).click(); await expect(page.getByText("New recipe", { exact: true })).toBeVisible(); expect(posts).toHaveLength(2); expect(posts[0].key).toBeTruthy(); expect(posts[1].key).toBe(posts[0].key); expect(posts[0].body).toEqual({ name: "new-recipe", title: "New recipe", file: "versions: [1]", suggest_pci_vendor: "10de" });
  await page.getByRole("button", { name: "Delete Quartz" }).click(); await page.getByRole("button", { name: "Delete recipe", exact: true }).click(); await expect(page.getByText(/server refused/)).toBeVisible(); await page.getByRole("button", { name: "Delete recipe", exact: true }).click(); await expect(page.getByText("Quartz", { exact: true })).toHaveCount(0); expect(deletes).toEqual(['"v3"', '"v3"']);
});
test("non-admin can read but cannot mutate", async ({ page }) => {
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: false, expires_at: "2028-01-01T00:00:00Z", account } })); await page.route("**/api/v1/recipes**", route => route.fulfill({ json: { items: [recipe], total_size: 1 } }));
  await page.goto("/admin/recipes/"); await expect(page.getByText("Quartz", { exact: true })).toBeVisible(); await expect(page.getByText("Only administrators can change recipes.")).toBeVisible(); for (const name of ["Add recipe", "Edit Quartz", "Delete Quartz"]) await expect(page.getByRole("button", { name })).toBeDisabled();
});
