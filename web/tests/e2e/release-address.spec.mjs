// Exercises N29 from its test-only N9 owner using the exported dashboard styles.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const fixturePath = "/test-n29/";
let assets;

test.beforeAll(async () => {
  const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles, "the dashboard export links its compiled styles").toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/release-address.tsx", import.meta.url))],
    outdir: "test-n29", bundle: true, jsx: "automatic", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.route("**/test-n29/fixture.js", route => route.fulfill({
    contentType: "text/javascript", body: assets.js,
  }));
  await page.route("**/test-n29/fixture.css", route => route.fulfill({
    contentType: "text/css", body: assets.css,
  }));
  await page.route(url => url.pathname === fixturePath, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U22-N29 fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixturePath}fixture.css">
      <script defer src="${fixturePath}fixture.js"></script></head>
      <body><div id="fixture"></div></body></html>`,
  }));
});

const entry = (page, address = "10.10.40.113") => page.getByRole("button", { name: `Release ${address}`, exact: true });
const dialog = page => page.getByRole("alertdialog");
const control = (page, name) => dialog(page).getByRole("button", { name, exact: true });

async function open(page, address = "10.10.40.113", pool = "home-lan") {
  await entry(page, address).press("Enter");
  await expect(dialog(page)).toHaveAccessibleName(`Release ${address} to ${pool}?`);
  await expect(control(page, "Cancel")).toBeFocused();
}

test("N29 opens from each allocation, restores focus on exit and reloads without writes", async ({ page }) => {
  const writes = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) writes.push(request.url());
  });
  await page.exposeFunction("observeRelease", intent => { writes.push(intent); });
  await page.goto(fixturePath);
  for (const [address, exit] of [
    ["10.10.40.121", "Escape"], ["10.10.40.113", "Cancel"], ["10.10.40.113", "Close"],
  ]) {
    await open(page, address);
    await expect(dialog(page)).toHaveAccessibleDescription(
      "Once released, another workload can receive the address. Update any clients that still use it.",
    );
    await expect(dialog(page).getByText(address, { exact: true })).toBeVisible();
    await expect(control(page, "Close")).toBeVisible();
    await expect(control(page, "Release")).toBeEnabled();
    await page.keyboard.press("Tab");
    await expect(control(page, "Release")).toBeFocused();
    if (exit === "Escape") await page.keyboard.press("Escape");
    else await control(page, exit).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(entry(page, address)).toBeFocused();
  }
  await open(page);
  await page.reload();
  await expect(entry(page)).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("N29 preserves a failed review and requires fresh confirmation before release", async ({ page }) => {
  const intents = [];
  let resolveFirst;
  const first = new Promise(resolve => { resolveFirst = resolve; });
  await page.exposeFunction("observeRelease", intent => {
    intents.push(intent);
    return intents.length === 1 ? first : {};
  });
  await page.goto(fixturePath + "?alternate");
  await open(page, "192.0.2.40", "edge-lan");
  await expect(dialog(page).getByText("Now · project edge-cache")).toBeVisible();
  await expect(dialog(page).getByText("After · edge-lan")).toBeVisible();
  await control(page, "Release").click();
  await expect(control(page, "Releasing…")).toBeDisabled();
  await expect(control(page, "Cancel")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeVisible();
  resolveFirst({
    failure: { message: "The allocation changed. Close and review the current address.", requestId: "release-412" },
    refreshedTag: '"edge-8"',
  });
  const alert = dialog(page).getByRole("alert");
  await expect(alert).toContainText("The allocation changed.");
  await expect(alert).toContainText("release-412");
  await expect(control(page, "Release")).toBeDisabled();
  expect(intents).toEqual([{ projectId: "project-edge", publicIpId: "allocation-edge", ifMatch: '"edge-7"' }]);
  await control(page, "Cancel").click();
  await expect(entry(page, "192.0.2.40")).toBeFocused();
  await open(page, "192.0.2.40", "edge-lan");
  await control(page, "Release").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("cell", { name: "192.0.2.40" })).toHaveCount(0);
  expect(intents).toEqual(["edge-7", "edge-8"].map(tag => ({
    projectId: "project-edge", publicIpId: "allocation-edge", ifMatch: `"${tag}"`,
  })));
});

test("N29 hides release for viewers and blocks confirmation if access is revoked", async ({ page }) => {
  const address = "192.0.2.40";
  const intents = [];
  await page.exposeFunction("observeRelease", intent => {
    intents.push(intent);
    return { canRelease: false, failure: { message: "Release is no longer permitted." } };
  });
  await page.goto(fixturePath + "?alternate&viewer");
  await expect(page.getByRole("cell", { name: address })).toBeVisible();
  await expect(entry(page, address)).toHaveCount(0);
  await expect(dialog(page)).toHaveCount(0);
  await page.goto(fixturePath + "?alternate");
  await open(page, address, "edge-lan");
  await control(page, "Release").click();
  await expect(dialog(page).getByRole("alert")).toContainText("Release is no longer permitted.");
  await expect(control(page, "Release")).toBeDisabled();
  await control(page, "Release").press("Enter");
  await control(page, "Close").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(entry(page, address)).toHaveCount(0);
  expect(intents).toEqual([{ projectId: "project-edge", publicIpId: "allocation-edge", ifMatch: '"edge-7"' }]);
});

async function expectReferenceFonts(page) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument");
    for (const [selector, family] of [
      [".release-address-dialog h2", "Inter"], [".release-address-dialog code", "IBM Plex Mono"],
    ]) {
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
    }
  } finally {
    await cdp.detach();
  }
}

for (const [width, height, theme, capture] of [
  [1440, 900, "light", "N29-light.png"], [1440, 900, "dark", "N29-dark.png"],
  [1024, 768, "light"], [768, 900, "light"], [390, 700, "light"], [320, 640, "light", "N29-320.png"],
]) {
  test(`N29 lays out the release impact at ${width}px in ${theme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.goto(fixturePath);
    await open(page);
    const modal = dialog(page);
    await expect(modal).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
    const current = modal.getByText("Now · project ml");
    const after = modal.getByText("After · home-lan");
    await expect(current).toBeInViewport();
    await expect(after).toBeInViewport();
    await expect(modal.getByText("Available to others")).toBeInViewport();
    await expect(control(page, "Cancel")).toBeInViewport();
    await expect(control(page, "Release")).toBeInViewport();

    const bounds = await modal.boundingBox();
    expect(Math.abs(bounds.x + bounds.width / 2 - width / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(bounds.y + bounds.height / 2 - height / 2)).toBeLessThanOrEqual(1);
    const currentBox = await current.boundingBox();
    const afterBox = await after.boundingBox();
    if (width >= 768) {
      expect(bounds.width).toBe(520);
      expect(Math.abs(bounds.height - 275)).toBeLessThanOrEqual(12);
      expect(currentBox.y).toBe(afterBox.y);
      expect(afterBox.x).toBeGreaterThan(currentBox.x);
      expect((await control(page, "Release").boundingBox()).width).toBeGreaterThanOrEqual(124);
      if (width === 1440) await expectReferenceFonts(page);
    } else {
      expect(bounds.width).toBeLessThan(width);
      expect(await modal.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(bounds.width);
      expect(afterBox.y).toBeGreaterThan(currentBox.y);
      expect((await control(page, "Release").boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    if (capture) {
      const directory = "/tmp/U22-N29-evidence";
      await mkdir(directory, { recursive: true });
      await page.screenshot({ path: join(directory, capture) });
    }
  });
}
