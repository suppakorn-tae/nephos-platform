// Exercises N19 through the collection's real row-action menu.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-n19/";
const reference = "lab-spare";
const alternate = "gateway-network-with-a-long-name-for-the-edge-project";
const dialog = page => page.getByRole("alertdialog");
const action = (page, name) => page.getByRole("button", { name: `Actions for ${name}`, exact: true });
const cancel = page => dialog(page).getByRole("button", { name: "Cancel" });
const confirm = page => dialog(page).getByRole("button", { name: "Delete VPC", exact: true });
const confirms = page => page.evaluate(() => globalThis.sessionStorage.getItem("n19-confirms"));
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/delete-empty-vpc.tsx", import.meta.url))],
    outdir: "test-n19", bundle: true, jsx: "automatic", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

test.beforeEach(async ({ page }) => {
  page.on("pageerror", error => { throw error; });
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.route(`**${path}fixture.js`, route => route.fulfill({ contentType: "text/javascript", body: assets.script }));
  await page.route(`**${path}fixture.css`, route => route.fulfill({ contentType: "text/css", body: assets.css }));
  await page.route(url => url.pathname === path, route => route.fulfill({
    contentType: "text/html", body: `<!doctype html><html lang="en"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>N19 Delete empty VPC fixture</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css">
      <script defer src="${path}fixture.js"></script></head><body><div id="fixture"></div></body></html>`,
  }));
});

async function openConfirmation(page, name) {
  await action(page, name).press("Enter");
  await page.keyboard.press("Tab");
  const entry = page.getByRole("button", { name: "Delete VPC", exact: true });
  await expect(entry).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toHaveAccessibleName(`Delete ${name}?`);
  await expect(cancel(page)).toBeFocused();
}

async function capture(page, name) {
  if (env.U19_N19_SCREENSHOTS) {
    await page.screenshot({ path: join(env.U19_N19_SCREENSHOTS, `N19-${name}.png`), animations: "disabled" });
  }
}

async function verifyFonts(page) {
  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument");
    for (const [selector, family] of [[".delete-empty-vpc h2", "Inter"], [".n1 td code", "IBM Plex Mono"]]) {
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
    }
  } finally {
    await cdp.detach();
  }
}

test("N19 keeps the collection in place and supports keyboard exits and reload without deleting", async ({ page }) => {
  const requests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  await page.goto(path);
  await expect(dialog(page)).toHaveCount(0);
  await openConfirmation(page, reference);
  const modal = dialog(page);
  const close = modal.getByRole("button", { name: "Close" });
  await expect(modal.getByRole("button")).toHaveCount(3);
  await expect(modal).toHaveAccessibleDescription("Remove all attached resources before deleting this VPC.");
  await expect(close).toBeVisible();
  await expect(confirm(page)).toBeEnabled();
  await page.keyboard.press("Tab");
  await expect(confirm(page)).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(cancel(page)).toBeFocused();
  const bounds = await modal.boundingBox();
  expect(bounds.width).toBe(520);
  expect(bounds.x + bounds.width / 2).toBeCloseTo(722, 0);
  expect(bounds.y + bounds.height / 2).toBeCloseTo(452, 0);
  expect(bounds.height).toBeGreaterThanOrEqual(178);
  expect(bounds.height).toBeLessThanOrEqual(194);
  await expect(modal).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await verifyFonts(page);
  await capture(page, "light");

  await page.emulateMedia({ colorScheme: "dark" });
  await expect(modal).toHaveCSS("background-color", "rgb(28, 30, 33)");
  await capture(page, "dark");
  await cancel(page).press("Enter");
  await expect(modal).toHaveCount(0);
  await expect(action(page, reference)).toBeFocused();
  await openConfirmation(page, reference);
  await close.click();
  await expect(modal).toHaveCount(0);
  await expect(action(page, reference)).toBeFocused();
  await openConfirmation(page, reference);
  await page.reload();
  await expect(action(page, reference)).toBeVisible();
  await expect(modal).toHaveCount(0);
  expect(await confirms(page)).toBeNull();
  expect(requests).toEqual([]);
});

test("N19 follows changed VPC data and permissions at narrow widths", async ({ page }) => {
  await page.goto(`${path}?alternate&viewer`);
  await expect(page.getByRole("rowheader", { name: alternate })).toBeVisible();
  await expect(action(page, alternate)).toHaveCount(0);
  await expect(dialog(page)).toHaveCount(0);

  await page.goto(`${path}?alternate&revoked`);
  const filter = page.getByRole("searchbox", { name: "Filter by name or range" });
  await filter.fill("gateway");
  await openConfirmation(page, alternate);
  await expect(confirm(page)).toBeDisabled();
  await expect(dialog(page)).toHaveAccessibleDescription("You no longer have permission to delete this VPC.");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(action(page, alternate)).toBeFocused();
  await expect(filter).toHaveValue("gateway");
  expect(await confirms(page)).toBeNull();

  await page.goto(`${path}?alternate`);
  await openConfirmation(page, alternate);
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 640 });
    expect(await dialog(page).evaluate(element => element.scrollWidth <= element.clientWidth &&
      globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
    await expect(cancel(page)).toBeInViewport();
    await expect(confirm(page)).toBeInViewport();
    await expect(dialog(page).getByRole("button", { name: "Close" })).toBeInViewport();
  }
  await capture(page, "320");
  await page.keyboard.press("Tab");
  await expect(confirm(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("rowheader", { name: alternate })).toHaveCount(0);
  expect(await confirms(page)).toBe('["vpc-gateway"]');
  await page.reload();
  await expect(action(page, alternate)).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  expect(await confirms(page)).toBe('["vpc-gateway"]');
});
