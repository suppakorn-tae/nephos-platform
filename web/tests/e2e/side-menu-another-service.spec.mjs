// Exercises the local service switch, controlled pin and route activation in Flow 8.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { expectRenderedFonts } from "../fixtures/side-menu.mjs";

const fixture = "/test-t5/";
let assets;

test.beforeAll(async () => {
  const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/side-menu-another-service.tsx", import.meta.url))],
    outdir: "/virtual-t5", bundle: true, jsx: "automatic", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

test.use({ reducedMotion: "reduce" });

async function mount(page, query = "") {
  const requests = [];
  page.on("request", request => {
    if (!["GET", "HEAD"].includes(request.method()) || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push(`${request.method()} ${request.url()}`);
    }
  });
  await page.addInitScript(() => { globalThis.t5Events = []; });
  await page.route("**/test-t5/fixture.js", route => route.fulfill({ contentType: "text/javascript", body: assets.js }));
  await page.route("**/test-t5/fixture.css", route => route.fulfill({ contentType: "text/css", body: assets.css }));
  await page.route(url => url.pathname === fixture, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U11-T5 fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixture}fixture.css">
      <script defer src="${fixture}fixture.js"></script></head>
      <body><div id="fixture"></div></body></html>`,
  }));
  await page.goto(fixture + query);
  await expect(railOf(page)).toBeVisible();
  return requests;
}

const events = page => page.evaluate(() => globalThis.t5Events);
const railOf = page => page.getByRole("navigation", { name: "Service navigation" });
const servicesOf = page => page.getByRole("button", { name: "Services", exact: true });

async function chooseService(page, name) {
  await servicesOf(page).press("Enter");
  const picker = page.getByRole("group", { name: "Services menu" });
  const search = picker.getByRole("searchbox");
  await expect(search).toBeFocused();
  await search.fill(name);
  await page.keyboard.press("ArrowDown");
  await expect(picker.getByRole("link", { name: new RegExp(`^${name}`) })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(picker).toBeHidden();
  await expect(servicesOf(page)).toBeFocused();
}

async function capture(page, name) {
  if (!process.env.T5_SCREENSHOTS) return;
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(process.env.T5_SCREENSHOTS, name), animations: "disabled" });
}

for (const [theme, surface] of [["light", "rgb(255, 255, 255)"], ["dark", "rgb(28, 30, 33)"]]) {
  test(`T5 switches a pinned rail in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const requests = await mount(page);
    const rail = railOf(page);
    const pin = rail.getByRole("button", { name: "Keep menu open" });
    const main = page.getByRole("main");
    await rail.getByRole("button", { name: "Orb side menu" }).press("Enter");
    await page.keyboard.press("Tab");
    await expect(pin).toBeFocused();
    await page.keyboard.press("Enter");

    await chooseService(page, "VPC");
    await expect(rail.getByRole("button", { name: "VPC side menu" })).toHaveAttribute("aria-expanded", "true");
    await expect(pin).toHaveAttribute("aria-pressed", "true");
    await expect(rail).toHaveCSS("background-color", surface);
    expect(await rail.boundingBox()).toEqual({ x: 0, y: 48, width: 248, height: 852 });
    await expect(rail.getByRole("link")).toHaveText(["VPCs", "Security groups", "Pseudo public IPs", "Virtual IPs", "Administration"]);
    const groups = rail.getByRole("link", { name: "Security groups" });
    await expect(groups).toHaveAttribute("aria-current", "page");
    const footer = await rail.getByRole("link", { name: "Administration" }).boundingBox();
    expect(footer.y + footer.height).toBe(892);
    const heading = main.getByRole("heading", { name: "Security groups", level: 1 });
    await expect(heading).toBeVisible();
    expect((await heading.boundingBox()).x).toBe(272);
    await expectRenderedFonts(page, [[".nav-rail-control .nav-rail-text", "Inter Variable"]]);
    await capture(page, `T5-${theme}-1440.png`);

    await pin.focus();
    await page.keyboard.press("Tab");
    const vpcs = rail.getByRole("link", { name: "VPCs" });
    await expect(vpcs).toBeFocused();
    await expect(vpcs).toHaveCSS("outline-style", "solid");
    await page.keyboard.press("Enter");
    await expect(vpcs).toHaveAttribute("aria-current", "page");
    await expect(groups).not.toHaveAttribute("aria-current");
    await expect(main.getByRole("heading", { name: "VPCs" })).toBeVisible();
    await chooseService(page, "Orbs");
    await expect(rail.getByRole("link", { name: "VPCs" })).toHaveCount(0);
    await expect(rail.getByRole("link", { name: "Orbs" })).toHaveAttribute("aria-current", "page");
    expect(await events(page)).toEqual([{ pinned: true }, { service: "vpc" }, { route: "vpcs", href: "#vpcs" }, { service: "orbs" }]);

    await page.reload();
    await expect(rail.getByRole("button", { name: "Orb side menu" })).toHaveAttribute("aria-expanded", "false");
    expect(await events(page)).toEqual([]);
    expect(await page.evaluate(() => [globalThis.localStorage.length, globalThis.sessionStorage.length])).toEqual([0, 0]);
    expect(requests).toEqual([]);
  });
}

test.describe("T5 on a 320px touch viewport", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 800 }, colorScheme: "dark" });

  test("fits the viewport, dismisses to the rail trigger and respects changed permissions", async ({ page }) => {
    const requests = await mount(page, "?viewer");
    const rail = railOf(page);
    const main = page.getByRole("main");
    const original = await main.boundingBox();
    await servicesOf(page).press("Enter");
    const picker = page.getByRole("group", { name: "Services menu" });
    const peering = picker.getByRole("button", { name: /^Peering/ });
    await expect(peering).toBeDisabled();
    await peering.press("Enter");
    await expect(picker).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(servicesOf(page)).toBeFocused();
    expect(await events(page)).toEqual([]);

    await chooseService(page, "VPC");
    const trigger = rail.getByRole("button", { name: "VPC side menu" });
    await trigger.tap();
    const pin = rail.getByRole("button", { name: "Keep menu open" });
    await page.keyboard.press("Tab");
    await expect(pin).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(pin).toHaveAttribute("aria-pressed", "true");
    await expect(rail.getByRole("link", { name: "VPCs" })).toHaveAttribute("aria-current", "page");
    const groups = rail.getByRole("link", { name: "Security groups" });
    await expect(groups).toBeVisible();
    for (const name of ["Pseudo public IPs", "Peering", "API tokens", "Administration"]) {
      const denied = rail.getByRole("button", { name });
      await expect(denied).toBeDisabled();
      await expect(denied).toHaveAccessibleDescription("Unavailable");
      await expect(rail.getByRole("link", { name: name, exact: true })).toHaveCount(0);
      await denied.press("Enter");
    }
    await groups.press("Enter");
    await expect(groups).toHaveAttribute("aria-current", "page");
    await expect(main.getByText("field-station", { exact: true })).toBeVisible();
    await expect(main.getByRole("button", { name: "Create group" })).toHaveCount(0);
    expect((await rail.boundingBox()).width).toBe(248);
    expect((await main.boundingBox()).x).toBe(original.x);
    expect(await page.locator("html").evaluate(root => root.scrollWidth)).toBe(320);
    await capture(page, "T5-dark-320.png");

    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(await events(page)).toEqual([{ service: "vpc" }, { pinned: true }, { route: "groups", href: "#groups" }, { pinned: false }]);
    expect(requests).toEqual([]);
  });
});
