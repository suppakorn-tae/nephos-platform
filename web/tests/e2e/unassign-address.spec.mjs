// Exercises N28 from its test-only N9 owner using the exported dashboard styles.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const fixturePath = "/test-n28/";
let assets;

test.beforeAll(async () => {
  const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles, "the dashboard export links its compiled styles").toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/unassign-address.tsx", import.meta.url))],
    outdir: "test-n28", bundle: true, jsx: "automatic", write: false,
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
  await page.route("**/test-n28/fixture.js", route => route.fulfill({
    contentType: "text/javascript", body: assets.js,
  }));
  await page.route("**/test-n28/fixture.css", route => route.fulfill({
    contentType: "text/css", body: assets.css,
  }));
  await page.route(url => url.pathname === fixturePath, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U22-N28 fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixturePath}fixture.css">
      <script defer src="${fixturePath}fixture.js"></script></head>
      <body><div id="fixture"></div></body></html>`,
  }));
});

const entry = (page, address = "10.10.40.113") => page.getByRole("button", { name: `Unassign ${address}`, exact: true });
const dialog = page => page.getByRole("dialog");
const control = (page, name) => dialog(page).getByRole("button", { name, exact: true });

async function open(page, address = "10.10.40.113", orb = "web-1") {
  await entry(page, address).press("Enter");
  await expect(dialog(page)).toHaveAccessibleName(`Unassign ${address} from ${orb}?`);
  await expect(control(page, "Cancel")).toBeFocused();
}

test("N28 opens from the chosen row, restores keyboard focus and reloads without writes", async ({ page }) => {
  const writes = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) writes.push(request.url());
  });
  await page.exposeFunction("observeUnassign", intent => { writes.push(intent); });
  await page.goto(fixturePath);
  for (const [address, orb, exit] of [
    ["10.10.40.121", "dev-1", "Escape"], ["10.10.40.113", "web-1", "Cancel"], ["10.10.40.113", "web-1", "Close"],
  ]) {
    await open(page, address, orb);
    await expect(dialog(page)).toHaveAccessibleDescription(/The address stays allocated to ml/);
    await expect(dialog(page).getByText(`Now · ${orb}`)).toBeVisible();
    await expect(dialog(page).getByText("After · project ml")).toBeVisible();
    await expect(control(page, "Close")).toBeVisible();
    await expect(control(page, "Unassign")).toBeEnabled();
    await page.keyboard.press("Tab");
    await expect(control(page, "Unassign")).toBeFocused();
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

const alternateIntent = { projectId: "project-edge", publicIpId: "allocation-proxy", ifMatch: '"proxy-7"' };

test("N28 emits the selected address and retries only on explicit review of refreshed data", async ({ page }) => {
  const calls = [];
  let resolveFirst;
  const first = new Promise(resolve => { resolveFirst = resolve; });
  await page.exposeFunction("observeUnassign", (intent, action) => {
    calls.push({ intent, action });
    return calls.length === 1 ? first : {};
  });
  await page.goto(fixturePath + "?alternate");
  await open(page, "192.0.2.40", "edge-proxy");
  await expect(dialog(page).getByText("After · project edge-cache")).toBeVisible();
  await control(page, "Unassign").press("Enter");
  const pending = control(page, "Unassigning…");
  await expect(pending).toHaveAttribute("aria-busy", "true");
  await pending.press("Enter");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeVisible();
  await expect.poll(() => calls).toEqual([{ intent: alternateIntent, action: "confirm" }]);

  resolveFirst({
    failure: { message: "The allocation changed. Review the refreshed address before retrying.",
      requestId: "request-28", retryable: true },
    etag: '"proxy-8"',
  });
  await expect(dialog(page).getByRole("alert")).toContainText("Request ID request-28");
  await expect(control(page, "Unassign")).toBeDisabled();
  expect(calls).toHaveLength(1);
  await control(page, "Retry").press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Pseudo public IPs", exact: true })).toBeFocused();
  await expect(page.getByRole("row", { name: /192\.0\.2\.40.*Unassigned/ })).toBeVisible();
  await expect(page.getByRole("meter")).toHaveJSProperty("value", 1);
  await expect(entry(page, "192.0.2.40")).toHaveCount(0);
  expect(calls).toEqual([
    { intent: alternateIntent, action: "confirm" },
    { intent: { ...alternateIntent, ifMatch: '"proxy-8"' }, action: "retry" },
  ]);
});

test("N28 hides entry for a viewer and disables recovery when scope access changes", async ({ page }) => {
  const calls = [];
  await page.exposeFunction("observeUnassign", intent => {
    calls.push(intent);
    return { failure: { message: "Your access changed.", requestId: "request-29", retryable: true }, canUnassign: false };
  });
  await page.goto(fixturePath + "?alternate&viewer");
  await expect(page.getByText("192.0.2.40", { exact: true })).toBeVisible();
  await expect(entry(page, "192.0.2.40")).toHaveCount(0);
  await page.goto(fixturePath + "?alternate");
  await open(page, "192.0.2.40", "edge-proxy");
  await control(page, "Unassign").click();
  await expect(dialog(page).getByRole("alert")).toContainText("Your access changed.");
  await expect(control(page, "Retry")).toBeDisabled();
  await control(page, "Retry").press("Enter");
  await control(page, "Cancel").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Pseudo public IPs", exact: true })).toBeFocused();
  await expect(entry(page, "192.0.2.40")).toHaveCount(0);
  expect(calls).toEqual([alternateIntent]);
});

test("N28 matches the centered reference in both themes and fits 320px", async ({ page }, testInfo) => {
  const capture = name => page.screenshot({ path: join(process.env.N28_EVIDENCE_DIR ?? testInfo.outputDir, name) });
  await page.goto(fixturePath);
  await open(page);
  await page.evaluate(() => globalThis.document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  for (const [selector, familyName] of [
    [".unassign-address-dialog h2", "Inter Variable"], [".unassign-address-dialog code", "IBM Plex Mono"],
  ]) {
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts).toEqual([expect.objectContaining({ familyName, isCustomFont: true })]);
  }
  await cdp.detach();

  for (const scheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await expect(dialog(page)).toHaveCSS("background-color", scheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const box = await dialog(page).boundingBox();
    expect(box).toMatchObject({ x: 460, width: 520 });
    expect(box.y + box.height / 2).toBeCloseTo(450);
    expect(Math.abs(box.height - 274)).toBeLessThanOrEqual(12);
    const confirmBox = await control(page, "Unassign").boundingBox();
    expect(confirmBox.height).toBe(32);
    expect(Math.abs(confirmBox.width - 124)).toBeLessThanOrEqual(2);
    await capture(`N28-${scheme}.png`);
  }

  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 640 });
    const box = await dialog(page).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(16);
    expect(box.x + box.width).toBeLessThanOrEqual(width - 16);
    expect(await dialog(page).evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  }
  expect(await dialog(page).boundingBox()).toMatchObject({ x: 16, width: 288 });
  await expect(control(page, "Cancel")).toBeFocused();
  for (const name of ["Cancel", "Unassign", "Close"]) {
    await expect(control(page, name)).toBeInViewport();
    await expect(control(page, name)).toHaveCSS("height", "44px");
  }
  await capture("N28-320.png");
});
