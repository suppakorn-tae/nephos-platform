// Covers U24-C49 from its entry action in the test-only project image owner.
import { mkdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import tailwind from "@tailwindcss/postcss";
import { build } from "esbuild";

const require = createRequire(import.meta.resolve("@tailwindcss/postcss"));
const postcss = require("postcss");
const web = fileURLToPath(new URL("../../", import.meta.url));
const origin = "http://c49-e2e.test";
// C49 shows the catalog while the owner's listImages result has no enabled images.
const reference = { projectName: "ml", images: { total_size: 0, items: [] }, canBackToOrbs: true };
const alternate = { projectName: "edge-observability", images: { total_size: 0, items: [] }, canBackToOrbs: false };
const guidance = "Ask an administrator to enable a version in Administration";
let assets;

test.beforeAll(async () => {
  const { outputFiles } = await build({
    entryPoints: [join(web, "tests/fixtures/no-enabled-images.tsx")],
    bundle: true, jsx: "automatic", external: ["/fonts/*"], outdir: "/virtual-c49-e2e", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
    plugins: [{
      name: "dashboard-styles",
      setup(bundle) {
        bundle.onLoad({ filter: /dashboard\.css$/ }, async ({ path }) => {
          const css = await readFile(path, "utf8");
          const compiled = await postcss([tailwind({ optimize: false })]).process(css, { from: path });
          return { contents: compiled.css, loader: "css" };
        });
      },
    }],
  });
  assets = {
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

async function mount(page, data) {
  const requests = [];
  await page.route(origin + "/**", async route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname.startsWith("/fonts/") || pathname === "/nephos.svg") {
      return route.fulfill({ path: join(web, "public", pathname) });
    }
    if (pathname === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.js });
    if (pathname === "/fixture.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    const payload = JSON.stringify(data).replaceAll("<", "\\u003c");
    const html = "<!doctype html><html lang=\"en\"><head>" +
      "<meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
      "<title>U24-C49 images fixture</title><link rel=\"stylesheet\" href=\"/fixture.css\"></head>" +
      "<body><div id=\"fixture\"></div>" +
      "<script>globalThis.c49Fixture = " + payload + "</script><script src=\"/fixture.js\"></script></body></html>";
    return route.fulfill({ contentType: "text/html", body: html });
  });
  await page.goto(origin + "/project/images/");
  return requests;
}

const entry = page => page.getByRole("button", { name: "Open Images", exact: true });
const heading = page => page.getByRole("heading", { name: "Images", level: 1, exact: true });
const table = page => page.getByRole("table", { name: "Images (0)" });
const breadcrumb = page => page.getByRole("navigation", { name: "Breadcrumb" });
const filter = page => page.getByRole("searchbox", { name: "Filter images" });
const chooser = page => page.getByRole("button", { name: "Choose columns" });
const sort = page => page.getByRole("button", { name: "Sort by image" });

async function open(page) {
  const control = page.viewportSize().width >= 768 ? page.getByRole("link", { name: "Images", exact: true }) : entry(page);
  await control.press("Enter");
  await expect(heading(page)).toBeFocused();
}

async function assertNoOverflow(page) {
  const scroll = await page.evaluate(() => globalThis.document.documentElement.scrollWidth);
  const inner = await page.evaluate(() => globalThis.innerWidth);
  expect(scroll).toBeLessThanOrEqual(inner);
}

test("U24-C49 opens from the entry with keyboard focus and shows the recovery state", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const requests = await mount(page, reference);
  await expect(entry(page)).toBeVisible();
  await open(page);
  await expect(page.getByText("Images you can start an Orb from. An admin manages the catalog.")).toBeVisible();
  await expect(table(page).getByRole("columnheader")).toHaveCount(5);
  await expect(page.getByText("No enabled images")).toBeVisible();
  await expect(page.getByRole("status")).toContainText(guidance);
  await expect(page.getByRole("combobox", { name: "Rows per page" })).toHaveCount(0);
  const refresh = page.getByRole("button", { name: "Refresh images" });
  await expect(refresh).toBeVisible();
  await expect(filter(page)).toBeVisible();
  await expect(chooser(page)).toBeVisible();
  await expect(sort(page)).toBeVisible();
  await refresh.focus();
  await page.keyboard.press("Tab");
  await expect(filter(page)).toBeFocused();
  await expect(filter(page)).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Tab");
  await expect(chooser(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(chooser(page)).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("checkbox", { name: "Versions" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const cached = page.getByRole("checkbox", { name: "Cached on" });
  await expect(cached).toBeFocused();
  await expect(cached).toBeChecked();
  await page.keyboard.press("Space");
  await expect(cached).not.toBeChecked();
  await expect(table(page).getByRole("columnheader", { name: "Cached on" })).toHaveCount(0);
  await page.keyboard.press("Space");
  await expect(table(page).getByRole("columnheader", { name: "Cached on" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chooser(page)).toBeFocused();
  await expect(chooser(page)).toHaveAttribute("aria-expanded", "false");
  await expect(cached).toBeHidden();
  expect(requests).toEqual([]);
});

for (const [width, scheme] of [[1440, "light"], [1440, "dark"], [320, "light"], [390, "dark"], [768, "light"], [1024, "light"]]) {
  test("U24-C49 fits the " + width + "px viewport in " + scheme + " mode", async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await mount(page, reference);
    await open(page);
    const panel = table(page).locator("xpath=ancestor::section");
    await expect(panel).toHaveCSS("background-color", scheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await assertNoOverflow(page);
    if (width < 768) {
      expect((await filter(page).boundingBox()).height).toBeGreaterThanOrEqual(44);
      await expect(page.getByText(guidance)).toBeVisible();
    }
    if (width === 1440) {
      const bounds = await panel.boundingBox();
      // The C49 reference panel starts at x=80 and leaves roughly 244 px below the headers.
      expect(bounds.x).toBe(80);
      expect(bounds.height).toBeGreaterThanOrEqual(370);
      expect(bounds.height).toBeLessThanOrEqual(390);
      await page.evaluate(() => globalThis.document.fonts.ready);
      const session = await page.context().newCDPSession(page);
      try {
        await session.send("DOM.enable");
        await session.send("CSS.enable");
        const { root } = await session.send("DOM.getDocument");
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".c49 h1" });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBe(true);
      } finally {
        await session.detach();
      }
    }
    if (env.U24_C49_EVIDENCE_DIR) {
      await mkdir(env.U24_C49_EVIDENCE_DIR, { recursive: true });
      await page.evaluate(() => globalThis.document.fonts.ready);
      await page.screenshot({ path: join(env.U24_C49_EVIDENCE_DIR, "U24-C49-e2e-" + width + "-" + scheme + ".png"), fullPage: true });
    }
  });
}

test("U24-C49 follows alternate owner data and permissions", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const requests = await mount(page, alternate);
  await open(page);
  await expect(breadcrumb(page)).toContainText("edge-observability");
  await expect(table(page).getByRole("columnheader", { name: "Orbs in edge-observability" })).toBeVisible();
  await expect(breadcrumb(page).getByText("Orb", { exact: true })).toBeVisible();
  await expect(breadcrumb(page).getByRole("button", { name: "Orb", exact: true })).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("U24-C49 emits read and exit callbacks and reloads without a write", async ({ page }) => {
  const requests = await mount(page, reference);
  await open(page);
  await filter(page).fill("ubuntu");
  await expect(filter(page)).toHaveValue("ubuntu");
  await sort(page).press("Enter");
  await expect(table(page).getByRole("columnheader").first()).toHaveAttribute("aria-sort", "ascending");
  await expect(sort(page)).toContainText("↑");
  await page.getByRole("button", { name: "Refresh images" }).press("Enter");

  await breadcrumb(page).getByRole("button", { name: "Orb", exact: true }).press("Enter");
  await expect(entry(page)).toBeFocused();
  expect(await page.evaluate(() => globalThis.c49Actions)).toEqual([["sort", "ascending"], ["refresh", "images"], ["exit", "orbs"]]);
  await page.reload();
  await open(page);
  await expect(page.getByText("No enabled images")).toBeVisible();
  await expect(filter(page)).toHaveValue("");
  expect(await page.evaluate(() => globalThis.c49Actions)).toEqual([]);
  expect(requests).toEqual([]);
});
