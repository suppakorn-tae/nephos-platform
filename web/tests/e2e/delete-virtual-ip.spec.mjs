import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-n31/";
const reference = "10.20.1.249";
const alternate = "172.22.2.3";
const dialog = page => page.getByRole("alertdialog");
const entry = (page, address) => page.getByRole("button", { name: `Delete ${address}`, exact: true });
const cancel = page => dialog(page).getByRole("button", { name: "Cancel" });
const confirm = page => dialog(page).getByRole("button", { name: "Delete IP" });
const close = page => dialog(page).getByRole("button", { name: "Close" });
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/delete-virtual-ip.tsx", import.meta.url))],
    outdir: "test-n31", bundle: true, jsx: "automatic", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.route(`**${path}fixture.js`, route => route.fulfill({ contentType: "text/javascript", body: assets.script }));
  await page.route(`**${path}fixture.css`, route => route.fulfill({ contentType: "text/css", body: assets.css }));
  await page.route(url => url.pathname === path, route => route.fulfill({
    contentType: "text/html", body: `<!doctype html><html lang="en"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>N31 Delete virtual IP fixture</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css">
      <script defer src="${path}fixture.js"></script></head><body><div id="fixture"></div></body></html>`,
  }));
});

async function open(page, address = reference) {
  await entry(page, address).press("Enter");
  await expect(dialog(page)).toHaveAccessibleName(`Delete ${address}?`);
  await expect(cancel(page)).toBeFocused();
}

async function capture(page, name) {
  if (env.U23_N31_SCREENSHOTS) {
    await page.screenshot({ path: join(env.U23_N31_SCREENSHOTS, `N31-${name}.png`), animations: "disabled" });
  }
}

test("N31 matches the reference, restores keyboard focus on exit and reloads without a write", async ({ page }) => {
  const requests = [];
  const confirmations = [];
  await page.exposeFunction("observeVipDelete", request => { confirmations.push(request); return null; });
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  await page.goto(path);
  await open(page);
  await expect(dialog(page)).toHaveAccessibleDescription(
    "This address has no current holder. Remove it from failover configurations before returning it to the subnet.");
  await expect(close(page)).toBeVisible();
  await expect(confirm(page)).toBeEnabled();
  await expect(cancel(page)).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Tab");
  await expect(confirm(page)).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(cancel(page)).toBeFocused();
  const bounds = await dialog(page).boundingBox();
  expect(bounds.width).toBe(520);
  expect(bounds.x + bounds.width / 2).toBeCloseTo(722, 0);
  expect(bounds.y + bounds.height / 2).toBeCloseTo(452, 0);
  expect(Math.abs(bounds.height - 184)).toBeLessThan(10);
  await expect(dialog(page)).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await verifyFonts(page);
  await capture(page, "light");

  await page.emulateMedia({ colorScheme: "dark" });
  await expect(dialog(page)).toHaveCSS("background-color", "rgb(28, 30, 33)");
  await capture(page, "dark");
  await cancel(page).press("Enter");
  await expect(entry(page, reference)).toBeFocused();
  await open(page);
  await close(page).click();
  await expect(entry(page, reference)).toBeFocused();
  await open(page);
  await page.keyboard.press("Escape");
  await expect(entry(page, reference)).toBeFocused();
  await open(page);
  await page.reload();
  await expect(entry(page, reference)).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  expect(confirmations).toEqual([]);
  expect(requests).toEqual([]);
});

test("N31 follows changed VIP data and permissions and emits the reviewed request only on confirmation", async ({ page }) => {
  const confirmations = [];
  let finish;
  await page.exposeFunction("observeVipDelete", request => {
    confirmations.push(request);
    return new Promise(resolve => { finish = resolve; });
  });
  await page.goto(path + "?alternate&guest");
  await expect(page.getByRole("rowheader", { name: alternate })).toBeVisible();
  await expect(entry(page, alternate)).toHaveCount(0);
  await expect(dialog(page)).toHaveCount(0);
  await page.goto(path + "?alternate");
  await open(page, alternate);
  await expect(dialog(page)).toHaveAccessibleDescription(
    "This address is held by proxy-west. Remove it from failover configurations before returning it to the subnet.");
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 640 });
    expect(await dialog(page).evaluate(element => element.scrollWidth <= element.clientWidth &&
      globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
    await expect(cancel(page)).toBeInViewport();
    await expect(confirm(page)).toBeInViewport();
    await expect(close(page)).toBeInViewport();
  }
  await capture(page, "320");

  await page.keyboard.press("Tab");
  await expect(confirm(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(confirm(page)).toHaveAttribute("aria-busy", "true");
  await page.keyboard.press("Enter");
  await expect.poll(() => confirmations).toEqual([{ projectId: "project-edge", vipId: "vip-edge", ifMatch: '"edge-version"' }]);
  finish(["The virtual IP changed. Refresh and review it before retrying."]);
  await expect(dialog(page).getByRole("alert")).toContainText("Refresh and review it before retrying.");
  await expect(confirm(page)).toBeFocused();
  await cancel(page).click();
  await expect(entry(page, alternate)).toBeFocused();
});

async function verifyFonts(page) {
  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument");
    for (const [selector, family] of [
      [".delete-virtual-ip h2", "Inter"], [".virtual-ips td code, .virtual-ips th code", "IBM Plex Mono"],
    ]) {
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
    }
  } finally {
    await cdp.detach();
  }
}
