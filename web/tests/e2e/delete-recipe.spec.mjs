// Exercises U14-A61 from the exported Recipes route with synthetic API responses.
/* global document, getComputedStyle, innerWidth */
import { env } from "node:process";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";

const account = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", username: "operator", display_name: "Operator", kind: "local",
};
const runtime = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", name: "runtime-tools", title: "Runtime tools",
  versions: ["2"], offered_versions: ["2"], works_on: ["Debian"], etag: '"v1"',
};
const archive = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b03", name: "archive-tools", title: "Archive and compression tools",
  versions: ["8", "7"], offered_versions: ["8", "7"], works_on: ["Fedora", "Rocky"], etag: '"v8"',
};

async function mount(page, rows = [runtime, archive]) {
  const state = { rows, admin: true, writes: [], status: 204, reads: 0 };
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.route("**/api/v1/auth/session", route => route.fulfill({
    json: { auth: "session", is_admin: state.admin, expires_at: "2029-01-01T00:00:00Z", account },
  }));
  await page.route("**/api/v1/recipes?**", route => {
    state.reads += 1;
    return route.fulfill({ json: { items: state.rows, total_size: state.rows.length } });
  });
  await page.route("**/api/v1/admin/recipes/**", async route => {
    const request = route.request();
    const id = new URL(request.url()).pathname.split("/").pop();
    state.writes.push({ id, method: request.method(), etag: request.headers()["if-match"], body: request.postData() });
    if (state.status === 204) {
      state.rows = state.rows.filter(recipe => recipe.id !== id);
      await route.fulfill({ status: 204 });
    } else {
      await route.fulfill({ status: state.status, contentType: "application/problem+json",
        json: { status: state.status, title: "Delete refused" } });
    }
  });
  await page.goto("/admin/recipes/");
  await expect(page.getByRole("rowheader", { name: runtime.title })).toBeVisible();
  const dialog = page.getByRole("alertdialog");
  return {
    state, dialog,
    trigger: title => page.getByRole("button", { name: `Delete ${title}`, exact: true }),
    cancel: dialog.getByRole("button", { name: "Cancel" }),
    close: dialog.getByRole("button", { name: "Close" }),
    confirm: dialog.getByRole("button", { name: "Delete recipe", exact: true }),
  };
}

async function screenshot(page, name) {
  if (env.A61_EVIDENCE_DIR) {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${env.A61_EVIDENCE_DIR}/${name}.png` });
  }
}

test("U14-A61 uses safe keyboard focus, fits both themes and narrow widths, and reloads without a write", async ({ page }) => {
  const { state, dialog, trigger, cancel, close, confirm } = await mount(page);
  const entry = trigger(runtime.title);
  await entry.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveAccessibleName("Remove the Runtime tools recipe?");
  await expect(dialog).toHaveAccessibleDescription(/no longer be offered.*does not uninstall/);
  await expect(cancel).toBeFocused();
  await expect(close).toBeVisible();
  await expect(confirm).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(confirm).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(cancel).toBeFocused();
  await screenshot(page, "light-1444");

  const light = await dialog.evaluate(element => getComputedStyle(element).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => dialog.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(light);
  await screenshot(page, "dark-1444");

  await cancel.click();
  await expect(dialog).toHaveCount(0);
  await expect(entry).toBeFocused();
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 320, height: 640 });
  const longEntry = trigger(archive.title);
  await longEntry.click();
  await expect(dialog).toHaveAccessibleName("Remove the Archive and compression tools recipe?");
  await expect(confirm).toBeInViewport();
  await expect(cancel).toBeFocused();
  expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth &&
    document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await screenshot(page, "narrow-320");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(longEntry).toBeFocused();
  await longEntry.click();
  await close.click();
  await expect(dialog).toHaveCount(0);
  await expect(longEntry).toBeFocused();
  await longEntry.click();
  await page.reload();
  await expect(longEntry).toBeEnabled();
  await expect(dialog).toHaveCount(0);
  expect(state.writes).toEqual([]);
});

test("U14-A61 refreshes stale data and sends the new If-Match only after a second confirmation", async ({ page }) => {
  const { state, dialog, trigger, confirm } = await mount(page);
  const updated = { ...archive, title: "Compression suite", offered_versions: ["10"], works_on: ["Ubuntu"], etag: '"v9"' };
  await trigger(archive.title).click();
  state.rows = [runtime, updated];
  state.status = 412;
  await confirm.click();
  await expect(dialog).toHaveAccessibleName("Remove the Compression suite recipe?");
  await expect(dialog.getByText(/Review the current details/)).toBeVisible();
  await expect(dialog.getByText("10", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Ubuntu", { exact: true })).toBeVisible();
  await expect(dialog.locator(".delete-recipe-feedback")).toBeFocused();
  await expect(confirm).toBeEnabled();
  const original = { id: archive.id, method: "DELETE", etag: archive.etag, body: null };
  expect(state.reads).toBe(2);
  expect(state.writes).toEqual([original]);
  await screenshot(page, "stale-review");
  state.status = 204;
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger(updated.title)).toHaveCount(0);
  await expect(trigger(runtime.title)).toBeVisible();
  expect(state.writes).toEqual([original, { ...original, etag: updated.etag }]);
});

test("U14-A61 keeps an in-use recipe and disables confirmation after permission is lost", async ({ page }) => {
  const { state, dialog, trigger, cancel, confirm } = await mount(page);
  const entry = trigger(runtime.title);
  await entry.click();
  state.status = 409;
  await confirm.click();
  await expect(dialog.getByRole("alert")).toContainText("It may be in use.");
  await expect(dialog.locator(".delete-recipe-feedback")).toBeFocused();
  expect(state.writes).toHaveLength(1);

  state.admin = false;
  await confirm.click();
  await expect(dialog.getByRole("alert")).toHaveText("Only administrators can change recipes.");
  await expect(confirm).toBeDisabled();
  await confirm.press("Enter");
  await cancel.click();
  await expect(dialog).toHaveCount(0);
  await expect(entry).toBeFocused();
  await expect(entry).toBeDisabled();
  await entry.press("Enter");
  await expect(dialog).toHaveCount(0);
  expect(state.writes).toHaveLength(1);
});

test("U14-A61 blocks retries when the refreshed page no longer has the target", async ({ page }) => {
  const { state, dialog, trigger, confirm, cancel } = await mount(page);
  await trigger(archive.title).click();
  state.rows = [runtime];
  state.status = 412;
  await confirm.click();
  await expect(dialog.getByRole("alert")).toContainText("Could not refresh this recipe.");
  await expect(confirm).toBeDisabled();
  await confirm.press("Enter");
  await cancel.click();
  await expect(dialog).toHaveCount(0);
  expect(state.writes).toHaveLength(1);
});
