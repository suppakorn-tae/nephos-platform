// Checks U15-C32 in the shared console shell with an isolated image catalog owner.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import tailwind from "@tailwindcss/postcss";
import { build } from "esbuild";

const require = createRequire(import.meta.resolve("@tailwindcss/postcss"));
const postcss = require("postcss");
const origin = "https://c32.test";
const row = (id, family, version, default_user, orbCount, nodes = []) => ({
  id, name: `${family} ${version}`, family, version, default_user, orbCount,
  cached_on: nodes.map(name => ({ id: name, name })),
});
const reference = {
  projectId: "project-ml", projectName: "ml", pageSize: 25, mode: "ready",
  imageDetail: { id: "ubuntu-24", name: "Ubuntu 24.04 LTS (verified release)" },
  rows: [
    row("ubuntu-24", "Ubuntu", "24.04 LTS", "ubuntu", 3, ["forge-1", "forge-2", "hestia", "atlas"]),
    row("debian-13", "Debian", "13", "debian", 1, ["forge-1", "forge-2"]),
    row("rocky-10", "Rocky Linux", "10", "rocky", 1, ["hestia"]),
    row("fedora-43", "Fedora", "43", "fedora", 0),
    row("alpine-322", "Alpine", "3.22", "alpine", 1, ["forge-2", "hestia"]),
  ],
};
const alternate = {
  projectId: "project-rescue", projectName: "Rescue engineering", pageSize: 2, mode: "limited",
  rows: [
    row("zeta-stable", "Zeta recovery", "2027.03", "recovery_agent", 17, ["long-recovery-node-name-without-spaces"]),
    row("beta-2", "Beta", "2", null, 0),
    { id: "alpha", name: "Alpha custom rescue image" },
  ],
};

let bundle;
test.beforeAll(async () => {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/project-images.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", external: ["/fonts/*"], write: false, outdir: "/virtual-c32-fixture",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
    plugins: [{
      name: "dashboard-styles",
      setup(glob) {
        glob.onLoad({ filter: /dashboard\.css$/ }, async ({ path }) => ({
          contents: (await postcss([tailwind({ optimize: false })]).process(await readFile(path, "utf8"), { from: path })).css,
          loader: "css",
        }));
      },
    }],
  });
  bundle = {
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light", reducedMotion: "reduce" });

async function openImages(page, fixture) {
  const requests = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route(`${origin}/**`, async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname.startsWith("/api/") || route.request().method() !== "GET") {
      requests.push([route.request().method(), pathname]);
      return route.abort();
    }
    if (pathname === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: bundle.js });
    if (pathname === "/fixture.css") return route.fulfill({ contentType: "text/css", body: bundle.css });
    if (pathname === "/nephos.svg" || pathname.startsWith("/fonts/")) return route.fulfill({
      body: await readFile(new URL(`../../public${pathname}`, import.meta.url)),
      contentType: pathname === "/nephos.svg" ? "image/svg+xml" : "font/woff2",
    });
    const data = JSON.stringify(fixture).replaceAll("<", "\\u003c");
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en">
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>C32 Images</title><link rel="stylesheet" href="/fixture.css">
      <style>@media (max-width: 47.999rem) { #fixture .app-shell-search { display: none; } }</style>
      <div id="fixture"></div><script>globalThis.c32Fixture = ${data}</script><script src="/fixture.js"></script>` });
  });
  await page.goto(origin);
  const entry = page.getByRole("link", { name: "Images", exact: true });
  await entry.press("Enter", { timeout: 5000 }).catch(error => {
    throw new Error(`Could not open C32: ${errors.join(", ")}`, { cause: error });
  });
  return { entry, requests, errors };
}

async function capture(page, testInfo, name) {
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: testInfo.outputPath(`U15-C32-${name}.png`), fullPage: true });
}

test("U15-C32 matches the catalog grid and exposes the scoped next action with keyboard focus", async ({ page }, testInfo) => {
  const { entry, requests, errors } = await openImages(page, reference);
  const main = page.getByRole("main");
  const heading = main.getByRole("heading", { name: "Images", exact: true });
  const panel = main.getByRole("region", { name: "Images (5)" });
  const table = panel.getByRole("table");
  const filter = panel.getByRole("searchbox", { name: "Filter images" });
  const refresh = panel.getByRole("button", { name: "Refresh images" });
  const columns = panel.getByRole("button", { name: "Choose columns" });
  const ubuntu = table.getByRole("button", { name: "Ubuntu", exact: true });
  await expect(entry).toHaveAttribute("aria-current", "page");
  await expect(heading).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(refresh).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(filter).toBeFocused();
  await expect(columns).toBeVisible();
  await expect(table.getByRole("columnheader")).toHaveText(["Image ↓", "Versions", "Default user", "Cached on", "Orbs in ml"]);
  await expect(table.getByRole("row", { name: /^Ubuntu/ })).toContainText("24.04 LTS");
  await expect(table.getByRole("row", { name: /^Ubuntu/ })).toContainText("forge-1, forge-2, hestia, atlas");
  await expect(panel.getByText("1–5 of 5")).toBeVisible();
  await expect(panel.getByRole("combobox", { name: "Rows per page" })).toHaveText("25");
  await expect(panel.getByRole("button", { name: "Previous page" })).toBeDisabled();
  await expect(panel.getByRole("button", { name: "Next page" })).toBeDisabled();
  await expect(main.getByText(/copies it from the NAS/)).toBeVisible();

  // C32-images.png includes a frame. Its panel and filter start at raster y=153 and y=209,
  // one pixel below their positions relative to the 1440 × 900 dashboard origin.
  await page.evaluate(() => globalThis.document.fonts.ready);
  expect(await panel.boundingBox()).toEqual({ x: 80, y: 152, width: 1336, height: 380 });
  expect(await filter.boundingBox()).toEqual({ x: 97, y: 208, width: 420, height: 32 });
  expect((await table.getByRole("row").nth(1).boundingBox()).height).toBe(40);
  const session = await page.context().newCDPSession(page);
  await session.send("DOM.enable");
  await session.send("CSS.enable");
  const { root } = await session.send("DOM.getDocument");
  for (const [selector, family] of [[".c32 h1", /^Inter(?: Variable)?$/], [".c32 td code", /^IBM Plex Mono$/]]) {
    const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts.some(font => font.isCustomFont && family.test(font.familyName))).toBe(true);
  }
  await expect(panel).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await capture(page, testInfo, "light-1440");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(panel).toHaveCSS("background-color", "rgb(28, 30, 33)");
  await capture(page, testInfo, "dark-1440");

  await columns.press("Enter");
  const menu = page.getByRole("menu", { name: "Choose columns" });
  const cached = menu.getByRole("menuitemcheckbox", { name: "Cached on" });
  await expect(menu).toHaveCSS("background-color", "rgb(28, 30, 33)");
  await expect(menu.getByRole("menuitemcheckbox", { name: "Versions" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(cached).toBeFocused();
  await expect(cached).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Space");
  await expect(cached).toHaveAttribute("aria-checked", "false");
  await expect(table.getByRole("columnheader", { name: "Cached on" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(columns).toBeFocused();
  await table.getByRole("button", { name: "Sort by image name" }).press("Enter");
  await expect(table.getByRole("columnheader").first()).toHaveAttribute("aria-sort", "ascending");
  await expect(table.getByRole("rowheader").first()).toHaveText("Alpine");
  await filter.fill("Nonexistent image");
  await expect(main.getByText("No images match your filter.")).toBeVisible();
  await main.getByRole("button", { name: "Clear filter" }).press("Enter");
  await expect(filter).toBeFocused();

  await ubuntu.press("Enter");
  const detail = page.getByRole("dialog", { name: "Selected image" });
  await expect(detail).toContainText(reference.imageDetail.name);
  await expect(detail.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(ubuntu).toBeFocused();
  await expect(ubuntu).toHaveAttribute("aria-current", "true");
  const scope = { projectId: reference.projectId, tab: "images" };
  expect(await page.evaluate(() => globalThis.c32Actions)).toEqual([
    ["listImages", scope], ["getImage", scope, "ubuntu-24"],
  ]);
  await page.reload();
  await expect(table).toBeVisible();
  await expect(heading).toBeFocused();
  await expect(detail).toHaveCount(0);
  expect(await page.evaluate(() => globalThis.c32Actions)).toEqual([]);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test("U15-C32 follows changed data and owner permissions across widths and a denied refresh", async ({ page }, testInfo) => {
  const { entry, requests, errors } = await openImages(page, alternate);
  const table = page.getByRole("table");
  const main = page.getByRole("main");
  const refresh = page.getByRole("button", { name: "Refresh images" });
  await expect(table.getByRole("columnheader", { name: "Orbs in Rescue engineering" })).toBeVisible();
  await expect(table.getByRole("row", { name: /^Zeta recovery/ })).toContainText("2027.03");
  await expect(table.getByRole("row", { name: /^Zeta recovery/ })).toContainText("recovery_agent");
  await expect(table.getByRole("row", { name: /^Zeta recovery/ })).toContainText("17");
  await expect(table.getByRole("button", { name: "Zeta recovery" })).toHaveCount(0);
  await expect(refresh).toBeDisabled();
  await refresh.press("Enter");
  const scope = { projectId: alternate.projectId, tab: "images" };
  expect(await page.evaluate(() => globalThis.c32Actions)).toEqual([["listImages", scope]]);

  await page.getByRole("button", { name: "Next page" }).press("Enter");
  await expect(table.getByRole("rowheader", { name: "Alpha custom rescue image" })).toBeVisible();
  await expect(main.getByText("3–3 of 3")).toBeVisible();
  await page.getByRole("button", { name: "Previous page" }).press("Enter");
  await expect(main.getByText("1–2 of 3")).toBeVisible();
  const pageSize = main.getByRole("combobox", { name: "Rows per page" });
  await pageSize.press("Enter");
  await page.getByRole("option", { name: "10", exact: true }).press("Enter");
  await expect(pageSize).toBeFocused();
  await expect(main.getByText("1–3 of 3")).toBeVisible();

  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(refresh).toBeInViewport();
    await expect(table.getByRole("cell", { name: "long-recovery-node-name-without-spaces" })).toBeVisible();
    expect(await main.evaluate(element =>
      element.scrollWidth === element.clientWidth &&
      globalThis.document.documentElement.scrollWidth === globalThis.innerWidth)).toBe(true);
  }
  await capture(page, testInfo, "light-320");
  await page.emulateMedia({ colorScheme: "dark" });
  await capture(page, testInfo, "dark-320");

  const setMode = mode => page.evaluate(value => { globalThis.c32Fixture.mode = value; }, mode);
  await setMode("ready");
  await page.getByRole("button", { name: "Orb", exact: true }).press("Enter");
  await expect(entry).toBeFocused();
  await entry.press("Enter");
  await expect(refresh).toBeEnabled();
  await setMode("error");
  await refresh.press("Enter");
  await expect(main.getByRole("alert").filter({ hasText: "Couldn’t load images" })).toContainText("c32-test-read");
  const retry = main.getByRole("button", { name: "Retry" });
  await expect(retry).toBeFocused();
  await setMode("denied");
  await retry.press("Enter");
  await expect(main.getByRole("alert").filter({ hasText: "You don’t have access" })).toContainText("Ask a project owner");
  await expect(table).toHaveCount(0);
  const back = main.getByRole("button", { name: "Back to Orbs" });
  await expect(back).toBeFocused();
  await back.press("Enter");
  await expect(entry).toBeFocused();
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
