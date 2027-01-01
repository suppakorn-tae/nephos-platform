// Exercises S14 through the S3 Take snapshot entry with a fixture owner.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-s14/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/volume-snapshot.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-s14",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles,
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

async function mount(page, search = "") {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || pathname === "/api" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path + "fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === path + "fixture.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>S14 Volume snapshot</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css">
      <script defer src="${path}fixture.js"></script></head><body><div id="fixture"></div></body></html>` });
    return route.continue();
  });
  await page.goto(path + search);
  return requests;
}

const intents = page => page.evaluate(() => globalThis.s14Intents);
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const entry = page => button(page.locator("main"), "Take snapshot");
const drawer = page => page.getByRole("dialog", { name: "Volume snapshot" });
const field = (page, name) => drawer(page).getByRole("textbox", { name, exact: true });
const submit = page => button(drawer(page), "Take snapshot");

for (const [capture, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`S14 ${capture} opens from Volume details and restores focus on exit`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page);
    await expect(page.getByRole("heading", { name: /train-data/ })).toBeVisible();
    await expect(drawer(page)).toHaveCount(0);

    await entry(page).press("Enter");
    await expect(drawer(page)).toHaveAccessibleDescription("Storage / Take snapshot");
    await expect(field(page, "Name")).toBeFocused();
    await expect(field(page, "Name")).toHaveValue("before-training");
    await expect(field(page, "Volume")).toHaveValue("train-data");
    await expect(field(page, "Volume")).toHaveJSProperty("readOnly", true);
    await expect(field(page, "Location")).toHaveValue("forge-1 · nvme-thin");
    await expect(field(page, "Location")).toHaveJSProperty("readOnly", true);
    await expect(field(page, "Location")).toHaveAccessibleDescription("This point-in-time copy shares a pool with the original volume.");
    await expect(drawer(page)).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    expect(await drawer(page).boundingBox()).toEqual(width === 320
      ? { x: 0, y: 0, width: 320, height: 900 }
      : { x: 920, y: 48, width: 520, height: 852 });
    await expect(submit(page)).toBeInViewport();
    if (width === 320) expect((await submit(page).boundingBox()).height).toBeGreaterThanOrEqual(44);

    await page.evaluate(() => globalThis.document.fonts.ready);
    const filename = `S14-volume-snapshot-${capture}.png`;
    const evidenceDirectory = env.U33_S14_EVIDENCE_DIR;
    if (evidenceDirectory) {
      await mkdir(evidenceDirectory, { recursive: true });
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const selector of [".volume-snapshot-drawer h2", ".volume-snapshot-body label"]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts).toContainEqual(expect.objectContaining({ familyName: "Inter Variable", isCustomFont: true }));
      }
      await session.detach();
    }
    await page.screenshot({ path: evidenceDirectory ? join(evidenceDirectory, filename) : testInfo.outputPath(filename) });

    await page.keyboard.press("Tab");
    await expect(button(drawer(page), "Cancel")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(submit(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(drawer(page)).toHaveCount(0);
    await expect(entry(page)).toBeFocused();

    await entry(page).press("Enter");
    await button(drawer(page), "Cancel").click();
    await expect(entry(page)).toBeFocused();

    await entry(page).press("Enter");
    await field(page, "Name").fill("discard-on-reload");
    expect(await intents(page)).toEqual([]);
    await page.reload();
    await expect(entry(page)).toBeVisible();
    await expect(drawer(page)).toHaveCount(0);
    expect(await intents(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("S14 preserves a rejected draft and only emits an explicit, scoped create intent", async ({ page }) => {
  const requests = await mount(page, "?alternate&conflict");
  await entry(page).click();
  await expect(field(page, "Volume")).toHaveValue("archive-data");
  await expect(field(page, "Location")).toHaveValue("recovery-2 · archive-pool");
  await expect(field(page, "Name")).toHaveValue("before-restore");

  await field(page, "Name").fill(" ");
  await expect(submit(page)).toBeDisabled();
  await field(page, "Name").press("Enter");
  await field(page, "Name").fill("a".repeat(64));
  await expect(field(page, "Name")).toHaveAttribute("aria-invalid", "true");
  await expect(submit(page)).toBeDisabled();
  expect(await intents(page)).toEqual([]);

  await field(page, "Name").fill("nightly-archive");
  await field(page, "Name").press("Enter");
  await expect(drawer(page).getByRole("alert")).toContainText("snapshot-409");
  await expect(field(page, "Name")).toHaveValue("nightly-archive");
  await field(page, "Name").fill("nightly-archive-2");
  await submit(page).click();
  await expect(button(drawer(page), "Taking snapshot…")).toBeDisabled();
  await expect(field(page, "Name")).toHaveJSProperty("readOnly", true);
  await field(page, "Name").press("Enter");
  expect(await intents(page)).toEqual(["nightly-archive", "nightly-archive-2"].map(name => ({
    project: "project-recovery", volume: "volume-archive", idempotency_key: `snapshot-volume-archive-${name}`, body: { name },
  })));
  await button(drawer(page), "Close volume snapshot").click();
  await expect(entry(page)).toBeFocused();
  expect(requests).toEqual([]);
});

test("S14 respects viewer access and permission loss after rejection", async ({ page }) => {
  const requests = await mount(page, "?viewer");
  await expect(page.getByRole("heading", { name: /train-data/ })).toBeVisible();
  await expect(entry(page)).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);
  expect(await intents(page)).toEqual([]);

  await page.goto(path + "?deny");
  await entry(page).click();
  await field(page, "Name").fill("keep-this-draft");
  await submit(page).click();
  await expect(drawer(page).getByRole("alert")).toContainText("snapshot-403");
  await expect(field(page, "Name")).toHaveValue("keep-this-draft");
  await expect(field(page, "Name")).toHaveJSProperty("readOnly", true);
  await expect(submit(page)).toBeDisabled();
  await field(page, "Name").press("Enter");
  await button(drawer(page), "Cancel").click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toHaveCount(0);
  expect(await intents(page)).toHaveLength(1);
  expect(requests).toEqual([]);
});
