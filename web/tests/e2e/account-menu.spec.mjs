// Exercises the G13 account menu in a real browser with the exported dashboard styles.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const adminAccount = {
  id: "0193e0a4-16f5-718c-88fd-bd59d1c86701",
  kind: "local",
  username: "tae",
  display_name: "Tae",
  is_admin: true,
  created_at: "2026-01-02T03:04:05Z",
};
const memberAccount = {
  id: "0193e0a4-16f5-718c-88fd-bd59d1c86702",
  kind: "sso",
  username: "mai",
  display_name: "Mai Chen",
  is_admin: false,
  created_at: "2026-02-02T03:04:05Z",
};

let assetsPromise;
function assets() {
  assetsPromise ??= (async () => {
    const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
    const links = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
    expect(links, "the dashboard export links its compiled styles").toBeTruthy();
    const bundle = await build({
      entryPoints: [fileURLToPath(new URL("../fixtures/account-menu.tsx", import.meta.url))],
      bundle: true,
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      write: false,
      outdir: "/virtual-account-menu-fixture",
    });
    const script = bundle.outputFiles.filter(file => file.path.endsWith(".js")).map(file => file.text).join("");
    const css = bundle.outputFiles.filter(file => file.path.endsWith(".css")).map(file => file.text).join("\n");
    return { styles: links.join(""), script, css };
  })();
  return assetsPromise;
}

async function openMenu(page, fixture) {
  const { styles, script, css } = await assets();
  await page.addInitScript(data => { globalThis.accountMenuFixture = data; }, fixture);
  await page.route("**/test-account-menu.js", route => route.fulfill({
    contentType: "text/javascript", body: script,
  }));
  await page.route("**/test-account-menu/", route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Account menu fixture</title>${styles}<style>${css}</style>
      <script defer src="/test-account-menu.js"></script></head><body><div id="fixture"></div></body></html>`,
  }));
  await page.goto("/test-account-menu/");
  const trigger = page.getByRole("button", { name: `Account, ${fixture.account.display_name}` });
  await expect(trigger).toBeVisible();
  return trigger;
}

const menuOf = page => page.getByRole("group", { name: "Account menu" });
const eventsOf = page => page.evaluate(() => globalThis.accountMenuEvents);

test("the trigger opens the account menu with the signed-in account and permitted commands", async ({ page }) => {
  const trigger = await openMenu(page, { account: adminAccount, theme: "light" });
  expect(await eventsOf(page)).toEqual([]);

  await trigger.click();
  const menu = menuOf(page);
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("heading", { name: "Tae" })).toBeVisible();
  await expect(menu.getByText("tae · local account · admin")).toBeVisible();
  await expect(menu.getByRole("button", { name: "Profile" })).toBeVisible();
  await expect(menu.getByRole("button", { name: "SSH keys" })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Administration" })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Sign out" })).toBeVisible();
  expect(await eventsOf(page)).toEqual([]);
});

test("a non-admin account follows its inputs and loses the Administration command", async ({ page }) => {
  await openMenu(page, { account: memberAccount, theme: "auto" });
  await page.getByRole("button", { name: "Account, Mai Chen" }).click();
  const menu = menuOf(page);
  await expect(menu.getByRole("heading", { name: "Mai Chen" })).toBeVisible();
  await expect(menu.getByText("mai · SSO account")).toBeVisible();
  await expect(menu.getByRole("button", { name: "Administration" })).toHaveCount(0);
  await expect(menu.getByRole("group", { name: "Theme" })
    .getByRole("button", { name: "Auto", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("keyboard opens the menu, walks its items in order and Escape restores the trigger", async ({ page }) => {
  const trigger = await openMenu(page, { account: adminAccount, theme: "light" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const menu = menuOf(page);
  await expect(menu).toBeVisible();

  const focused = () => page.evaluate(() => {
    const el = globalThis.document.activeElement;
    return el?.getAttribute("aria-label") ?? el?.innerText ?? "";
  });
  await expect.poll(focused).toBe("Profile");
  for (const name of ["Profile", "SSH keys", "Administration", "Light", "Dark", "Auto", "Sign out"]) {
    await expect.poll(async () => (await focused()).split("\n")[0]).toBe(name);
    await page.keyboard.press("Tab");
  }

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("click-away dismissal closes the menu and restores focus without emitting events", async ({ page }) => {
  const trigger = await openMenu(page, { account: adminAccount, theme: "light" });
  await trigger.click();
  await expect(menuOf(page)).toBeVisible();
  await page.mouse.click(160, 400);
  await expect(menuOf(page)).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(await eventsOf(page)).toEqual([]);
});

test("navigating an item emits its destination and hands focus back to the trigger", async ({ page }) => {
  const trigger = await openMenu(page, { account: adminAccount, theme: "light" });
  await trigger.click();
  await menuOf(page).getByRole("button", { name: "SSH keys" }).click();
  await expect(menuOf(page)).toBeHidden();
  expect(await eventsOf(page)).toEqual([{ event: "navigate", destination: "ssh-keys" }]);
  await expect(trigger).toBeFocused();
});

test("the theme segment reports choices and keeps the menu open", async ({ page }) => {
  await openMenu(page, { account: adminAccount, theme: "light" });
  await page.getByRole("button", { name: "Account, Tae" }).click();
  const menu = menuOf(page);
  await menu.getByRole("button", { name: "Dark", exact: true }).click();
  expect(await eventsOf(page)).toEqual([{ event: "theme", theme: "dark" }]);
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("button", { name: "Dark", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(menu.getByRole("button", { name: "Light", exact: true })).toHaveAttribute("aria-pressed", "false");
});

test("sign out emits once, shows its pending state and recovers from failure", async ({ page }) => {
  await openMenu(page, { account: adminAccount, theme: "light" });
  await page.getByRole("button", { name: "Account, Tae" }).click();
  const menu = menuOf(page);
  const signOut = menu.getByRole("button", { name: "Sign out" });
  await signOut.click();
  expect(await eventsOf(page)).toEqual([{ event: "signOut" }]);
  const pending = menu.getByRole("button", { name: "Signing out…" });
  await expect(pending).toBeVisible();
  await expect(pending).toHaveAttribute("aria-busy", "true");
  await expect(pending).toHaveAttribute("aria-disabled", "true");
  // aria-disabled keeps the shared Button guard against a second attempt.
  await pending.click({ force: true });
  expect(await eventsOf(page)).toHaveLength(1);

  await page.evaluate(() => globalThis.accountMenuControl.setSignOut({
    pending: false, error: "Couldn’t sign out. Try again.",
  }));
  await expect(menu.getByRole("alert")).toContainText("Couldn’t sign out. Try again.");
  await menu.getByRole("button", { name: "Sign out" }).click();
  expect(await eventsOf(page)).toHaveLength(2);
});

test("reloading never runs a mutation and the menu starts closed", async ({ page }) => {
  const apiRequests = [];
  page.on("request", request => { if (request.url().includes("/api/")) apiRequests.push(request.url()); });
  const trigger = await openMenu(page, { account: adminAccount, theme: "light" });
  await trigger.click();
  await expect(menuOf(page)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Account, Tae" })).toBeVisible();
  await expect(menuOf(page)).toBeHidden();
  expect(await eventsOf(page)).toEqual([]);
  expect(apiRequests).toEqual([]);
});

for (const scheme of ["light", "dark"]) {
  test(`the menu renders in the ${scheme} theme without overflow`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openMenu(page, { account: adminAccount, theme: scheme });
    await page.getByRole("button", { name: "Account, Tae" }).click();
    const menu = menuOf(page);
    await expect(menu).toBeVisible();
    const background = await menu.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
    expect(background).toBe(scheme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
  });
}

test("the menu fits a 320px viewport and keeps every command reachable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const trigger = await openMenu(page, { account: memberAccount, theme: "auto" });
  await trigger.click();
  const menu = menuOf(page);
  const bounds = await menu.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
  await expect(menu.getByRole("button", { name: "Sign out" })).toBeVisible();
});