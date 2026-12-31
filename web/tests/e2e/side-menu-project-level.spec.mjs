// Mounts the T6 overlay through G9, using the exported dashboard's shared styles.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { expectRenderedFonts } from "../fixtures/side-menu.mjs";

const fixture = "/test-t6/";
let assets;

test.beforeAll(async () => {
  const exported = await readFile(new URL("../../out/project/overview/index.html", import.meta.url), "utf8");
  const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/side-menu-project-level.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-t6",
    plugins: [{
      name: "fixture-project-scope",
      setup(builder) {
        builder.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "navigation", namespace: "t6" }));
        builder.onLoad({ filter: /.*/, namespace: "t6" }, () => ({
          contents: "export const useSearchParams = () => new URLSearchParams();",
        }));
      },
    }],
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

test.use({ reducedMotion: "reduce" });

async function mount(page) {
  const requests = [];
  page.on("request", request => {
    if (!["GET", "HEAD"].includes(request.method()) || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push(`${request.method()} ${request.url()}`);
    }
  });
  await page.route("**/test-t6/fixture.js", route => route.fulfill({ contentType: "text/javascript", body: assets.js }));
  await page.route("**/test-t6/fixture.css", route => route.fulfill({ contentType: "text/css", body: assets.css }));
  await page.route(url => url.pathname === fixture, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U11-T6 fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixture}fixture.css">
      <script defer src="${fixture}fixture.js"></script></head>
      <body><div id="fixture"></div></body></html>`,
  }));
  await page.goto(fixture);
  await expect(page.getByRole("navigation", { name: "Service navigation" })).toBeVisible();
  return requests;
}

const railOf = page => page.getByRole("navigation", { name: "Project navigation" });
const switcherOf = page => page.getByRole("button", { name: /^Switch project/ });
const eventsOf = page => page.evaluate(() => globalThis.t6Events);

async function chooseProject(page, name, keyboard = true) {
  const switcher = switcherOf(page);
  await switcher.press("Enter");
  const search = page.getByRole("textbox", { name: "Find a project" });
  await search.fill(name);
  const choice = page.locator("#project-picker").getByRole("button", { name: new RegExp(`^${name}\\b`) });
  if (keyboard) {
    await search.press("Tab");
    await expect(choice).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(switcher).toBeFocused();
  } else {
    await choice.tap();
  }
  await expect(search).toBeHidden();
}

async function capture(page, name) {
  if (!process.env.T6_SCREENSHOTS) return;
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(process.env.T6_SCREENSHOTS, name), animations: "disabled" });
}

for (const [theme, surface] of [["light", "rgb(255, 255, 255)"], ["dark", "rgb(28, 30, 33)"]]) {
  test(`T6 opens over the project dashboard in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const requests = await mount(page);
    const main = page.getByRole("main");
    const baseX = (await main.boundingBox()).x;
    await chooseProject(page, "ml");
    const rail = railOf(page);
    const trigger = rail.getByRole("button", { name: "ml · Model training side menu" });
    const pin = rail.getByRole("button", { name: "Keep menu open" });
    const dashboard = rail.getByRole("link", { name: "Dashboard" });
    const members = rail.getByRole("link", { name: "Members" });
    const footer = rail.getByRole("list", { name: "Administration" }).getByRole("link", { name: "Administration" });
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(pin).toHaveAttribute("aria-pressed", "false");
    await expect(dashboard).toHaveAttribute("aria-current", "page");
    await expect(rail.getByRole("list", { name: "Project pages" }).getByRole("link"))
      .toHaveText(["Dashboard", "Event history", "Members", "Quotas", "Settings"]);
    expect(await rail.boundingBox()).toEqual({ x: 0, y: 48, width: 248, height: 852 });
    await expect(rail).toHaveCSS("background-color", surface);
    const footerBox = await footer.boundingBox();
    expect(footerBox.y + footerBox.height).toBe(892);
    expect((await main.boundingBox()).x).toBe(baseX);
    await expect(main.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await expectRenderedFonts(page, [[".nav-rail-trigger .nav-rail-text", "Inter Variable"]]);
    await members.hover();
    await capture(page, `T6-${theme}-1440.png`);

    await trigger.focus();
    await page.keyboard.press("Tab");
    await expect(pin).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dashboard).toBeFocused();
    await expect(dashboard).toHaveCSS("outline-style", "solid");
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(rail).toHaveCSS("width", "56px");

    await page.keyboard.press("Enter");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Tab");
    await expect(pin).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(pin).toHaveAttribute("aria-pressed", "true");
    expect((await main.boundingBox()).x).toBe(248);
    await members.press("Enter");
    await expect(members).toHaveAttribute("aria-current", "page");
    await expect(dashboard).not.toHaveAttribute("aria-current");
    await expect(main.getByRole("heading", { name: "Members" })).toBeVisible();
    expect(await eventsOf(page)).toEqual([
      { project: "project-training" }, { open: false }, { open: true }, { pinned: true },
      { route: "members", href: "#project-training/members" },
    ]);
    await page.reload();
    await expect(page.getByRole("navigation", { name: "Service navigation" })).toBeVisible();
    await expect(rail).toHaveCount(0);
    expect(await eventsOf(page)).toEqual([]);
    expect(await page.evaluate(() => [globalThis.localStorage.length, globalThis.sessionStorage.length])).toEqual([0, 0]);
    expect(requests).toEqual([]);
  });
}

test("the pinned project menu overlays the page below the desktop breakpoint", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await mount(page);
  await chooseProject(page, "ml");
  await railOf(page).getByRole("button", { name: "Keep menu open" }).press("Enter");

  for (const [width, pageX] of [[1024, 248], [768, 56], [390, 56]]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(railOf(page)).toHaveCSS("width", "248px");
    expect((await page.getByRole("main").boundingBox()).x).toBe(pageX);
    expect(await page.locator("html").evaluate(root => root.scrollWidth)).toBe(width);
  }
});

test.describe("T6 at 320px", () => {
  test.use({ viewport: { width: 320, height: 800 }, hasTouch: true, colorScheme: "dark" });

  test("changes scope and permissions, fits and restores focus on exit", async ({ page }) => {
    const requests = await mount(page);
    await chooseProject(page, "ml", false);
    const rail = railOf(page);
    await expect(rail.getByRole("link", { name: "Settings" })).toBeVisible();
    await chooseProject(page, "field-station", false);

    const trigger = rail.getByRole("button", { name: "field-station · Weather observations side menu" });
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(rail.getByText("ml · Model training")).toHaveCount(0);
    await expect(rail.getByRole("link", { name: "Quotas" })).toHaveAttribute("href", "#project-field/quotas");
    await expect(rail.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");

    for (const name of ["Settings", "Peering", "API tokens", "Administration"]) {
      const button = rail.getByRole("button", { name, exact: true });
      await expect(button).toBeDisabled();
      await expect(button).toHaveAccessibleDescription("Unavailable");
      await expect(rail.getByRole("link", { name, exact: true })).toHaveCount(0);
      await button.press("Enter");
    }

    expect(await rail.boundingBox()).toEqual({ x: 0, y: 48, width: 248, height: 752 });
    expect(await page.locator("html").evaluate(root => root.scrollWidth)).toBe(320);
    await capture(page, "T6-dark-320.png");

    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(rail.getByRole("link", { name: "Dashboard" })).toBeHidden();
    await trigger.tap();
    const quotas = rail.getByRole("link", { name: "Quotas" });
    await expect(quotas).toBeVisible();
    await quotas.tap();
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("heading", { name: "Quotas", level: 1 })).toBeVisible();
    expect(await eventsOf(page)).toEqual([
      { project: "project-training" }, { project: "project-field" }, { open: false }, { open: true },
      { route: "quotas", href: "#project-field/quotas" }, { open: false },
    ]);
    expect(requests).toEqual([]);
  });
});
