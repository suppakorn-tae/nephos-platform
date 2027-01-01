// Exercises S13 from the S3 Detach action: the design states, the scoped detachVolume intent, pending and permission gates, keyboard use and reference layouts.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const reference = {
  project: "project-ml", projectName: "ml",
  volume: { id: "volume-train-data", name: "train-data" },
  attachedTo: { id: "orb-train-3", name: "train-3" },
  node: { id: "node-forge-1", name: "forge-1" },
  ifMatch: '"volume-7f2c91"', idempotencyKey: "detach-train-data-01", canDetach: true,
};
const target = { project: reference.project, volume: reference.volume.id };

const path = "/test-s13/";
let assets;
let appCss;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  // Serve the app stylesheet from disk so theme tokens never race the static server.
  const href = styles.match(/\bhref="([^"]+\.css)"/)?.[1];
  expect(href).toBeTruthy();
  appCss = new Map([[href, await readFile(new URL("../../out" + href, import.meta.url), "utf8")]]);
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/volume-detach.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-s13",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = { styles, css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text };
});

async function mount(page, data) {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path + "fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === path + "fixture.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (appCss.has(pathname)) return route.fulfill({ contentType: "text/css", body: appCss.get(pathname) });
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>S13 Detach volume</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"></head><body><div id="fixture"></div>
      <script>globalThis.s13Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script defer src="${path}fixture.js"></script></body></html>` });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const actions = page => page.evaluate(() => globalThis.s13Actions);
const entry = page => page.locator("main").getByRole("button", { name: "Detach", exact: true });
const dialog = page => page.getByRole("alertdialog", { name: "Detach train-data from train-3?" });
const cancel = page => dialog(page).getByRole("button", { name: "Cancel" });
const detach = page => dialog(page).getByRole("button", { name: "Detach", exact: true });
const close = page => dialog(page).getByRole("button", { name: "Close", exact: true });
const before = page => dialog(page).locator(".volume-detach-side").first();
const after = page => dialog(page).locator(".volume-detach-side").last();

for (const [capture, colorScheme, width] of [["light", "light", 1444], ["dark", "dark", 1444], ["320", "light", 320]]) {
  test(`S13 ${capture} opens from the S3 Detach action, shows the design and exits without a write`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    await expect(page.getByRole("heading", { name: /train-data/ })).toBeVisible();
    await expect(page.getByText("In use")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Volume views" }).getByText("Details")).toHaveAttribute("aria-current", "page");
    await expect(page.locator("main")).toContainText("500 GiB");
    await expect(page.locator("main")).toContainText("train-data lives on forge-1.");
    await expect(dialog(page)).toHaveCount(0);

    await entry(page).press("Enter");
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page)).toHaveAccessibleName("Detach train-data from train-3?");
    await expect(dialog(page)).toHaveAccessibleDescription(/Unmount the filesystem inside the guest first\. The volume stays on forge-1 after detachment\./);
    await expect(cancel(page)).toBeFocused();
    await expect(before(page)).toContainText("Before · train-3");
    await expect(before(page)).toContainText("train-data");
    await expect(after(page)).toContainText("After · forge-1");
    await expect(after(page)).toContainText("Detached");
    await expect(dialog(page)).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    const box = await dialog(page).boundingBox();
    expect(box.x + box.width / 2).toBeCloseTo(width / 2, 0);
    if (width === 1444) {
      expect(box.width).toBeCloseTo(512, 0);
    } else {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect((await cancel(page).boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect((await detach(page).boundingBox()).height).toBeGreaterThanOrEqual(44);
    }

    await page.evaluate(() => globalThis.document.fonts.ready);
    const filename = `S13-detach-volume-${capture}.png`;
    if (process.env.S13_EVIDENCE) {
      await mkdir(process.env.S13_EVIDENCE, { recursive: true });
      await page.screenshot({ path: join(process.env.S13_EVIDENCE, filename) });
    } else {
      await page.screenshot({ path: testInfo.outputPath(filename) });
    }

    await page.keyboard.press("Tab");
    await expect(detach(page)).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(cancel(page)).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(close(page)).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
    await entry(page).press("Enter");
    await expect(dialog(page)).toBeVisible();
    await cancel(page).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
    await entry(page).press("Enter");
    await page.reload();
    await expect(entry(page)).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    expect(await actions(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("S13 delegates detachVolume with the scoped target, ETag and idempotency key", async ({ page }) => {
  const requests = await mount(page, reference);
  await entry(page).press("Enter");
  await detach(page).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await actions(page)).toEqual([
    ["open", { project: reference.project, volume: reference.volume.id }],
    ["detachVolume", { target, ifMatch: reference.ifMatch, idempotencyKey: reference.idempotencyKey }],
  ]);
  expect(requests).toEqual([]);
});

test("S13 keeps the review open after a rejected write and allows a fresh attempt", async ({ page }) => {
  const requests = await mount(page, { ...reference, reject: "412 Precondition failed. The volume changed since this review; refresh and review the attachment again." });
  await entry(page).press("Enter");
  await detach(page).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole("alert")).toContainText("The volume changed since this review");
  await detach(page).click();
  expect(await actions(page)).toEqual([
    ["open", { project: reference.project, volume: reference.volume.id }],
    ["detachVolume", { target, ifMatch: reference.ifMatch, idempotencyKey: reference.idempotencyKey }],
    ["detachVolume", { target, ifMatch: reference.ifMatch, idempotencyKey: reference.idempotencyKey }],
  ]);
  await cancel(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(entry(page)).toBeFocused();
  expect(requests).toEqual([]);
});

test("S13 blocks exits and duplicate writes while the detach is pending", async ({ page }) => {
  const requests = await mount(page, { ...reference, pending: true });
  await entry(page).press("Enter");
  const busy = dialog(page).getByRole("button", { name: "Detaching…" });
  await expect(busy).toBeVisible();
  await expect(busy).toBeDisabled();
  await expect(cancel(page)).toBeDisabled();
  await expect(close(page)).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeVisible();
  await busy.press("Enter");
  await page.mouse.click(8, 8);
  await expect(dialog(page)).toBeVisible();
  expect(await actions(page)).toEqual([["open", { project: reference.project, volume: reference.volume.id }]]);
  expect(requests).toEqual([]);
});

test("S13 explains an unavailable detach and keeps the review dismissible", async ({ page }) => {
  const requests = await mount(page, { ...reference, canDetach: false });
  await entry(page).press("Enter");
  await expect(dialog(page).getByRole("status")).toContainText("Detach is unavailable.");
  await expect(detach(page)).toBeDisabled();
  await expect(cancel(page)).toBeEnabled();
  await expect(before(page)).toContainText("Before · train-3");
  await expect(after(page)).toContainText("Detached");
  await cancel(page).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await actions(page)).toEqual([
    ["open", { project: reference.project, volume: reference.volume.id }],
    ["cancel", target],
  ]);
  expect(requests).toEqual([]);
});
