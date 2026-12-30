// Exercises A52 through the exported A11 route with a conditional users API fixture.
import { chooseOption } from "../choose-option.mjs";
import process from "node:process";
import { join } from "node:path";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";

const directory = "/api/v1/admin/users";
const targetName = "Morgan Reed";
const reviewCopy = "This account changed. Review the change, then retry.";
const account = (suffix, fields) => ({
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b" + suffix,
  kind: "local", username: "user-" + suffix, display_name: "Morgan Team " + suffix,
  is_admin: false, projects_created: 2, max_projects: 5, disabled: false,
  created_at: "2026-10-02T09:00:00Z",
  sign_in: { has_password: true, has_sso: true, sso_only: false }, etag: '"first-' + suffix + '"',
  ...fields,
});
const self = account("01", { display_name: "Pat Admin", username: "pat", is_admin: true });
const target = account("02", { display_name: targetName, username: "morgan.reed", is_admin: true });
const extra = account("03", { display_name: "Avery Shah", username: "avery", kind: "sso" });
const currentTag = '"revised-02"';
const changedName = "Morgan Ellis";
const targetPath = `${directory}/${target.id}`;

const drawer = page => page.getByRole("alertdialog");
const trigger = page => page.getByRole("button", { name: `Disable ${targetName}`, exact: true });
const submit = page => drawer(page).getByRole("button", { name: "Disable account", exact: true });
const userRow = (page, name) => page.getByRole("list", { name: "Users" }).getByRole("listitem").filter({ hasText: name });

async function openUsers(page, { isAdmin = true, rows = [self, target, extra], patchStatus, serverMessage,
  refreshStatus, untagged = false, patchGate, detailOnly = false } = {}) {
  const state = { writes: [], lists: [], details: [] };
  let currentRows = rows;
  let status = patchStatus;
  const problem = (route, status, detail, violations) => route.fulfill({ status, contentType: "application/problem+json",
    body: JSON.stringify({ title: "Account update refused", detail, status, violations }) });

  await page.route("**/api/**", async route => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    const method = request.method();
    if (method !== "GET") state.writes.push({
      method, pathname, etag: request.headers()["if-match"], type: request.headers()["content-type"],
      body: request.postDataJSON(),
    });
    if (pathname === "/api/v1/auth/session") return route.fulfill({ json: {
      is_admin: isAdmin, expires_at: "2030-01-01T00:00:00Z", auth: "session", account: self,
    } });
    if (pathname === directory && method === "GET") {
      state.lists.push(Object.fromEntries(searchParams));
      const size = Number(searchParams.get("page_size"));
      const offset = searchParams.has("page_token") ? size : 0;
      const kind = searchParams.get("kind");
      const query = searchParams.get("q")?.toLowerCase();
      const direction = searchParams.get("order_by") === "name desc" ? -1 : 1;
      const result = currentRows.filter(row => (!kind || row.kind === kind)
        && (!query || `${row.display_name} ${row.username}`.toLowerCase().includes(query)))
        .sort((a, b) => direction * a.display_name.localeCompare(b.display_name));
      const items = result.slice(offset, offset + size).map(row => untagged ? { ...row, etag: undefined } : row);
      return route.fulfill({ json: {
        items, total_size: result.length, next_page_token: offset + size < result.length ? "page-two" : null,
      } });
    }
    if (pathname === targetPath && method === "GET") {
      state.details.push(pathname);
      if (refreshStatus) return problem(route, refreshStatus, "The current account could not be read.");
      const { etag, ...row } = currentRows.find(row => row.id === target.id);
      return route.fulfill({ json: row, headers: { ETag: etag } });
    }
    if (pathname === targetPath && method === "PATCH") {
      if (patchGate) await patchGate;
      if (status === 412) {
        status = undefined;
        currentRows = currentRows.map(row => row.id === target.id
          ? { ...row, username: "morgan.ellis", display_name: changedName, etag: currentTag } : row);
        return problem(route, 412, "The account changed.");
      }
      if (status) return problem(route, status, serverMessage, detailOnly ? undefined : [{
        code: "account_update_refused", message: serverMessage,
      }]);
      const row = currentRows.find(row => row.id === target.id);
      if (request.headers()["if-match"] !== row.etag) return problem(route, 412, "The account changed.");
      const updated = { ...row, disabled: true, etag: '"disabled-02"' };
      currentRows = currentRows.map(row => row.id === target.id ? updated : row);
      return route.fulfill({ json: updated });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/admin/users/");
  return state;
}

async function capture(page, name) {
  const directory = process.env.A52_SCREENSHOTS_DIR;
  if (!directory) return;
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(directory, name + ".png"), animations: "disabled" });
}

test("opens the selected account and restores focus without a write", async ({ page }) => {
  const state = await openUsers(page);
  await expect(page.getByRole("button", { name: "Edit account for Pat Admin" })).toBeVisible();
  // A11 offers Disable on every active row, including the signed-in administrator's own.
  await expect(page.getByRole("button", { name: "Disable Pat Admin" })).toBeVisible();
  await trigger(page).focus();
  await page.keyboard.press("Enter");
  await expect(drawer(page)).toHaveAccessibleName(`Disable ${targetName}?`);
  await expect(drawer(page)).toContainText("morgan.reed");
  await expect(drawer(page)).toContainText("Administrator");
  await expect(drawer(page)).toContainText("Local");
  await expect(drawer(page)).toHaveAccessibleDescription(/blocks both password and SSO sign-in and ends every current session/);
  const cancel = drawer(page).getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(submit(page)).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger(page)).toBeFocused();
  await trigger(page).click();
  await cancel.click();
  await expect(trigger(page)).toBeFocused();
  await trigger(page).click();
  await page.reload();
  await expect(trigger(page)).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);
  expect(state.writes).toEqual([]);
});

test("does not expose A52 to a viewer", async ({ page }) => {
  const state = await openUsers(page, { isAdmin: false });
  await expect(page.getByText("Only administrators can manage users.")).toBeVisible();
  await expect(trigger(page)).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);
  expect(state.writes).toEqual([]);
});

test("sends exactly one conditional patch and preserves the filtered, sorted second page", async ({ page }) => {
  const { promise, resolve } = Promise.withResolvers();
  const rows = [self, target, extra, ...Array.from({ length: 10 }, (_, index) => account(String(index + 10)))];
  const state = await openUsers(page, { rows, patchGate: promise });
  const filter = page.getByLabel("Filter users");
  const kind = page.getByLabel("Account type");
  await expect(trigger(page)).toBeVisible();
  await filter.fill("Morgan");
  await chooseOption(kind, "local");
  await page.getByRole("button", { name: "Sort by name, ascending" }).click();
  await chooseOption(page.getByLabel("Rows per page"), "10");
  await page.getByRole("button", { name: "Next" }).click();
  const pageTwo = page.getByRole("status").filter({ hasText: "11–11 of 11 · Page 2" });
  await expect(pageTwo).toBeVisible();
  await trigger(page).click();
  await submit(page).focus();
  try {
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await expect(drawer(page).getByRole("button", { name: "Disabling…" })).toHaveAttribute("aria-busy", "true");
    await page.keyboard.press("Escape");
    await expect(drawer(page)).toBeVisible();
    await expect.poll(() => state.writes).toEqual([{ method: "PATCH", pathname: targetPath, etag: target.etag,
      type: "application/merge-patch+json", body: { disabled: true } }]);
  } finally {
    resolve();
  }
  await expect(drawer(page)).toBeHidden();
  await expect(userRow(page, targetName)).toContainText("Disabled");
  await expect(filter).toHaveValue("Morgan");
  await expect(kind).toHaveAttribute("data-value", "local");
  await expect(page.getByRole("button", { name: "Sort by name, descending" })).toBeVisible();
  await expect(pageTwo).toBeVisible();
  expect(state.lists.at(-1)).toMatchObject({ q: "Morgan", kind: "local", order_by: "name desc", page_token: "page-two" });
  expect(state.details).toEqual([]);
  expect(state.writes).toHaveLength(1);
});

for (const [patchStatus, serverMessage] of [
  [403, "Administrator permission is required for this account."],
  [404, "The selected account could not be found."],
  [409, "Keep a password-capable administrator."],
]) {
  test(`shows the server's ${patchStatus} violation and keeps the row active`, async ({ page }) => {
    const state = await openUsers(page, { patchStatus, serverMessage });
    await trigger(page).click();
    await submit(page).click();
    await expect(drawer(page).getByRole("alert")).toHaveText(serverMessage);
    await expect(drawer(page).getByRole("button", { name: "Cancel" })).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(userRow(page, targetName)).toContainText("Active");
    expect(state.writes).toHaveLength(1);
    expect(state.details).toEqual([]);
  });
}

test("shows status-specific feedback when a Problem has no violations", async ({ page }) => {
  const state = await openUsers(page, { patchStatus: 403, serverMessage: "Administrator required", detailOnly: true });
  await trigger(page).click();
  await submit(page).click();
  await expect(drawer(page).getByRole("alert")).toHaveText("You don’t have permission to disable this account.");
  expect(state.writes).toHaveLength(1);
});

test("refreshes one stale row and requires a fresh confirmation after 412", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  const state = await openUsers(page, { patchStatus: 412 });
  await trigger(page).click();
  await submit(page).click();
  await expect(drawer(page).getByRole("status")).toHaveText(reviewCopy);
  await expect(drawer(page)).toHaveAccessibleName(`Disable ${changedName}?`);
  await expect(drawer(page)).toContainText("morgan.ellis");
  await expect(drawer(page).locator('[tabindex="-1"]').filter({ hasText: reviewCopy })).toBeFocused();
  await expect(submit(page)).toBeEnabled();
  expect(state.details).toEqual([targetPath]);
  expect(state.writes.map(write => write.etag)).toEqual([target.etag]);
  await page.mouse.move(0, 0);
  await capture(page, "A52-412-review-1440");
  await submit(page).click();
  await expect(drawer(page)).toBeHidden();
  await expect(userRow(page, changedName)).toContainText("Disabled");
  expect(state.writes.map(write => write.etag)).toEqual([target.etag, currentTag]);
});

test("keeps the drawer open and blocks a stale retry if the row refresh fails", async ({ page }) => {
  const state = await openUsers(page, { patchStatus: 412, refreshStatus: 404 });
  await trigger(page).click();
  await submit(page).click();
  await expect(drawer(page).getByRole("alert")).toContainText("Couldn’t refresh this account.");
  await expect(submit(page)).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Enter");
  expect(state.details).toEqual([targetPath]);
  expect(state.writes).toHaveLength(1);
});

test("obtains a reviewed ETag before writing when a list row arrives without one", async ({ page }) => {
  const state = await openUsers(page, { untagged: true });
  await trigger(page).click();
  await submit(page).click();
  await expect(drawer(page).getByRole("status")).toHaveText("Review the current account before disabling it.");
  expect(state.details).toEqual([targetPath]);
  expect(state.writes).toEqual([]);
  await submit(page).click();
  await expect(drawer(page)).toBeHidden();
  expect(state.writes.map(write => write.etag)).toEqual([target.etag]);
});

for (const [scheme, width] of [["light", 1440], ["dark", 1440], ["light", 320], ["dark", 320]]) {
  test(`renders the ${scheme} drawer at ${width}px without horizontal overflow`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 640 });
    await page.emulateMedia({ colorScheme: scheme });
    const username = width === 320 ? "morgan.reed-long-unbroken-account-name-for-the-narrow-layout@example.net" : target.username;
    await openUsers(page, { rows: [self, { ...target, username }, extra] });
    await trigger(page).click();
    await expect(drawer(page)).toHaveCSS("background-color", scheme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(width);
    expect(await drawer(page).evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(await drawer(page).evaluate(el => el.clientWidth));
    for (const control of [drawer(page).getByText(username), drawer(page).getByRole("button", { name: "Cancel" }), submit(page)]) {
      await expect(control).toBeInViewport({ ratio: 1 });
    }
    if (width === 1440 && scheme === "light") {
      await page.evaluate(() => globalThis.document.fonts.ready);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#disable-account-title" });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts).toContainEqual(expect.objectContaining({ familyName: "Inter Variable", isCustomFont: true }));
      await cdp.detach();
    }
    if (width === 1440 || scheme === "light") await capture(page, `A52-${scheme}-${width}`);
  });
}
