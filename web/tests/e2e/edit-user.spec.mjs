// Exercises the built A12 drawer from A11 with synthetic API responses and recorded writes.
import { URL } from "node:url";
import { expect, test } from "@playwright/test";

const user = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b44",
  kind: "local",
  username: "lin",
  display_name: "Lin",
  is_admin: true,
  created_at: "2026-10-02T09:00:00Z",
  last_sign_in_at: "2026-12-26T10:02:00Z",
  sign_in: { has_password: true, has_sso: true, sso_only: false },
  projects_created: 4,
  max_projects: 5,
  over_limit: false,
};
const other = {
  ...user,
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b45",
  kind: "sso",
  username: "mai",
  display_name: "Mai",
  is_admin: false,
  sign_in: { has_password: false, has_sso: true, sso_only: true },
  disabled: true,
  projects_created: 1,
  max_projects: null,
};
const account = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b46", kind: "local", username: "operator", display_name: "Operator",
};
const base = "/api/v1/admin/users";
const writesFor = (state, method) => state.writes.filter(write => write.method === method);

async function stubUsers(page, { isAdmin = true, defaultLimit = 5, providerEnabled = true } = {}) {
  const state = {
    rows: [user, other].map(row => ({ ...row, sign_in: { ...row.sign_in } })),
    tag: '"user-1"', writes: [], details: [],
  };
  await page.clock.setFixedTime(new Date("2026-12-26T12:00:00Z"));
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname === "/api/v1/auth/session") return route.fulfill({
      json: { is_admin: isAdmin, expires_at: "2027-01-01T00:00:00Z", auth: "session", account },
    });
    if (pathname === "/api/v1/auth/config") return route.fulfill({
      json: { cluster_name: "Test cluster", nephos_version: "0.2.0", sso: { enabled: providerEnabled } },
    });
    if (pathname === "/api/v1/admin/settings") return route.fulfill({
      json: { projects: { default_max_projects: defaultLimit } },
    });
    if (pathname === base) return route.fulfill({
      json: { items: state.rows, total_size: state.rows.length, next_page_token: null },
    });
    const row = state.rows.find(item => pathname === base + "/" + item.id || pathname === base + "/" + item.id + "/password");
    if (!row) return route.fulfill({ status: 404, json: {} });
    const method = request.method();
    if (method === "GET") {
      state.details.push(row.id);
      return route.fulfill({ json: row, headers: { ETag: state.tag } });
    }
    const body = request.postDataJSON();
    const tag = request.headers()["if-match"];
    state.writes.push({ method, id: row.id, body, tag });
    if (method === "PATCH" && tag !== state.tag) return problem(route, 412);
    if (method === "PATCH" && state.rejectSave) return problem(route, 409, "Keep a password-capable administrator.");
    if (method === "POST" && state.rejectReset) return problem(route, 403, "Cluster policy blocks this reset.");
    if (method === "POST") return route.fulfill({ status: 204 });
    const { sso_only, ...update } = body;
    if (sso_only !== undefined) row.sign_in.sso_only = sso_only;
    Object.assign(row, update);
    return route.fulfill({ json: row });
  });
  await page.goto("/admin/users/");
  return state;
}

function problem(route, status, message) {
  return route.fulfill({
    status, contentType: "application/problem+json",
    json: { status, title: "Request rejected", violations: message ? [{ code: "user_policy", message }] : [] },
  });
}

async function openEditor(page, name, keyboard = false) {
  const actions = page.getByRole("button", { name: "Actions for " + name });
  const edit = page.getByRole("menuitem", { name: "Edit user…" });
  if (keyboard) {
    await actions.focus();
    await actions.press("Enter");
    await expect(edit).toBeFocused();
    await edit.press("Enter");
  } else {
    await actions.click();
    await edit.click();
  }
  const drawer = page.getByRole("dialog", { name: "Edit " + name });
  await expect(drawer.getByLabel("Project limit")).toBeVisible();
  return { drawer, actions };
}

for (const { width, scheme } of [
  { width: 1440, scheme: "light" }, { width: 1440, scheme: "dark" }, { width: 320, scheme: "light" },
]) {
  test(`A12 preserves keyboard navigation and actions at ${width}px in ${scheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    const state = await stubUsers(page);
    const { drawer, actions } = await openEditor(page, "Lin", true);
    const limit = drawer.getByLabel("Project limit");
    await expect(limit).toBeFocused();
    await expect(limit).toHaveAccessibleDescription("Empty: use the default, 5. Lin has created 4.");
    await expect(drawer).toContainText("lin · Created 2 Oct 2026");
    await expect(drawer.getByRole("switch", { name: "Admin" })).toBeChecked();
    await expect(drawer.getByRole("switch", { name: "Require SSO" })).toBeEnabled();
    await expect(drawer.getByText("Local password", { exact: true })).toBeVisible();
    await expect(drawer.getByText("SSO", { exact: true })).toBeVisible();
    await expect(drawer.getByRole("button", { name: "Reset password" })).toBeEnabled();
    await expect(drawer.getByRole("button", { name: "Disable account" })).toBeVisible();
    await expect(drawer).toHaveCSS("background-color", scheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const title = drawer.getByRole("heading", { name: "Edit Lin" });
    await expect(title).toHaveCSS("color", scheme === "dark" ? "rgb(232, 234, 237)" : "rgb(20, 24, 32)");
    const methods = drawer.getByRole("region", { name: "Sign-in methods" });
    await expect(methods).toHaveCSS("border-top-width", "0px");
    await expect(drawer.locator(".edit-user-body")).toHaveCSS("padding-left", width === 320 ? "16px" : "24px");
    expect(await drawer.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    expect(await page.evaluate(() => {
      const root = globalThis.document.documentElement;
      return root.scrollWidth <= root.clientWidth;
    })).toBe(true);

    await limit.fill("3");
    await expect(drawer.getByText("Lin will be over the limit.")).toBeVisible();
    await expect(drawer.getByText(/keeps all 4 projects\. They can’t create one until under 3/)).toBeVisible();
    const cancel = drawer.getByRole("button", { name: "Cancel" });
    for (const stop of [
      drawer.getByRole("switch", { name: "Admin" }),
      drawer.getByRole("switch", { name: "Require SSO" }),
      drawer.getByRole("button", { name: "Reset password" }),
      drawer.getByRole("button", { name: "Disable account" }), cancel,
    ]) {
      await page.keyboard.press("Tab");
      await expect(stop).toBeFocused();
    }
    await cancel.press("Enter");
    await expect(drawer).toBeHidden();
    await expect(actions).toBeFocused();
    expect(state.writes).toEqual([]);

    await openEditor(page, "Lin");
    await expect(limit).toHaveValue("5");
    await page.reload();
    await expect(actions).toBeVisible();
    await expect(drawer).toBeHidden();
    expect(state.writes).toEqual([]);
  });
}

test("the selected account and session role determine the available actions", async ({ page }) => {
  const state = await stubUsers(page, { defaultLimit: 0, providerEnabled: false });
  const { drawer } = await openEditor(page, "Mai");
  await expect(drawer.getByLabel("Project limit")).toHaveValue("");
  await expect(drawer.getByText(/default, 0. Mai has created 1/)).toBeVisible();
  await expect(drawer.getByText("Mai will be over the limit.")).toBeVisible();
  await expect(drawer.getByRole("switch", { name: "Admin" })).not.toBeChecked();
  await expect(drawer.getByRole("switch", { name: "Require SSO" })).toBeChecked();
  await expect(drawer.getByText("SSO required", { exact: true })).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Reset password" })).toBeDisabled();
  await expect(drawer.getByRole("button", { name: "Enable account" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();

  const lin = await openEditor(page, "Lin");
  await expect(lin.drawer.getByRole("switch", { name: "Require SSO" })).toBeDisabled();
  await expect(lin.drawer.getByText("The SSO provider is disabled.")).toBeVisible();
  expect(state.details).toEqual([other.id, user.id]);
  expect(state.writes).toEqual([]);

  const deniedPage = await page.context().newPage();
  const deniedState = await stubUsers(deniedPage, { isAdmin: false });
  await expect(deniedPage.getByText("Only administrators can manage users.")).toBeVisible();
  await expect(deniedPage.getByRole("button", { name: "Actions for Lin" })).toHaveCount(0);
  expect(deniedState.details).toEqual([]);
});

test("save preserves the draft on policy rejection and refreshes the ETag on 412", async ({ page }) => {
  const state = await stubUsers(page);
  const { drawer } = await openEditor(page, "Lin");
  const limit = drawer.getByLabel("Project limit");
  const save = drawer.getByRole("button", { name: "Save" });
  await limit.fill("-1");
  await save.click();
  await expect(limit).toHaveAccessibleDescription(/Enter a non-negative whole number/);
  await expect(limit).toBeFocused();
  expect(state.writes).toEqual([]);

  await limit.fill("");
  const admin = drawer.getByRole("switch", { name: "Admin" });
  await admin.click();
  await admin.click();
  await drawer.getByRole("switch", { name: "Require SSO" }).click();
  await drawer.getByRole("button", { name: "Disable account" }).click();
  await expect(drawer.getByText("Save to disable this account and end its active sessions.")).toBeVisible();
  state.rejectSave = true;
  await save.click();
  await expect(drawer.getByRole("alert")).toContainText("Keep a password-capable administrator.");
  await expect(limit).toHaveValue("");
  expect(writesFor(state, "PATCH")[0]).toEqual({
    method: "PATCH", id: user.id, body: { max_projects: null, sso_only: true, disabled: true }, tag: '"user-1"',
  });

  state.rejectSave = false;
  state.rows[0].max_projects = 7;
  state.rows[0].is_admin = false;
  state.tag = '"user-2"';
  await save.click();
  await expect(drawer.getByText("This user changed since you opened the editor.")).toBeVisible();
  await expect(drawer.getByText(/Current project limit: 7/)).toBeVisible();
  await expect(limit).toHaveValue("");
  await expect(admin).not.toBeChecked();
  await expect(drawer.getByRole("switch", { name: "Require SSO" })).toBeChecked();
  expect(writesFor(state, "PATCH")).toHaveLength(2);
  await save.click();
  await expect(drawer).toBeHidden();
  await expect(page.getByText("User updated.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Users", level: 1 })).toBeFocused();
  expect(writesFor(state, "PATCH")[2].tag).toBe('"user-2"');
});

test("password reset surfaces the policy response, keeps edits and can be retried", async ({ page }) => {
  const state = await stubUsers(page);
  const { drawer } = await openEditor(page, "Lin");
  await drawer.getByLabel("Project limit").fill("3");
  await drawer.getByRole("button", { name: "Reset password" }).click();
  const password = drawer.getByLabel("New password");
  await expect(password).toBeFocused();
  await password.fill("synthetic-reset-password");
  state.rejectReset = true;
  await drawer.getByRole("button", { name: "Set password" }).click();
  await expect(drawer.getByRole("alert")).toContainText("Cluster policy blocks this reset.");
  await expect(password).toHaveValue("synthetic-reset-password");
  state.rejectReset = false;
  await drawer.getByRole("button", { name: "Set password" }).click();
  await expect(drawer.getByText("Password reset.")).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Reset password" })).toBeFocused();
  await expect(drawer.getByLabel("Project limit")).toHaveValue("3");
  expect(writesFor(state, "POST")).toHaveLength(2);
  expect(state.writes[1]).toMatchObject({ id: user.id, body: { new_password: "synthetic-reset-password" } });
  expect(writesFor(state, "PATCH")).toEqual([]);
});
