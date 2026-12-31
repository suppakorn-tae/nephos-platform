// Mounts N9 through the Networking rail using the static export's dashboard styles.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { chooseOption } from "../choose-option.mjs";

const fixturePath = "/test-n9/";
const evidence = env.U22_N9_SCREENSHOTS;
let assets;

test.beforeAll(async () => {
  const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/public-ip-rows.tsx", import.meta.url))],
    outdir: "test-n9", bundle: true, jsx: "automatic", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

test.beforeEach(async ({ page }) => {
  await page.route("**/test-n9/fixture.js", route => route.fulfill({
    contentType: "text/javascript", body: assets.js,
  }));
  await page.route("**/test-n9/fixture.css", route => route.fulfill({
    contentType: "text/css", body: assets.css,
  }));
  await page.route(url => url.pathname === fixturePath, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U22-N9 fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixturePath}fixture.css">
      <script defer src="${fixturePath}fixture.js"></script></head>
      <body><div id="fixture"></div></body></html>`,
  }));
});

const entry = page => page.getByRole("link", { name: "Pseudo public IPs", exact: true });
const heading = page => page.getByRole("heading", { name: "Pseudo public IPs", exact: true });
const control = (page, name) => page.getByRole("button", { name, exact: true });
const address = "10.10.40.113";

async function enter(page, query = "") {
  await page.goto(fixturePath + query);
  await expect(heading(page)).toHaveCount(0);
  await entry(page).press("Enter");
  await expect(heading(page)).toBeVisible();
}

test("N9 hands the selected row to Move and restores keyboard focus without writing on reload", async ({ page }) => {
  const intents = [];
  const requests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });
  await page.exposeFunction("observePublicIpAction", action => { intents.push(action); });
  await enter(page);
  const row = page.getByRole("row").filter({ has: control(page, `Move ${address}`) });
  await expect(row).toContainText("10.0.1.13");
  await expect(row).toContainText("18 Nov 2026");
  await expect(control(page, "Assign to Orb")).toBeVisible();
  await expect(control(page, `Copy ${address}`)).toBeVisible();
  await expect(control(page, `Release ${address}`)).toBeVisible();
  const move = control(page, `Move ${address}`);

  await control(page, address).focus();
  await page.keyboard.press("Tab");
  await expect(row.getByRole("link", { name: "web-1" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(move).toBeFocused();
  const hint = row.getByText("Move to another Orb", { exact: true });
  await expect(hint).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(hint).toBeHidden();
  await expect(move).toBeFocused();
  await move.press("Enter");
  const drawer = page.getByRole("dialog", { name: "Move pseudo public IP" });
  const destination = drawer.getByRole("combobox", { name: "New Orb" });
  await expect(destination).toBeFocused();
  await expect(drawer).toContainText(address);
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(move).toBeFocused();
  await move.press("Enter");
  await chooseOption(destination, { label: "scratch-2 · hestia" });
  await page.reload();
  await expect(drawer).toHaveCount(0);
  await entry(page).press("Enter");
  await expect(row).toContainText("web-1");
  expect(intents).toEqual(Array.from({ length: 2 }, () => ({
    operation: "assignPublicIp", projectId: "project-ml", publicIpId: "allocation-web",
  })));
  await control(page, "Assign to Orb").click();
  await control(page, `Release ${address}`).click();
  await expect.poll(() => intents.slice(2)).toEqual([
    { operation: "allocatePublicIp", projectId: "project-ml" },
    { operation: "releasePublicIp", projectId: "project-ml", publicIpId: "allocation-web" },
  ]);
  await expect(row).toContainText("web-1");
  expect(requests).toEqual([]);
});

test("N9 follows alternate values, read controls, and per-action availability", async ({ page }) => {
  const intents = [];
  await page.exposeFunction("observePublicIpAction", action => { intents.push(action); });
  await enter(page, "?alternate");
  await expect(page.getByText("Pseudo public IPs in edge-cache")).toBeVisible();
  await expect(page.getByText("2 of 8")).toBeVisible();
  await expect(page.getByText(/default pool, dmz-lan/)).toBeVisible();
  await expect(page.getByRole("cell", { name: "Unassigned", exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Rows per page" })).toHaveText("10");
  await expect(control(page, "Assign to Orb")).toHaveCount(0);
  await expect(control(page, "Move 192.0.2.40")).toHaveCount(0);
  await expect(control(page, "Release 192.0.2.40")).toHaveCount(0);
  await expect(control(page, "Unassign 192.0.2.41")).toHaveCount(0);

  await control(page, "192.0.2.40").click();
  await control(page, "Copy 192.0.2.40").click();
  await control(page, "Unassign 192.0.2.40").press("Enter");
  await expect.poll(() => intents.slice(0, 3)).toEqual([
    { operation: "getPublicIp", projectId: "project-edge", publicIpId: "allocation-edge" },
    { operation: "copyAddress", address: "192.0.2.40" },
    { operation: "unassignPublicIp", projectId: "project-edge", publicIpId: "allocation-edge" },
  ]);

  const size = page.getByRole("combobox", { name: "Rows per page" });
  await chooseOption(size, { label: "50" });
  await expect(size).toHaveText("50");
  await expect.poll(() => intents.at(-1)).toEqual({
    operation: "listPublicIps", projectId: "project-edge", change: { pageSize: 50 },
  });

  const columns = control(page, "Choose columns");
  await columns.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(columns).toBeFocused();
  await columns.press("Enter");
  await page.getByRole("menuitemcheckbox", { name: "Node", exact: true }).click();
  await expect(page.getByText("relay", { exact: true })).toHaveCount(0);

  const headers = page.getByRole("columnheader", { name: "Address", exact: true });
  await control(page, "Address").click();
  await expect(headers).toHaveAttribute("aria-sort", "ascending");
  await page.getByRole("searchbox", { name: "Filter addresses" }).fill("192.0.2.40");
  await expect(control(page, "192.0.2.41")).toHaveCount(0);
  await expect(page.getByText("1–1 of 1")).toBeVisible();
  await page.getByRole("searchbox").fill("missing");
  await expect(page.getByText("No addresses match your filter.")).toBeVisible();
});

async function expectReferenceFonts(page) {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root } = await session.send("DOM.getDocument");
    for (const [selector, family] of [[".public-ip-rows h1", "Inter"], [".public-ip-rows code", "IBM Plex Mono"]]) {
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
    }
  } finally {
    await session.detach();
  }
}

for (const [width, height, colorScheme, file] of [
  [1440, 900, "light", "U22-N9-light.png"],
  [1440, 900, "dark", "U22-N9-dark.png"],
  [1024, 768, "light"], [768, 900, "light"], [390, 700, "light"],
  [320, 640, "light", "U22-N9-320.png"],
]) {
  test(`N9 fits ${width}px in ${colorScheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await enter(page);
    const collection = page.getByRole("region", { name: "Pseudo public IPs (3)" });
    await expect(collection).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const move = control(page, `Move ${address}`);
    await page.getByRole("link", { name: "web-1", exact: true }).press("Tab");
    await expect(move).toBeFocused();
    await expect(move).toHaveCSS("outline-style", "solid");
    await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBe(width);
    expect(await collection.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(Math.ceil((await collection.boundingBox()).width));
    if (width === 1440) {
      const bounds = await collection.boundingBox();
      expect(bounds.x).toBe(80);
      expect(bounds.width).toBe(1336);
      expect(Math.abs(bounds.y - 229)).toBeLessThanOrEqual(20);
      await expectReferenceFonts(page);
    }
    if (file && evidence) {
      await mkdir(evidence, { recursive: true });
      await page.evaluate(() => globalThis.scrollTo(0, 0));
      await page.screenshot({ path: join(evidence, file), fullPage: true });
    }
  });
}
