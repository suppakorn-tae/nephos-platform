// Exercises the A11 directory and A49 actions in the browser with the exported dashboard styles.
import { chooseOption } from "../choose-option.mjs";
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

// Freeze the browser clock so relative "Today/Yesterday" labels do not depend on when CI runs.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-26T12:00:00Z") });
});

const USERS = [
  {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", kind: "local", username: "tae", display_name: "Tae",
    is_admin: true, created_at: "2026-10-02T09:00:00Z", projects_created: 4, max_projects: 5,
    over_limit: false, last_sign_in_at: "2026-12-26T09:00:00Z",
    sign_in: { has_password: true, has_sso: true, sso_only: false },
  },
  {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", kind: "sso", username: "mai@homelab", display_name: "Mai",
    is_admin: false, created_at: "2026-11-02T09:00:00Z", projects_created: 2, max_projects: 5,
    over_limit: false, last_sign_in_at: "2026-12-25T10:00:00Z",
    sign_in: { has_password: false, has_sso: true, sso_only: false },
  },
  {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b03", kind: "local", username: "pim", display_name: "Pim",
    is_admin: false, created_at: "2026-12-02T09:00:00Z", projects_created: 0, max_projects: null,
    over_limit: false, last_sign_in_at: null,
    sign_in: { has_password: true, has_sso: false, sso_only: false },
  },
  {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b04", kind: "local", username: "guest", display_name: "Guest",
    is_admin: false, created_at: "2026-12-10T09:00:00Z", projects_created: 0, max_projects: 5,
    over_limit: false, disabled: true, last_sign_in_at: null,
    sign_in: { has_password: true, has_sso: false, sso_only: false },
  },
];
const ALTERNATE = [
  {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b05", kind: "iam", username: "nok@homelab", display_name: "Nok",
    is_admin: false, created_at: "2026-09-02T09:00:00Z", projects_created: 1, max_projects: 3,
    over_limit: true, last_sign_in_at: "2026-12-03T09:00:00Z",
    sign_in: { has_password: false, has_sso: false, sso_only: false },
  },
  {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b06", kind: "sso", username: "orchid", display_name: "Orchid",
    is_admin: true, created_at: "2026-08-02T09:00:00Z", projects_created: 9, max_projects: 5,
    over_limit: true, last_sign_in_at: null,
    sign_in: { has_password: true, has_sso: true, sso_only: true },
  },
];

// The shell reuses ProjectScope, which reads Next router state; the fixture stubs it.
const stubNextNavigation = {
  name: "stub-next-navigation",
  setup(build) {
    build.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "next-navigation-stub", namespace: "stub" }));
    build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
      loader: "js",
      contents: "export function useSearchParams() { return new URLSearchParams(); }\nexport function usePathname() { return \"/\"; }\n",
    }));
  },
};

let assetsPromise;
function assets() {
  assetsPromise ??= (async () => {
    const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
    const links = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
    expect(links, "the dashboard export links its compiled styles").toBeTruthy();
    const bundle = await build({
      entryPoints: [fileURLToPath(new URL("../fixtures/users.tsx", import.meta.url))],
      bundle: true,
      plugins: [stubNextNavigation],
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      write: false,
      outdir: "/virtual-users-fixture",
    });
    const script = bundle.outputFiles.filter(file => file.path.endsWith(".js")).map(file => file.text).join("");
    const css = bundle.outputFiles.filter(file => file.path.endsWith(".css")).map(file => file.text).join("\n");
    return { styles: links.join(""), script, css };
  })();
  return assetsPromise;
}

async function openUsers(page, fixture) {
  const { styles, script, css } = await assets();
  await page.addInitScript(data => { globalThis.usersFixture = data; }, fixture);
  await page.route("**/test-users.js", route => route.fulfill({
    contentType: "text/javascript", body: script,
  }));
  await page.route("**/test-users/", route => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">\n" +
      "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n" +
      "<title>Users fixture</title>" + styles + "<style>" + css + "</style>\n" +
      "<script defer src=\"/test-users.js\"></script></head><body><div id=\"fixture\"></div></body></html>",
  }));
  await page.goto("/test-users/");
  await expect(page.getByRole("heading", { name: "Users", exact: true })).toBeVisible();
}

const eventsOf = page => page.evaluate(() => globalThis.usersEvents);
const setMutation = (page, state) => page.evaluate(state => globalThis.usersControl.setMutation(state), state);
const setRead = (page, state) => page.evaluate(state => globalThis.usersControl.setRead(state), state);
const focusedLabel = page => page.evaluate(() => {
  const el = globalThis.document.activeElement;
  return el?.getAttribute("aria-haspopup") === "menu" ? el.getAttribute("aria-label")
    : el?.id || el?.getAttribute("aria-label") || el?.innerText || "";
});
const rowOf = (page, name) => page.getByRole("list", { name: "Users" }).getByRole("listitem")
  .filter({ hasText: name });

test("the directory renders rows, counters and status from its inputs", async ({ page }) => {
  await openUsers(page, { users: USERS, isAdmin: true });
  await expect(page.getByRole("heading", { name: /Users \(4\)/ })).toBeVisible();
  const tae = rowOf(page, "Tae");
  await expect(tae.getByText("tae", { exact: true })).toBeVisible();
  await expect(tae.getByText("Local")).toBeVisible();
  await expect(tae.getByText("4 of 5")).toBeVisible();
  await expect(tae.getByText("Active")).toBeVisible();
  await expect(rowOf(page, "Mai").getByText("SSO")).toBeVisible();
  await expect(rowOf(page, "Mai").getByText("Yesterday")).toBeVisible();
  await expect(rowOf(page, "Pim").getByText("0 · no limit")).toBeVisible();
  await expect(rowOf(page, "Guest").getByText("Disabled")).toBeVisible();
  await expect(rowOf(page, "Guest").getByText("Never")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "1–4 of 4" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create local user" })).toBeVisible();
  expect(await eventsOf(page)).toEqual([]);
});

test("a different dataset changes every row, counter and status", async ({ page }) => {
  await openUsers(page, { users: ALTERNATE, isAdmin: true });
  await expect(page.getByRole("heading", { name: /Users \(2\)/ })).toBeVisible();
  const nok = rowOf(page, "Nok");
  await expect(nok.getByText("IAM")).toBeVisible();
  await expect(nok.getByText("1 of 3")).toBeVisible();
  await expect(rowOf(page, "Orchid").getByText("9 of 5")).toBeVisible();
  await expect(rowOf(page, "Orchid").getByText("Never")).toBeVisible();
  await expect(rowOf(page, "Orchid").getByRole("button", { name: /Reset password/ })).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "1–2 of 2" })).toBeVisible();
});

test("a non-admin loses the collection and every mutation control", async ({ page }) => {
  await openUsers(page, { users: USERS, isAdmin: false });
  await expect(page.getByRole("alert")).toContainText("Only administrators can manage users.");
  await expect(page.getByRole("button", { name: "Create local user" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Actions for / })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Users" })).toHaveCount(0);
});

test("search narrows the page, distinguishes no-match and clears in place", async ({ page }) => {
  await openUsers(page, { users: USERS, isAdmin: true });
  const filter = page.getByPlaceholder("Filter by name or account");
  await filter.fill("mai");
  await expect(page.getByRole("list", { name: "Users" }).getByRole("listitem")).toHaveCount(1);
  await expect(rowOf(page, "Mai")).toBeVisible();
  expect(await eventsOf(page)).toEqual([{ event: "filter", value: "mai" }]);
  await filter.fill("zz");
  await expect(page.getByRole("status").filter({ hasText: "No users match this filter." })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(filter).toHaveValue("");
  await expect(page.getByRole("list", { name: "Users" }).getByRole("listitem")).toHaveCount(4);
});

test("kind, sort, page size and paging all emit their owner callbacks", async ({ page }) => {
  await openUsers(page, { users: USERS, isAdmin: true });
  await chooseOption(page.getByLabel("Account type"), "sso");
  await expect(page.getByRole("list", { name: "Users" }).getByRole("listitem")).toHaveCount(1);
  await chooseOption(page.getByLabel("Account type"), "all");
  await page.getByRole("button", { name: "Sort by name, ascending" }).click();
  expect(await eventsOf(page)).toContainEqual({ event: "sort", sort: "name-desc" });
  await expect(page.getByRole("button", { name: "Sort by name, descending" })).toBeVisible();
});

test("page size and cursor paging emit their owner callbacks", async ({ page }) => {
  const many = Array.from({ length: 12 }, (_, index) => ({
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a20" + String(index).padStart(2, "0"),
    kind: "local",
    username: "user-" + index,
    display_name: "User " + String(index).padStart(2, "0"),
    is_admin: false,
    created_at: "2026-10-02T09:00:00Z",
    projects_created: index,
    max_projects: 5,
    over_limit: false,
    last_sign_in_at: null,
  }));
  await openUsers(page, { users: many, isAdmin: true });
  await expect(page.getByRole("status").filter({ hasText: "1–12 of 12 · Page 1" })).toBeVisible();
  await chooseOption(page.getByLabel("Rows per page"), "10");
  await expect(page.getByRole("status").filter({ hasText: "1–10 of 12 · Page 1" })).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("status").filter({ hasText: "11–12 of 12 · Page 2" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Users" }).getByRole("listitem")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Next" })).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("button", { name: "Previous" }).click();
  await expect(page.getByRole("status").filter({ hasText: "1–10 of 12 · Page 1" })).toBeVisible();
  expect(await eventsOf(page)).toContainEqual({ event: "next" });
  expect(await eventsOf(page)).toContainEqual({ event: "previous" });
});

test("create validates, submits once, shows pending and closes only on success", async ({ page }) => {
  await openUsers(page, { users: USERS, isAdmin: true });
  await page.getByRole("button", { name: "Create local user" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Create local user" })).toBeVisible();
  await dialog.getByRole("button", { name: "Create user" }).click();
  await expect(dialog.getByText("Enter a username.")).toBeVisible();
  await expect(dialog.getByText("Enter a display name.")).toBeVisible();
  await expect(dialog.getByText("Enter a password.")).toBeVisible();
  await expect.poll(() => focusedLabel(page)).toBe("users-create-username");
  await dialog.getByLabel("Username", { exact: true }).fill("pim");
  await dialog.getByLabel("Display name").fill("Pim");
  await dialog.getByLabel("Password").fill("synthetic-password-1");
  await dialog.getByRole("button", { name: "Create user" }).click();
  expect(await eventsOf(page)).toEqual([{
    event: "create",
    draft: { username: "pim", displayName: "Pim", email: "", password: "synthetic-password-1", isAdmin: false, maxProjects: "" },
  }]);
  await setMutation(page, { pending: { action: "create" } });
  await expect(dialog.getByRole("button", { name: "Creating…" })).toHaveAttribute("aria-busy", "true");
  await setMutation(page, { pending: null });
  await expect(dialog).toBeHidden();
  await expect.poll(() => focusedLabel(page)).toBe("+ Create local user");

  // A failed create keeps the draft open with the owner's mapped violations.
  await page.getByRole("button", { name: "Create local user" }).click();
  await dialog.getByLabel("Username", { exact: true }).fill("pim");
  await dialog.getByLabel("Display name").fill("Pim");
  await dialog.getByLabel("Password").fill("synthetic-password-1");
  await dialog.getByRole("button", { name: "Create user" }).click();
  const failure = { action: "create", messages: ["That username is already taken."], fields: { username: ["That username is already taken."] } };
  await setMutation(page, { pending: { action: "create" }, failure });
  await setMutation(page, { pending: null, failure });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("alert")).toContainText("That username is already taken.");
  await expect(dialog.getByLabel("Username", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  expect(await eventsOf(page)).toHaveLength(2);
});

test("A50 copy: the password hint and the closing helper follow the typed username", async ({ page }) => {
  await openUsers(page, { users: USERS, isAdmin: true });
  await page.getByRole("button", { name: "Create local user" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByText("Use at least 12 characters.")).toBeVisible();
  // The helper starts neutral while the username is empty and stays plain text, not an alert.
  const helper = dialog.locator("p.users-dialog-helper");
  await expect(helper).toHaveText("This user can link SSO later in Profile.");
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await dialog.getByLabel("Username", { exact: true }).fill("pim");
  await expect(helper).toHaveText("pim can link SSO later in Profile. Add pim to a project to grant access.");
  await expect(dialog.getByText("This user can link SSO later in Profile.")).toHaveCount(0);
});

test("the row name editor prefills the row draft and Escape hands focus back", async ({ page }) => {
  await openUsers(page, { users: USERS, isAdmin: true });
  const editName = rowOf(page, "Tae").getByRole("button", { name: "Edit Tae" });
  await editName.click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("heading", { name: "Edit Tae" })).toBeVisible();
  await expect(dialog.getByLabel("Display name")).toHaveValue("Tae");
  await expect(dialog.getByLabel("Project limit")).toHaveValue("5");
  await dialog.getByLabel("Display name").fill("Tae L");
  await dialog.getByRole("button", { name: "Save" }).click();
  expect(await eventsOf(page)).toEqual([{
    event: "edit", userId: USERS[0].id, draft: { displayName: "Tae L", email: "", maxProjects: "5" },
  }]);
  await setMutation(page, { pending: { action: "edit", userId: USERS[0].id } });
  // The fixture is the owner: let its pending render land before settling, otherwise React
  // coalesces pending -> null and no real owner would ever do that.
  await expect(dialog.getByRole("button", { name: "Saving…" })).toBeVisible();
  await setMutation(page, { pending: null });
  await expect(dialog).toBeHidden();

  await editName.click();
  await dialog.getByLabel("Display name").fill("Scratch");
  // Radix handles Escape only while focus is inside the dialog; make that explicit so a slow
  // CI runner cannot press the key before the reopened dialog has taken focus.
  await expect(dialog.getByLabel("Display name")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden({ timeout: 10000 });
  await expect(editName).toBeFocused();
  expect(await eventsOf(page)).toHaveLength(1);
});

test("a coalesced pending settle still closes the confirmation", async ({ page }) => {
  await openUsers(page, { users: USERS, isAdmin: true });
  await page.getByRole("button", { name: "Actions for Guest" }).click();
  await page.getByRole("menuitem", { name: "Delete user" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("heading", { name: "Delete Guest?" })).toBeVisible();
  await dialog.getByRole("button", { name: "Delete account" }).click();
  // Owner sets pending and clears it in one task: React batches it, so no render ever shows pending.
  await page.evaluate(id => {
    globalThis.usersControl.setMutation({ pending: { action: "delete", userId: id } });
    globalThis.usersControl.setMutation({ pending: null });
  }, USERS[3].id);
  await expect(dialog).toBeHidden({ timeout: 10000 });
});

test("A51 reset drawer validates both fields, submits and keeps values on rejection", async ({ page }) => {
  await openUsers(page, { users: USERS, isAdmin: true });
  const reset = page.getByRole("button", { name: "Reset password for Tae" });
  await reset.click();
  const drawer = page.getByRole("dialog", { name: "Reset local password" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("heading", { name: "Reset local password" })).toBeVisible();
  await expect(drawer.getByText("Administration / Set password")).toBeVisible();
  await expect(drawer.getByText("tae · Local password and Homelab SSO")).toBeVisible();
  await expect(drawer.getByText(
    "Use at least 12 characters. Resetting the password ends other sessions. Homelab SSO stays connected.",
  )).toBeVisible();

  // Local confirmation runs before any write: short and mismatched values stay in the drawer.
  await drawer.getByLabel("New password").fill("short");
  await drawer.getByLabel("Confirm password").fill("mismatch");
  await drawer.getByRole("button", { name: "Set password" }).click();
  // exact keeps the field error distinct from the guidance sentence that starts the same.
  await expect(drawer.getByText("Use at least 12 characters.", { exact: true })).toBeVisible();
  await expect(drawer.getByText("The passwords do not match.")).toBeVisible();
  await expect.poll(() => focusedLabel(page)).toBe("users-reset-password");
  expect(await eventsOf(page)).toEqual([]);

  // A valid pair submits once and shows its pending state while the request runs.
  await drawer.getByLabel("New password").fill("synthetic-password-2");
  await drawer.getByLabel("Confirm password").fill("synthetic-password-2");
  await drawer.getByRole("button", { name: "Set password" }).click();
  expect(await eventsOf(page)).toEqual([{ event: "reset", userId: USERS[0].id, password: "synthetic-password-2" }]);
  await setMutation(page, { pending: { action: "reset", userId: USERS[0].id } });
  await expect(drawer.getByRole("button", { name: "Setting…" })).toHaveAttribute("aria-busy", "true");
  await setMutation(page, { pending: null });
  await expect(drawer).toBeHidden();
  await expect(reset).toBeFocused();

  // Escape cancels without a write and hands focus back to the row action.
  await reset.click();
  await expect(drawer).toBeVisible();
  await drawer.getByLabel("New password").fill("synthetic-password-3");
  await drawer.getByLabel("Confirm password").fill("synthetic-password-3");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden({ timeout: 10000 });
  await expect(reset).toBeFocused();
  expect(await eventsOf(page)).toHaveLength(1);

  // A policy rejection surfaces in the drawer with the typed values preserved.
  await reset.click();
  await drawer.getByLabel("New password").fill("synthetic-password-4");
  await drawer.getByLabel("Confirm password").fill("synthetic-password-4");
  await drawer.getByRole("button", { name: "Set password" }).click();
  const failure = { action: "reset", userId: USERS[0].id, messages: ["That password violates the sign-in policy."] };
  await setMutation(page, { pending: { action: "reset", userId: USERS[0].id }, failure });
  await setMutation(page, { pending: null, failure });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("alert")).toContainText("That password violates the sign-in policy.");
  await expect(drawer.getByLabel("New password")).toHaveValue("synthetic-password-4");
  await expect(drawer.getByLabel("Confirm password")).toHaveValue("synthetic-password-4");
  await drawer.getByRole("button", { name: "Cancel" }).click();
  await expect(drawer).toBeHidden();
  expect(await eventsOf(page)).toHaveLength(2);
});

test("disable and delete confirm with impact and emit their callbacks", async ({ page }) => {
  await openUsers(page, { users: USERS, isAdmin: true });
  const disable = page.getByRole("button", { name: "Disable Mai" });
  await disable.click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("heading", { name: "Disable Mai?" })).toBeVisible();
  await expect(dialog).toContainText("Disabling this account blocks both password and SSO sign-in and ends every current session.");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(disable).toBeFocused();
  expect(await eventsOf(page)).toEqual([]);

  await disable.click();
  await dialog.getByRole("button", { name: "Disable account" }).click();
  expect(await eventsOf(page)).toEqual([{ event: "disable", userId: USERS[1].id, disabled: true }]);
  await setMutation(page, { pending: { action: "disable", userId: USERS[1].id } });
  await expect(dialog.getByRole("button", { name: "Disabling…" })).toHaveAttribute("aria-busy", "true");
  await setMutation(page, { pending: null });
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Actions for Guest" }).click();
  await page.getByRole("menuitem", { name: "Delete user" }).click();
  await expect(dialog.getByRole("heading", { name: "Delete Guest?" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Delete account" })).toHaveAttribute("data-variant", "destructive");
  await dialog.getByRole("button", { name: "Delete account" }).click();
  expect(await eventsOf(page)).toContainEqual({ event: "delete", userId: USERS[3].id });
});

test("inline action availability follows the account's status and sign-in methods", async ({ page }) => {
  await openUsers(page, { users: USERS, isAdmin: true });
  const tae = rowOf(page, "Tae");
  for (const [name, label] of [["Edit account for Tae", "Edit"], ["Disable Tae", "Disable"], ["Reset password for Tae", "Reset password"]]) {
    const action = tae.getByRole("button", { name });
    await expect(action).toHaveText(label);
    await expect(action.locator("svg[aria-hidden=true]")).toBeVisible();
  }
  const mai = rowOf(page, "Mai");
  await expect(mai.getByRole("button", { name: "Disable Mai" })).toBeVisible();
  await expect(mai.getByRole("button", { name: "Reset password for Mai" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Actions for / })).toHaveCount(1);

  const guest = rowOf(page, "Guest");
  await expect(guest.getByRole("button", { name: "Disable Guest" })).toHaveCount(0);
  await expect(guest.getByRole("button", { name: "Reset password for Guest" })).toHaveCount(0);
  const enable = guest.getByRole("button", { name: "Enable Guest" });
  await expect(enable).toBeVisible();
  await enable.click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("heading", { name: "Enable Guest?" })).toBeVisible();
  await dialog.getByRole("button", { name: "Enable" }).click();
  expect(await eventsOf(page)).toEqual([{ event: "disable", userId: USERS[3].id, disabled: false }]);
});

test("keyboard walks the controls and the row menu restores focus", async ({ page }) => {
  await openUsers(page, { users: USERS, isAdmin: true });
  await page.getByPlaceholder("Filter by name or account").focus();
  // Rows sort by display name, so Guest leads the tab order.
  const order = ["users-filter", "users-kind", "Sort by name, ascending", "Edit Guest", "Edit account for Guest",
    "Enable Guest", "Actions for Guest"];
  for (const stop of order) {
    await expect.poll(() => focusedLabel(page)).toBe(stop);
    if (stop !== "Actions for Guest") await page.keyboard.press("Tab");
  }
  const kebab = page.getByRole("button", { name: "Actions for Guest" });
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu", { name: "Actions for Guest" });
  await expect(menu).toBeVisible();
  const deleteUser = menu.getByRole("menuitem", { name: "Delete user" });
  await expect(menu.getByRole("menuitem")).toHaveCount(1);
  await expect(deleteUser).toBeFocused();
  await expect(kebab).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(kebab).toBeFocused();
  await expect(kebab).toHaveAttribute("aria-expanded", "false");
  expect(await eventsOf(page)).toEqual([]);
});

test("loading and failed reads stay visible and Retry emits a refresh", async ({ page }) => {
  await openUsers(page, { users: USERS, isAdmin: true });
  await setRead(page, { loading: true });
  await expect(page.locator(".read-skeleton")).toBeVisible();
  await expect(page.locator(".read-skeleton").getByText("Loading users…")).toBeVisible();
  await setRead(page, {
    loading: false,
    failure: { title: "Couldn’t load users.", instruction: "Retry shortly.", requestId: "req-42" },
  });
  await expect(page.getByRole("alert")).toContainText("Couldn’t load users.");
  await expect(page.getByText("req-42")).toBeVisible();
  await page.getByRole("button", { name: "Retry" }).click();
  expect(await eventsOf(page)).toEqual([{ event: "refresh" }]);
});

test("reloading never runs a mutation and the screen starts closed", async ({ page }) => {
  const apiRequests = [];
  page.on("request", request => { if (request.url().includes("/api/")) apiRequests.push(request.url()); });
  await openUsers(page, { users: USERS, isAdmin: true });
  await page.getByRole("button", { name: "Actions for Guest" }).click();
  await expect(page.getByRole("menu", { name: "Actions for Guest" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Users", exact: true })).toBeVisible();
  await expect(page.getByRole("menu", { name: "Actions for Guest" })).toBeHidden();
  expect(await eventsOf(page)).toEqual([]);
  expect(apiRequests).toEqual([]);
});

for (const scheme of ["light", "dark"]) {
  test(`the screen renders in the ${scheme} theme without overflow`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    const users = USERS.map(user => user.username === "pim" ? { ...user, username: "pim".repeat(21) } : user);
    await openUsers(page, { users, isAdmin: true });
    const section = page.getByRole("region", { name: "Users" });
    await expect(section).toBeVisible();
    const background = await section.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
    expect(background).toBe(scheme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
    const kebab = page.getByRole("button", { name: "Actions for Guest" });
    const menu = page.getByRole("menu", { name: "Actions for Guest" });
    const deleteUser = menu.getByRole("menuitem", { name: "Delete user" });
    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 640 });
      expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(width);
      for (const row of await page.getByRole("list", { name: "Users" }).getByRole("listitem").all()) {
        expect(await row.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(await row.evaluate(el => el.clientWidth));
      }
      const reset = page.getByRole("button", { name: "Reset password for Tae" });
      await expect(reset).toBeVisible();
      const resetBounds = await reset.boundingBox();
      expect(resetBounds.x + resetBounds.width).toBeLessThanOrEqual(width);
      await kebab.click();
      await expect(deleteUser).toBeFocused();
      await expect(deleteUser).toHaveCSS("color", scheme === "light" ? "rgb(201, 48, 44)" : "rgb(242, 139, 130)");
      const bounds = await menu.boundingBox();
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      await page.keyboard.press("Escape");
      await expect(kebab).toBeFocused();
      // The A51 drawer stays inside the viewport in both themes, down to 320 px.
      await reset.click();
      const drawer = page.getByRole("dialog", { name: "Reset local password" });
      await expect(drawer).toBeVisible();
      expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(width);
      const drawerBounds = await drawer.boundingBox();
      expect(drawerBounds.x).toBeGreaterThanOrEqual(0);
      expect(drawerBounds.x + drawerBounds.width).toBeLessThanOrEqual(width);
      await page.keyboard.press("Escape");
      await expect(drawer).toBeHidden();
      await expect(reset).toBeFocused();
    }
  });
}

// --- Routed screen: the export mounts the owner layer against stubbed API reads. ---
const sessionFixture = isAdmin => ({
  is_admin: isAdmin,
  expires_at: new Date(Date.now() + 3600e3).toISOString(),
  auth: "session",
  account: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", kind: "local", username: "tae", display_name: "Tae" },
});
const userFixture = (suffix, overrides = {}) => ({
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b" + suffix,
  kind: "local",
  username: "user-" + suffix,
  display_name: "User " + suffix,
  created_at: "2026-10-02T09:00:00Z",
  max_projects: 5,
  is_admin: false,
  sign_in: { has_password: true, has_sso: false, sso_only: false },
  ...overrides,
});

// Stubs the whole API surface the A11 owner layer calls and records every mutation.
async function openRoutedUsers(page, { rows, isAdmin = true, readStatus = 200 }) {
  const control = { readStatus, failPatch: undefined };
  const state = { rows: rows.map(row => ({ ...row })), posts: [], patches: [], deletes: [], resets: [] };
  await page.route("**/api/**", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname === "/api/v1/auth/session") {
      return control.readStatus === 200
        ? route.fulfill({ contentType: "application/json", body: JSON.stringify(sessionFixture(isAdmin)) })
        : route.fulfill({ status: control.readStatus, contentType: "application/json", body: JSON.stringify({ title: "Down" }) });
    }
    if (pathname === "/api/v1/admin/users" && request.method() === "GET") {
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ items: state.rows, total_size: state.rows.length, next_page_token: null }),
      });
    }
    if (pathname === "/api/v1/admin/users" && request.method() === "POST") {
      const body = JSON.parse(request.postData() ?? "{}");
      state.posts.push({ body, headers: request.headers() });
      const created = userFixture(String(state.rows.length + 1).padStart(2, "0"), { username: body.username, display_name: body.display_name });
      state.rows.push(created);
      return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(created) });
    }
    const tail = pathname.split("/").pop();
    if (pathname.startsWith("/api/v1/admin/users/") && tail === "password" && request.method() === "POST") {
      state.resets.push(JSON.parse(request.postData() ?? "{}"));
      return route.fulfill({ status: 204 });
    }
    if (pathname.startsWith("/api/v1/admin/users/")) {
      const id = pathname.split("/").pop();
      const row = state.rows.find(user => user.id === id);
      if (request.method() === "GET" && row) {
        return route.fulfill({ json: row, headers: { ETag: '"user-1"' } });
      }
      if (request.method() === "PATCH") {
        const body = JSON.parse(request.postData() ?? "{}");
        state.patches.push({ id, body, etag: request.headers()["if-match"] });
        if (control.failPatch) {
          return route.fulfill({
            status: 409, headers: { "Content-Type": "application/problem+json" },
            body: JSON.stringify(control.failPatch),
          });
        }
        Object.assign(row ?? {}, body);
        return route.fulfill({ contentType: "application/json", body: JSON.stringify(row) });
      }
      if (request.method() === "DELETE") {
        state.deletes.push(id);
        state.rows = state.rows.filter(user => user.id !== id);
        return route.fulfill({ status: 204 });
      }
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
  await page.goto("/admin/users/");
  await expect(page.getByRole("heading", { name: "Users", exact: true })).toBeVisible();
  return { state, control };
}

test("the routed screen renders the directory from stubbed API reads", async ({ page }) => {
  const { state } = await openRoutedUsers(page, { rows: [
    userFixture("01", { username: "tae", display_name: "Tae", is_admin: true }),
    userFixture("02", { username: "mai", display_name: "Mai" }),
  ] });
  await expect(rowOf(page, "Tae")).toBeVisible();
  await expect(rowOf(page, "Mai")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "1–2 of 2 · Page 1" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Edit account for / })).toHaveCount(2);
  expect(state.rows).toHaveLength(2);
  // The route ships in the static export next to the rest of the MVP 1 pages.
  const html = await readFile(new URL("../../out/admin/users/index.html", import.meta.url), "utf8");
  expect(html).toContain("route-shell users-main");
  expect(html).toContain('<h1 tabindex="-1">Users</h1>');
});

test("opening and cancelling each user dialog sends no mutation", async ({ page }) => {
  const { state } = await openRoutedUsers(page, { rows: [
    userFixture("01", { username: "tae", display_name: "Tae" }),
    userFixture("04", { username: "guest", display_name: "Guest", disabled: true }),
  ] });
  const button = name => page.getByRole("button", { name, exact: true });
  const cases = [
    [button("Create local user"), "alertdialog", "Create local user"],
    [button("Edit Tae"), "alertdialog", "Edit Tae"],
    [button("Edit account for Tae"), "dialog", "Edit Tae"],
    [button("Reset password for Tae"), "dialog", "Reset local password"],
    [button("Disable Tae"), "alertdialog", "Disable Tae?"],
    [button("Enable Guest"), "alertdialog", "Enable Guest?"],
    [button("Actions for Guest"), "alertdialog", "Delete Guest?", page.getByRole("menuitem", { name: "Delete user" })],
  ];
  for (const [opener, role, name, menuItem] of cases) {
    await opener.click();
    if (menuItem) await menuItem.click();
    const dialog = page.getByRole(role, { name, exact: true });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
    expect([state.posts, state.patches, state.resets, state.deletes]).toEqual([[], [], [], []]);
  }
});

test("routed edits and creates round-trip through the owner to the API and back", async ({ page }) => {
  const { state } = await openRoutedUsers(page, { rows: [userFixture("01", { username: "tae", display_name: "Tae" })] });
  await page.getByRole("button", { name: "Edit account for Tae" }).click();
  const drawer = page.getByRole("dialog", { name: "Edit Tae" });
  await drawer.getByLabel("Project limit").fill("3");
  await drawer.getByRole("button", { name: "Save" }).click();
  await expect.poll(() => state.patches.length).toBe(1);
  expect(state.patches[0].body).toEqual({ max_projects: 3 });
  expect(state.patches[0].etag).toBe('"user-1"');
  await expect(drawer).toBeHidden();
  await expect(rowOf(page, "Tae")).toContainText("0 of 3");

  await page.getByRole("button", { name: "Create local user" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByLabel("Username", { exact: true }).fill("pim");
  await dialog.getByLabel("Display name").fill("Pim");
  await dialog.getByLabel("Password").fill("synthetic-password-1");
  await dialog.getByRole("button", { name: "Create user" }).click();
  await expect.poll(() => state.posts.length).toBe(1);
  expect(state.posts[0].body.username).toBe("pim");
  expect(state.posts[0].headers["idempotency-key"]).toBeTruthy();
  await expect(rowOf(page, "Pim")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "1–2 of 2 · Page 1" })).toBeVisible();
});

test("a rejected routed mutation keeps the dialog open with mapped violations", async ({ page }) => {
  const { state, control } = await openRoutedUsers(page, { rows: [userFixture("01", { username: "tae", display_name: "Tae" })] });
  control.failPatch = { title: "Conflict", status: 409, violations: [{ code: "limit_rejected", field: "max_projects", message: "That project limit was rejected." }] };
  await page.getByRole("button", { name: "Edit account for Tae" }).click();
  const drawer = page.getByRole("dialog", { name: "Edit Tae" });
  await drawer.getByLabel("Project limit").fill("3");
  await drawer.getByRole("button", { name: "Save" }).click();
  await expect(drawer.getByLabel("Project limit")).toHaveAccessibleDescription(/That project limit was rejected\./);
  await expect(drawer.getByLabel("Project limit")).toHaveAttribute("aria-invalid", "true");
  await expect.poll(() => state.patches.length).toBe(1);
  await drawer.getByRole("button", { name: "Cancel" }).click();
  await expect(drawer).toBeHidden();
});

test("a routed non-admin session loses the collection and every mutation control", async ({ page }) => {
  await openRoutedUsers(page, { rows: [userFixture("01")], isAdmin: false });
  await expect(page.getByRole("alert").filter({ hasText: "Only administrators can manage users." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create local user" })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Users" })).toHaveCount(0);
});

test("a routed read failure shows the error state and Retry reads again", async ({ page }) => {
  const { control } = await openRoutedUsers(page, { rows: [], readStatus: 500 });
  await expect(page.getByRole("alert").filter({ hasText: "The user directory is unavailable." })).toBeVisible();
  control.readStatus = 200;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("heading", { name: "Users (0)" })).toBeVisible();
});

