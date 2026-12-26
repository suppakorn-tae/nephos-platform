// Exercises the G12 help menu in a real browser with the exported dashboard styles.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

// Fixed timestamps keep the session fixtures deterministic outside the browser clock.
const adminSession = {
  account: {
    id: "0193e0a4-16f5-718c-88fd-bd59d1c86701",
    kind: "local",
    username: "tae",
    display_name: "Tae",
  },
  is_admin: true,
  expires_at: "2026-12-26T09:00:00Z",
  auth: "session",
};
const memberSession = {
  account: {
    id: "0193e0a4-16f5-718c-88fd-bd59d1c86702",
    kind: "sso",
    username: "mai",
    display_name: "Mai Chen",
  },
  is_admin: false,
  expires_at: "2026-12-27T09:00:00Z",
  auth: "session",
};

const entryNames = [
  "Documentation", "API reference", "Keyboard shortcuts", "What's new in 1.0",
  "Report a problem",
];

let assetsPromise;
function assets() {
  assetsPromise ??= (async () => {
    const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
    const links = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
    expect(links, "the dashboard export links its compiled styles").toBeTruthy();
    const bundle = await build({
      entryPoints: [fileURLToPath(new URL("../fixtures/help-menu.tsx", import.meta.url))],
      bundle: true,
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      write: false,
      outdir: "/virtual-help-menu-fixture",
    });
    const script = bundle.outputFiles.filter(file => file.path.endsWith(".js")).map(file => file.text).join("");
    const css = bundle.outputFiles.filter(file => file.path.endsWith(".css")).map(file => file.text).join("\n");
    return { styles: links.join(""), script, css };
  })();
  return assetsPromise;
}

async function openMenu(page, fixture) {
  const { styles, script, css } = await assets();
  await page.addInitScript(data => { globalThis.helpMenuFixture = data; }, fixture);
  await page.route("**/test-help-menu.js", route => route.fulfill({
    contentType: "text/javascript", body: script,
  }));
  await page.route("**/test-help-menu/", route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Help menu fixture</title>${styles}<style>${css}</style>
      <script defer src="/test-help-menu.js"></script></head><body><div id="fixture"></div></body></html>`,
  }));
  await page.goto("/test-help-menu/");
  const trigger = page.getByRole("button", { name: `Help, ${fixture.session.account.display_name}` });
  await expect(trigger).toBeVisible();
  return trigger;
}

const menuOf = page => page.getByRole("group", { name: "Help menu" });
const eventsOf = page => page.evaluate(() => globalThis.helpMenuEvents);

test("the trigger opens the help menu with every entry and reports its expanded state", async ({ page }) => {
  const trigger = await openMenu(page, { session: adminSession });
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(await eventsOf(page)).toEqual([]);

  await trigger.click();
  const menu = menuOf(page);
  await expect(menu).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(menu.getByRole("heading", { name: "Help" })).toBeVisible();
  for (const name of entryNames) {
    await expect(menu.getByRole("button", { name })).toBeVisible();
  }
  expect(await eventsOf(page)).toEqual([]);
});

test("a second session follows its inputs and keeps the same help entries", async ({ page }) => {
  const trigger = await openMenu(page, { session: memberSession });
  await expect(trigger).toHaveAttribute("aria-label", "Help, Mai Chen");
  await trigger.click();
  const menu = menuOf(page);
  for (const name of entryNames) {
    await expect(menu.getByRole("button", { name })).toBeVisible();
  }
});

test("keyboard opens the menu, focuses the first entry, walks arrows and Tab and Escape restores the trigger", async ({ page }) => {
  const trigger = await openMenu(page, { session: adminSession });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const menu = menuOf(page);
  await expect(menu).toBeVisible();

  const focused = () => page.evaluate(() => {
    const el = globalThis.document.activeElement;
    return el?.getAttribute("aria-label") ?? el?.innerText ?? "";
  });
  await expect.poll(focused).toBe("Documentation");
  await page.keyboard.press("ArrowDown");
  await expect.poll(async () => (await focused()).split("\n")[0]).toBe("API reference");
  await page.keyboard.press("ArrowUp");
  await expect.poll(async () => (await focused()).split("\n")[0]).toBe("Documentation");
  await page.keyboard.press("End");
  await expect.poll(async () => (await focused()).split("\n")[0]).toBe("Report a problem");
  await page.keyboard.press("Home");
  await expect.poll(async () => (await focused()).split("\n")[0]).toBe("Documentation");
  for (const name of entryNames) {
    await expect.poll(async () => (await focused()).split("\n")[0]).toBe(name);
    await page.keyboard.press("Tab");
  }

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toBeFocused();
});

test("ArrowDown on the trigger opens the menu on the first entry", async ({ page }) => {
  const trigger = await openMenu(page, { session: adminSession });
  await trigger.focus();
  await page.keyboard.press("ArrowDown");
  const menu = menuOf(page);
  await expect(menu).toBeVisible();
  const focused = () => page.evaluate(() => globalThis.document.activeElement?.innerText ?? "");
  await expect.poll(focused).toBe("Documentation");
});

test("click-away dismissal closes the menu and restores focus without emitting events", async ({ page }) => {
  const trigger = await openMenu(page, { session: adminSession });
  await trigger.click();
  await expect(menuOf(page)).toBeVisible();
  await page.mouse.click(160, 400);
  await expect(menuOf(page)).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(await eventsOf(page)).toEqual([]);
});

test("activating an entry emits its id and hands focus back to the trigger", async ({ page }) => {
  const trigger = await openMenu(page, { session: adminSession });
  await trigger.click();
  await menuOf(page).getByRole("button", { name: "Keyboard shortcuts" }).click();
  await expect(menuOf(page)).toBeHidden();
  expect(await eventsOf(page)).toEqual([{ event: "openEntry", entry: "keyboard-shortcuts" }]);
  await expect(trigger).toBeFocused();
});

test("the unavailable entry stays inert but described and never emits", async ({ page }) => {
  const trigger = await openMenu(page, { session: adminSession });
  await trigger.click();
  const menu = menuOf(page);
  const whatsNew = menu.getByRole("button", { name: "What's new in 1.0" });
  await expect(whatsNew).toHaveAttribute("aria-disabled", "true");
  await expect(whatsNew).toHaveAttribute("aria-describedby", "help-entry-whats-new-note");
  await expect(page.locator("#help-entry-whats-new-note")).toContainText("unavailable");
  await whatsNew.click({ force: true });
  expect(await eventsOf(page)).toEqual([]);
  await expect(menu).toBeVisible();
  // Available entries still work while the unavailable one stays inert.
  await menu.getByRole("button", { name: "Documentation" }).click();
  expect(await eventsOf(page)).toEqual([{ event: "openEntry", entry: "documentation" }]);
});

test("reloading never runs a mutation and the menu starts closed", async ({ page }) => {
  const apiRequests = [];
  page.on("request", request => { if (request.url().includes("/api/")) apiRequests.push(request.url()); });
  const trigger = await openMenu(page, { session: adminSession });
  await trigger.click();
  await expect(menuOf(page)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Help, Tae" })).toBeVisible();
  await expect(menuOf(page)).toBeHidden();
  expect(await eventsOf(page)).toEqual([]);
  expect(apiRequests).toEqual([]);
});

for (const scheme of ["light", "dark"]) {
  test(`the menu renders in the ${scheme} theme without overflow`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openMenu(page, { session: adminSession });
    await page.getByRole("button", { name: "Help, Tae" }).click();
    const menu = menuOf(page);
    await expect(menu).toBeVisible();
    const background = await menu.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
    expect(background).toBe(scheme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
  });
}

test("the menu fits a 320px viewport and keeps every entry reachable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const trigger = await openMenu(page, { session: memberSession });
  await trigger.click();
  const menu = menuOf(page);
  const bounds = await menu.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
  for (const name of entryNames) {
    await expect(menu.getByRole("button", { name })).toBeVisible();
  }
});
