// Exercises deletion through A11 with conditional requests and recovery.
import { chooseOption } from "../choose-option.mjs";
import { join } from "node:path";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";

const base = "/api/v1/admin/users";
const target = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", kind: "local", username: "morgan.reed",
  display_name: "Morgan Reed", is_admin: true, disabled: true, projects_created: 0, max_projects: 5,
  created_at: "2026-10-02T09:00:00Z", sign_in: { has_password: true, has_sso: true, sso_only: false }, etag: '"one"' };
const path = `${base}/${target.id}`;
const drawer = page => page.getByRole("alertdialog");
const submit = page => drawer(page).getByRole("button", { name: "Delete account" });
async function setup(page, { status, admin = true, refreshFails = false } = {}) {
  let row = { ...target };
  const other = { ...target, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b03", display_name: "Morgan Other", username: "other" };
  const writes = [], reads = [];
  await page.route("**/api/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === "/api/v1/auth/session") return route.fulfill({ json: { is_admin: admin,
      expires_at: "2030-01-01T00:00:00Z", auth: "session", account: target } });
    if (url.pathname === base && request.method() === "GET") return route.fulfill({ json: {
      items: row ? [row, other] : [other], total_size: row ? 2 : 1, next_page_token: null } });
    if (url.pathname === path && request.method() === "GET") {
      reads.push(path);
      if (refreshFails) return route.fulfill({ status: 404, json: {} });
      return route.fulfill({ json: row, headers: { ETag: row.etag } });
    }
    if (url.pathname === path && request.method() === "DELETE") {
      writes.push({ method: request.method(), etag: request.headers()["if-match"] });
      if (status) {
        const response = status; status = undefined;
        if (response === 412) row = { ...row, display_name: "Morgan Ellis", username: "morgan.ellis", etag: '"two"' };
        return route.fulfill({ status: response, contentType: "application/problem+json", body: JSON.stringify({
          status: response, violations: [{ code: "refused", message: "Server refused this deletion." }] }) });
      }
      row = null;
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/admin/users/");
  return { writes, reads };
}
async function open(page, name = "Morgan Reed") {
  await page.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Delete user" }).click();
}
async function capture(page, name) {
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join("/tmp/dex-forge/runs/U04-A53", name + ".png"), animations: "disabled" });
}
test("identity, keyboard, cancel, reload, and admin gate", async ({ page }) => {
  const state = await setup(page);
  await open(page);
  await expect(drawer(page)).toHaveAccessibleName("Delete Morgan Reed?");
  await expect(drawer(page)).toContainText("morgan.reed");
  await expect(drawer(page)).toContainText("Administrator");
  await expect(drawer(page)).toContainText("Local");
  await expect(drawer(page)).toHaveAccessibleDescription(/account and its bindings.*provider account stays intact/);
  await expect(drawer(page).getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Tab"); await expect(submit(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Actions for Morgan Reed" })).toBeFocused();
  await open(page); await page.reload();
  await expect(drawer(page)).toHaveCount(0);
  expect(state.writes).toEqual([]);
});
test("viewer cannot reach deletion", async ({ page }) => {
  const state = await setup(page, { admin: false });
  await expect(page.getByText("Only administrators can manage users.")).toBeVisible();
  expect(state.writes).toEqual([]);
});
test("deletes once with the row ETag and preserves navigation", async ({ page }) => {
  const state = await setup(page);
  await page.getByLabel("Filter users").fill("Morgan");
  await chooseOption(page.getByLabel("Account type"), "local");
  await page.getByRole("button", { name: "Sort by name, ascending" }).click();
  await open(page); await submit(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Actions for Morgan Reed" })).toHaveCount(0);
  await expect(page.getByLabel("Filter users")).toHaveValue("Morgan");
  await expect(page.getByLabel("Account type")).toHaveAttribute("data-value", "local");
  await expect(page.getByRole("button", { name: "Sort by name, descending" })).toBeVisible();
  expect(state.writes).toEqual([{ method: "DELETE", etag: '"one"' }]);
});
test("412 refreshes and focuses review before retry", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await setup(page, { status: 412 });
  await open(page); await submit(page).click();
  await expect(drawer(page)).toHaveAccessibleName("Delete Morgan Ellis?");
  await expect(drawer(page).locator('[tabindex="-1"]')).toBeFocused();
  await expect(drawer(page)).toContainText("Review the change, then retry.");
  await capture(page, "A53-412-review-1440");
  await submit(page).click(); await expect(drawer(page)).toHaveCount(0);
  expect(state.reads).toEqual([path]);
  expect(state.writes.map(w => w.etag)).toEqual(['"one"', '"two"']);
});
for (const status of [403, 404, 409]) test(`${status} keeps the server message visible`, async ({ page }) => {
  const state = await setup(page, { status });
  await open(page); await submit(page).click();
  await expect(drawer(page).getByRole("alert")).toHaveText("Server refused this deletion.");
  expect(state.writes).toHaveLength(1);
});
test("failed refresh prevents a stale retry", async ({ page }) => {
  const state = await setup(page, { status: 412, refreshFails: true });
  await open(page); await submit(page).click();
  await expect(drawer(page).getByRole("alert")).toContainText("Couldn’t refresh this account.");
  await expect(submit(page)).toHaveAttribute("aria-disabled", "true");
  expect(state.writes).toHaveLength(1);
});
for (const [scheme, width] of [["light", 1440], ["dark", 1440], ["light", 320]]) test(`${scheme} ${width} layout`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 320 ? 640 : 900 });
  await page.emulateMedia({ colorScheme: scheme });
  await setup(page); await open(page);
  await expect(drawer(page)).toHaveCSS("background-color", scheme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
  expect(await drawer(page).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(submit(page)).toBeInViewport({ ratio: 1 });
  await capture(page, `A53-${scheme}-${width}`);
});
