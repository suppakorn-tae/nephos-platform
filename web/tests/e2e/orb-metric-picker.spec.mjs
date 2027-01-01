// Exercises the C16 picker over C15 and records chart selection intents without network access.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-orb-metric-picker/";
const scope = { project: "project-ml", orb: "orb-dev" };
const selected = ["CPU utilization", "Memory used", "Disk throughput", "Network traffic"];
const titles = [...selected.slice(0, 3), "Disk IOPS", selected[3], "Network packets", "Uptime"];
const picker = page => page.getByRole("group", { name: "Pick metrics", exact: true });
const trigger = page => page.getByRole("button", { name: /^Metrics / });
const search = page => picker(page).getByRole("searchbox", { name: "Find a metric" });
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orb-observability.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c16",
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
      <title>C16 Pick metrics fixture</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css">
      <script defer src="${path}fixture.js"></script></head><body><div id="fixture"></div></body></html>` });
    return route.continue();
  });
  await page.goto(`${path}?tab=observability&c16${flags}`);
  return { intents, requests };
}

for (const [width, theme] of [[1440, "light"], [1440, "dark"], [320, "light"], [320, "dark"]]) {
  test(`C16 shows the anchored picker and preserves C15 charts (${theme}, ${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { intents, requests } = await open(page);
    await expect(picker(page)).toBeHidden();
    await trigger(page).press("Enter");
    await expect(search(page)).toBeFocused();
    await expect(picker(page).getByRole("checkbox")).toHaveCount(titles.length);
    const renderedTitles = await picker(page).getByRole("checkbox").evaluateAll(controls =>
      controls.map(control => control.labels[0].textContent));
    expect(renderedTitles).toEqual(titles);
    for (const title of titles) {
      await expect(picker(page).getByRole("checkbox", { name: title }))
        .toHaveAttribute("aria-checked", String(selected.includes(title)));
    }
    for (const title of selected) await expect(page.getByRole("img", { name: `${title} chart` })).toBeVisible();
    await expect(picker(page)).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const [button, panel] = await Promise.all([trigger(page).boundingBox(), picker(page).boundingBox()]);
    if (width === 1440) {
      expect(panel.width).toBe(320);
      expect(Math.abs(panel.x - button.x)).toBeLessThanOrEqual(1);
      expect(panel.y - (button.y + button.height)).toBeCloseTo(3, 0);
    }
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    await expect(picker(page).getByRole("button", { name: "Done" })).toBeInViewport();

    if (env.C16_EVIDENCE) {
      await mkdir(env.C16_EVIDENCE, { recursive: true });
      await page.evaluate(() => globalThis.document.fonts.ready);
      const devtools = await page.context().newCDPSession(page);
      await devtools.send("DOM.enable");
      await devtools.send("CSS.enable");
      const { root } = await devtools.send("DOM.getDocument");
      const { nodeId } = await devtools.send("DOM.querySelector", {
        nodeId: root.nodeId, selector: ".orb-metric-picker-option label",
      });
      const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBe(true);
      if (width === 1440) {
        const plot = page.getByRole("img", { name: "CPU utilization chart" });
        const { width: chartWidth, height: chartHeight } = await plot.boundingBox();
        await plot.hover({ position: { x: chartWidth * .625, y: chartHeight / 2 } });
      }
      await page.screenshot({ path: join(env.C16_EVIDENCE, `C16-${theme}-${width}.png`), fullPage: true });
    }
    await picker(page).getByRole("button", { name: "Done" }).press("Enter");
    await expect(picker(page)).toBeHidden();
    await expect(trigger(page)).toBeFocused();
    expect(intents).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C16 filters metric titles and names, toggles charts and resets search on dismissal", async ({ page }) => {
  const { intents, requests } = await open(page);
  await trigger(page).click();
  await search(page).fill("missing");
  await expect(picker(page).getByRole("status")).toHaveText("No matching metrics.");
  await search(page).fill("  ORB.DISK.IOPS  ");
  const iops = picker(page).getByRole("checkbox", { name: "Disk IOPS" });
  await expect(picker(page).getByRole("checkbox")).toHaveCount(1);
  await search(page).press("Tab");
  await expect(iops).toBeFocused();
  await iops.press("Space");
  await expect(iops).toBeChecked();
  await expect(page.getByRole("img", { name: "Disk IOPS chart" })).toBeVisible();
  await expect.poll(() => intents.at(-1)).toEqual(["change", {
    target: scope, change: { metrics: ["cpu", "memory", "disk", "network", "diskIops"] },
  }]);

  await page.keyboard.press("Escape");
  await expect(picker(page)).toBeHidden();
  await expect(trigger(page)).toBeFocused();
  await trigger(page).click();
  await expect(search(page)).toHaveValue("");
  await expect(iops).toBeChecked();
  await picker(page).getByText("Memory used", { exact: true }).click();
  await expect(picker(page).getByRole("checkbox", { name: "Memory used" })).not.toBeChecked();
  await expect(page.getByRole("region", { name: "Memory used" })).toHaveCount(0);
  await page.getByRole("heading", { name: "dev-1" }).click();
  await expect(picker(page)).toBeHidden();
  expect(requests).toEqual([]);
});

test("C16 follows supplied descriptors and handles an empty catalog and unavailable controls", async ({ page }) => {
  const { intents, requests } = await open(page, "&alternate");
  await expect(page.getByRole("heading", { name: "archive-2" })).toBeVisible();
  await trigger(page).click();
  await expect(picker(page).getByRole("checkbox", { name: "Storage operations per second" })).toBeVisible();
  await expect(picker(page).getByRole("checkbox", { name: /uptime/i })).toHaveCount(0);
  await page.goto(`${path}?tab=observability&c16&empty-catalog`);
  await trigger(page).click();
  await expect(picker(page).getByRole("status")).toHaveText("No Orb metrics available.");
  await expect(page.getByRole("img", { name: "CPU utilization chart" })).toBeVisible();
  await page.goto(`${path}?tab=observability&c16&restricted`);
  await expect(trigger(page)).toBeDisabled();
  await expect(picker(page)).toBeHidden();
  expect(intents).toEqual([]);
  expect(requests).toEqual([]);
});
