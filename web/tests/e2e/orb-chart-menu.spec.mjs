// Exercises C18 from the selected Orb chart with owner-supplied commands.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-orb-chart-menu/";
const labels = ["View in Metrics explorer", "Create alert from chart", "Download CSV", "Download PNG", "Hide chart"];
const trigger = (page, chart = "CPU utilization") => page.getByRole("button", { name: `${chart} options`, exact: true });
const menu = page => page.getByRole("menu");
const item = (page, name) => menu(page).getByRole("menuitem", { name, exact: true });
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orb-observability.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c18",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = { styles, css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text };
});

async function open(page, flags = "") {
  const intents = [];
  const requests = [];
  await page.exposeFunction("c15Intent", (action, input) => intents.push([action, input]));
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path + "fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === path + "fixture.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>C18 chart menu fixture</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css">
      <script defer src="${path}fixture.js"></script></head><body><div id="fixture"></div></body></html>` });
    return route.continue();
  });
  await page.goto(`${path}?tab=observability&c18${flags}`);
  return { intents, requests };
}

for (const width of [1440, 320]) {
  for (const theme of ["light", "dark"]) {
    test(`C18 opens and returns focus in ${theme} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      const { intents, requests } = await open(page);
      const chartTrigger = trigger(page);
      const separator = menu(page).getByRole("separator");
      const explorer = item(page, labels[0]);
      const createAlert = item(page, labels[1]);
      await expect(menu(page)).toBeHidden();
      await expect(chartTrigger).toBeVisible();
      await expect(chartTrigger).toBeEnabled();
      await chartTrigger.press("Enter");
      // Radix mounts the menu offscreen while calculating its placement.
      await expect(separator).toBeInViewport();
      await expect(separator).toBeVisible();
      await expect(menu(page).getByRole("menuitem")).toHaveText(labels);
      await expect(explorer).toBeVisible();
      await expect(explorer).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(createAlert).toBeVisible();
      await expect(createAlert).toBeFocused();
      await expect(menu(page)).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");

      // The Radix modal hides the app root from the a11y tree while open — query the trigger by attribute.
      const [button, popup] = await Promise.all([page.locator('button[aria-label="CPU utilization options"]').boundingBox(), menu(page).boundingBox()]);
      expect(popup.x).toBeGreaterThanOrEqual(8);
      expect(popup.x + popup.width).toBeLessThanOrEqual(width - 8);
      expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
      if (width === 1440) {
        // The reference puts a 224px menu under the chart's top-right controls.
        expect(popup.width).toBe(224);
        expect(popup.y - button.y - button.height).toBeCloseTo(4, 0);
        expect(popup.x + popup.width).toBeCloseTo(button.x + button.width, 0);
      }
      if (env.C18_EVIDENCE) {
        await mkdir(env.C18_EVIDENCE, { recursive: true });
        await page.evaluate(() => globalThis.document.fonts.ready);
        const devtools = await page.context().newCDPSession(page);
        await devtools.send("DOM.enable");
        await devtools.send("CSS.enable");
        const { root } = await devtools.send("DOM.getDocument");
        const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector: '[role="menuitem"]' });
        const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBe(true);
        await page.screenshot({ path: join(env.C18_EVIDENCE, `C18-${theme}-${width}.png`) });
      }
      await page.keyboard.press("Escape");
      await expect(menu(page)).toBeHidden();
      await expect(chartTrigger).toBeVisible();
      await expect(chartTrigger).toBeFocused();
      expect(intents).toEqual([]);
      expect(requests).toEqual([]);
    });
  }
}

test("C18 emits the active chart context only on selection and closes on reload", async ({ page }) => {
  const { intents, requests } = await open(page);
  for (const [label, intent] of [
    [labels[0], "explore-chart"], [labels[1], "open-alert-editor"], [labels[2], "csv"], [labels[3], "png"],
  ]) {
    await trigger(page).click();
    await item(page, label).click();
    await expect(menu(page)).toBeHidden();
    await expect(trigger(page)).toBeFocused();
    await expect.poll(() => intents.at(-1)).toEqual([intent, expect.objectContaining({
      target: { project: "project-ml", orb: "orb-dev" },
      metric: "cpu",
      queries: [{ project: "project-ml", body: {
        metric: "orb.cpu.utilization", filter: { resource_ids: ["orb-dev"] },
        start: "2026-12-17T11:51:00.000Z", end: "2026-12-18T11:51:00Z",
        alignment_period_s: 60, aggregation: "mean",
      } }],
    })]);
  }
  await trigger(page).press("Enter");
  await expect(menu(page)).toBeVisible();
  await page.reload();
  await expect(trigger(page)).toBeVisible();
  await expect(menu(page)).toBeHidden();
  expect(intents).toHaveLength(4);
  expect(requests).toEqual([]);
});

test("C18 uses the alternate Orb and skips the unavailable viewer command", async ({ page }) => {
  const { intents, requests } = await open(page, "&alternate&viewer");
  const disk = trigger(page, "Disk throughput");
  const explorer = item(page, labels[0]);
  const csv = item(page, labels[2]);
  await expect(disk).toBeVisible();
  await expect(disk).toBeEnabled();
  await disk.press("Enter");
  await expect(explorer).toBeInViewport();
  await expect(explorer).toBeVisible();
  await expect(explorer).toBeFocused();
  await expect(item(page, labels[1])).toBeDisabled();
  await page.keyboard.press("ArrowDown");
  await expect(csv).toBeVisible();
  await expect(csv).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(menu(page)).toBeHidden();
  await expect(disk).toBeVisible();
  await expect(disk).toBeFocused();
  await expect.poll(() => intents[0]).toEqual(["csv", expect.objectContaining({
    target: { project: "project-ops", orb: "orb-archive" }, metric: "disk",
    queries: [expect.objectContaining({ body: expect.objectContaining({
      metric: "orb.disk.throughput", filter: { resource_ids: ["orb-archive"] }, group_by: ["device"],
    }) })],
  })]);

  await disk.press("Enter");
  await item(page, "Hide chart").click();
  await expect(disk).toBeHidden();
  await expect(page.getByRole("button", { name: "Metrics CPU, memory, net", exact: true })).toBeFocused();
  await expect.poll(() => intents[1]).toEqual(["change", {
    target: { project: "project-ops", orb: "orb-archive" }, change: { metrics: ["cpu", "memory", "network"] },
  }]);
  expect(requests).toEqual([]);
});
