// Exercises the C12 → C15 view, scoped chart interactions and independent read states.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-orb-observability/";
const view = page => page.getByRole("region", { name: "Observability", exact: true });
const entry = page => page.getByRole("button", { name: "Observability", exact: true });
const titles = ["CPU utilization", "Memory used", "Disk throughput", "Network traffic"];
const scope = { project: "project-ml", orb: "orb-dev" };
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orb-observability.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c15",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = { styles, css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text };
});

async function open(page, query = "") {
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
      <title>C15 Observability fixture</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css">
      <script defer src="${path}fixture.js"></script></head><body><div id="fixture"></div></body></html>` });
    return route.continue();
  });
  await page.goto(path + query);
  await expect(view(page)).toHaveCount(0);
  await entry(page).press("Enter");
  await expect(view(page)).toBeVisible();
  await expect(entry(page)).toHaveAttribute("aria-current", "page");
  await expect(entry(page)).toBeFocused();
  return { intents, requests };
}

for (const [mode, width, theme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["narrow", 320, "light"]]) {
  test(`C15 renders its controls and charts from the Orb tab (${mode})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { intents, requests } = await open(page);
    const panel = view(page);
    await expect(page.getByRole("heading", { name: "dev-1" })).toBeVisible();
    await expect(panel.getByRole("button", { name: "1 day", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(panel).toContainText("17 Dec 2026, 18:51 – 18 Dec 2026, 18:51 (UTC+7)");
    await expect(panel.getByRole("switch", { name: "Auto-refresh: 1 min" })).toBeChecked();
    await expect(panel.getByRole("button", { name: "Metrics CPU, memory, disk, net" })).toBeVisible();
    for (const [label, value] of [["Aggregation", "Mean"], ["Alignment", "1 minute"], ["Chart", "Line"]]) {
      await expect(panel.getByRole("combobox", { name: label })).toHaveText(value);
    }
    for (const title of titles) await expect(panel.getByRole("img", { name: `${title} chart` })).toBeVisible();
    for (const text of ["Mean · % of 2 vCPU", "Mean · % of 4 GiB", "Rate · sum by device · MiB/s",
      "Rate · Mbit/s", "Alert: 80%", "dev-1 · mean", "read · vda", "sent · eth0"]) {
      await expect(panel.getByText(text, { exact: false }).first()).toBeVisible();
    }
    const cpu = panel.getByRole("region", { name: titles[0] });
    const memory = panel.getByRole("region", { name: titles[1] });
    await expect(cpu).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const [first, second] = await Promise.all([cpu.boundingBox(), memory.boundingBox()]);
    if (width === 320) expect(second.y).toBeGreaterThan(first.y);
    else expect(second.y).toBe(first.y);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    const plot = cpu.getByRole("img");
    await plot.press("ArrowRight");
    await expect(cpu.getByRole("status")).toContainText("dev-1 · mean:");
    await plot.press("Escape");
    await expect(cpu.getByRole("status")).toBeEmpty();
    await cpu.getByRole("button", { name: "Expand CPU utilization" }).press("Enter");
    await expect(page.getByRole("dialog", { name: "CPU utilization" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(cpu.getByRole("button", { name: "Expand CPU utilization" })).toBeFocused();

    if (env.C15_EVIDENCE) {
      await mkdir(env.C15_EVIDENCE, { recursive: true });
      await page.evaluate(() => globalThis.document.fonts.ready);
      const devtools = await page.context().newCDPSession(page);
      await devtools.send("DOM.enable");
      await devtools.send("CSS.enable");
      const { root } = await devtools.send("DOM.getDocument");
      const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".orb-observability-card h2" });
      const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBe(true);
      if (width !== 320) {
        const { width: chartWidth, height: chartHeight } = await plot.boundingBox();
        await plot.hover({ position: { x: chartWidth * .625, y: chartHeight / 2 } });
      }
      await page.screenshot({ path: join(env.C15_EVIDENCE, `C15-${mode}.png`), fullPage: true });
    }

    await page.reload();
    await expect(panel).toBeVisible();
    expect(intents).toEqual([["observability", scope]]);
    expect(requests).toEqual([]);
    await page.getByRole("button", { name: "Details", exact: true }).press("Enter");
    await expect(panel).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
    await expect.poll(() => intents.at(-1)).toEqual(["details", scope]);
  });
}

test("C15 changes the scoped window and chart controls and hands off chart actions", async ({ page }) => {
  const { intents, requests } = await open(page);
  const panel = view(page);
  await panel.getByRole("button", { name: "6 hours", exact: true }).press("Enter");
  await expect(panel.getByRole("button", { name: "6 hours", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(panel).toContainText("18 Dec 2026, 12:51 – 18 Dec 2026, 18:51");
  await panel.getByRole("button", { name: "Custom", exact: true }).click();
  await expect(page.getByRole("group", { name: "Custom range", exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Start", exact: true })).toHaveValue("18 Dec 2026 12:51");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(page.getByRole("group", { name: "Custom range", exact: true })).toHaveCount(0);
  await expect.poll(() => intents.at(-1)).toEqual(["custom", { target: scope, window: {
    start: "2026-12-18T05:51:00.000Z", end: "2026-12-18T11:51:00Z",
  } }]);
  await panel.getByRole("switch").click();
  await expect(panel.getByRole("switch", { name: "Auto-refresh: Off" })).not.toBeChecked();
  await panel.getByRole("button", { name: "Refresh metrics" }).click();
  await expect.poll(() => intents.at(-1)).toEqual(["refresh", { target: scope }]);

  for (const [label, option] of [["Aggregation", "Max"], ["Alignment", "5 minutes"], ["Chart", "Area"]]) {
    await panel.getByRole("combobox", { name: label }).press("Enter");
    await page.getByRole("option", { name: option, exact: true }).click();
    await expect(panel.getByRole("combobox", { name: label })).toHaveText(option);
  }
  await expect(panel).toContainText("Max · % of 2 vCPU");
  const cpu = panel.getByRole("region", { name: "CPU utilization" });
  const plot = cpu.getByRole("img");
  await plot.hover();
  await expect(cpu.getByRole("status")).toContainText("dev-1 · max:");
  const box = await plot.boundingBox();
  await page.mouse.move(box.x + box.width * .2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .8, box.y + box.height / 2);
  await page.mouse.up();
  await expect(panel.getByRole("button", { name: "Custom", exact: true })).toHaveAttribute("aria-pressed", "true");

  await panel.getByRole("button", { name: "CPU utilization options" }).press("Enter");
  await expect(page.getByRole("menuitem", { name: "Create alert from chart" })).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("menuitem", { name: "Download CSV" }).click();
  await expect.poll(() => intents.at(-1)).toEqual(["csv", expect.objectContaining({
    target: scope, metric: "cpu", queries: [{
      project: scope.project,
      body: expect.objectContaining({ metric: "orb.cpu.utilization", filter: { resource_ids: [scope.orb] },
        aggregation: "max", alignment_period_s: 300 }),
    }],
  })]);

  await panel.getByRole("button", { name: "Metrics CPU, memory, disk, net" }).press("Enter");
  await page.getByRole("menuitemcheckbox", { name: "Memory used" }).press("Enter");
  await page.keyboard.press("Escape");
  await expect(panel.getByRole("region", { name: "Memory used" })).toHaveCount(0);
  await panel.getByRole("button", { name: "Open in Metrics explorer" }).click();
  await expect.poll(() => intents.at(-1)).toEqual(["explore", {
    target: scope, settings: expect.objectContaining({ preset: "custom", metrics: ["cpu", "disk", "network"] }),
  }]);
  expect(requests).toEqual([]);
});

test("C15 isolates stale, loading, empty and failed reads and retries only the affected chart", async ({ page }) => {
  const { intents, requests } = await open(page, "?partial");
  const panel = view(page);
  await expect(panel.getByText("Metrics are out of date.")).toBeVisible();
  await expect(panel.getByRole("img", { name: "CPU utilization chart" })).toBeVisible();
  await expect(panel.getByText("Loading memory used…")).toBeVisible();
  await expect(panel.getByText("No data in this range.")).toBeVisible();
  const disk = panel.getByRole("region", { name: "Disk throughput" });
  await expect(disk.getByRole("alert")).toContainText("c15-disk");
  await disk.getByRole("button", { name: "Retry" }).press("Enter");
  await expect(disk.getByRole("img")).toBeVisible();
  await expect.poll(() => intents.at(-1)).toEqual(["refresh", { target: scope, metric: "disk" }]);
  expect(requests).toEqual([]);
});

test("C15 follows alternate Orb values, timezone and available actions", async ({ page }) => {
  const { intents, requests } = await open(page, "?alternate&restricted");
  const panel = view(page);
  await expect(page.getByRole("heading", { name: "archive-2" })).toBeVisible();
  for (const text of ["Mean · % of 8 vCPU", "Mean · % of 16 GiB", "Alert: 65%", "read · vdb", "archive-2 · used", "(UTC)"]) {
    await expect(panel.getByText(text, { exact: false }).first()).toBeVisible();
  }
  await expect(panel.getByRole("button", { name: "Refresh metrics" })).toBeDisabled();
  await expect(panel.getByRole("button", { name: "Open in Metrics explorer" })).toBeDisabled();
  await expect(panel.getByRole("combobox", { name: "Aggregation" })).toBeDisabled();
  await expect(panel.getByRole("switch")).toBeDisabled();
  await expect.poll(() => intents).toEqual([["observability", { project: "project-ops", orb: "orb-archive" }]]);
  expect(requests).toEqual([]);
});
