// U40-O8 browser acceptance from Details and the bell with an isolated fixture owner.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-o8/";
let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/incident.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-o8",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, search = "") {
  const requests = [];
  await page.route("**/*", route => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.method() !== "GET" || pathname === "/api" || pathname.startsWith("/api/")) {
      requests.push([req.method(), pathname]);
      return route.abort();
    }
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>Incident</title>
      ${styles}<link rel="stylesheet" href="${path}incident.css">
      <script defer src="${path}incident.js"></script></head><body><div id="fixture"></div></body></html>` });
    const asset = pathname.slice(path.length);
    if (pathname.startsWith(path) && assets[asset]) return route.fulfill({
      contentType: asset.endsWith(".js") ? "text/javascript" : "text/css", body: assets[asset],
    });
    return route.continue();
  });
  await page.goto(path + search);
  return requests;
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const intents = page => page.evaluate(() => globalThis.o8Intents);
const message = "train-3 CPU above 80% for 15 min";
const chartTitle = "train-3 · CPU utilization";
const title = page => page.getByRole("heading", { level: 1, name: message });

for (const [capture, width, theme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320", 320, "light"]]) {
  test(`O8 opens from Details and returns keyboard focus (${capture})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const requests = await mount(page);
    const entry = button(page, `Details for ${message}`);
    await entry.press("Enter");
    await expect(title(page)).toBeFocused();
    const metrics = button(page, "Open in Metrics explorer");
    const edit = button(page, "Edit policy");
    await page.keyboard.press("Tab");
    await expect(metrics).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(edit).toBeFocused();
    await expect(button(page, "Acknowledge")).toHaveCount(0);
    const summary = page.locator(".o8-panels section").first();
    const chart = page.getByRole("img", { name: "train-3 · CPU utilization chart" });
    const timeline = page.getByRole("table", { name: "Incident timeline" });
    await expect(summary).toContainText("Bell, 4 members");
    await expect(summary).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await expect(timeline.getByRole("row")).toHaveCount(4);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    const [summaryBox, chartBox] = await Promise.all([summary.boundingBox(), page.locator(".o8-panels section").last().boundingBox()]);
    if (width === 320) expect(chartBox.y).toBeGreaterThan(summaryBox.y + summaryBox.height);
    else {
      expect(summaryBox.x).toBe(80);
      expect(chartBox.x - summaryBox.x - summaryBox.width).toBe(16);
      expect(chartBox.y).toBe(summaryBox.y);
      const box = await chart.boundingBox();
      await chart.hover({ position: { x: box.width / 2, y: 24 } });
    }

    await page.evaluate(() => globalThis.document.fonts.ready);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument");
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".o8-panel dt" });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts).toContainEqual(expect.objectContaining({ familyName: "Inter Variable", isCustomFont: true }));
    await cdp.detach();
    await page.screenshot({ fullPage: true, path: testInfo.outputPath(`U40-O8-${capture}.png`) });

    await chart.press("ArrowRight");
    await expect(page.locator(".o8-panels .sr-only[role=status]")).toContainText(/train-3 · mean: \d+%/);
    await expect(timeline.getByRole("columnheader").first()).toHaveText("When (UTC+7) ↓");
    await button(page, "High CPU").press("Enter");
    await button(page, `Expand ${chartTitle}`).press("Enter");
    await button(page, `${chartTitle} options`).press("Enter");
    await edit.press("Enter");
    await metrics.press("Enter");
    expect(await intents(page)).toEqual([
      { kind: "openPolicy", project: "project-ml", incident: "inc-train-3", tab: "incidents", policyId: "policy-high-cpu" },
      { kind: "expandChart", project: "project-ml", incident: "inc-train-3", tab: "incidents" },
      { kind: "openChartMenu", project: "project-ml", incident: "inc-train-3", tab: "incidents" },
      { kind: "editPolicy", project: "project-ml", incident: "inc-train-3", tab: "incidents", policyId: "policy-high-cpu" },
      { kind: "openMetrics", project: "project-ml", incident: "inc-train-3", tab: "incidents",
        resource: { id: "orb-train-3", name: "train-3", type: "orb" } },
    ]);
    await page.reload();
    await expect(title(page)).toBeFocused();
    expect(await intents(page)).toEqual([]);
    await button(page, "Alerts").press("Enter");
    await expect(entry).toBeVisible();
    // Focus restoration belongs to the owner when there is a live opener.
    await entry.press("Enter");
    await button(page, "Alerts").press("Enter");
    await expect(entry).toBeFocused();
    expect(requests).toEqual([]);
  });
}

test("O8 keeps the bell return tab and renders viewer data after a failed read", async ({ page }) => {
  const requests = await mount(page, "?role=viewer&tab=policies&error");
  const entry = button(page, "Open incident from bell");
  await entry.press("Enter");
  await expect(page.getByText("Incident failed to load")).toBeVisible();
  await expect(page.getByText("req-o8")).toBeVisible();
  await button(page, "Retry").press("Enter");
  await expect(page.getByRole("heading", { name: /Archive volume crossed/ })).toBeVisible();
  await expect(page.getByText("archive-volume-9", { exact: true })).toBeVisible();
  await expect(button(page, "Disk space")).toHaveCount(0);
  await expect(page.locator(".o8-panel dd").first()).toHaveText("Disk space");
  await expect(page.getByText("No metric samples")).toBeVisible();
  for (const name of ["Edit policy", "Open in Metrics explorer", "Acknowledge"]) await expect(button(page, name)).toHaveCount(0);
  await button(page, "Alerts").press("Enter");
  await expect(button(page, "Policies")).toHaveAttribute("aria-current", "page");
  await expect(entry).toBeFocused();
  expect(await intents(page)).toEqual([
    { kind: "refresh", project: "project-archive", incident: "inc-volume-9", tab: "policies" },
    { kind: "back", project: "project-archive", incident: "inc-volume-9", tab: "policies" },
  ]);
  expect(requests).toEqual([]);
});

test("O8 emits acknowledgement only on explicit member confirmation", async ({ page }) => {
  const requests = await mount(page, "?role=member");
  await page.getByRole("button", { name: /^Details for Archive volume/ }).press("Enter");
  const acknowledge = button(page, "Acknowledge");
  await acknowledge.press("Enter");
  const dialog = page.getByRole("alertdialog");
  await expect(button(dialog, "Cancel")).toBeFocused();
  expect((await intents(page)).map(action => action.kind)).toEqual(["setAcknowledgementOpen"]);
  await page.reload();
  await expect(dialog).toHaveCount(0);
  expect(await intents(page)).toEqual([]);
  await acknowledge.press("Enter");
  await button(dialog, "Acknowledge").press("Enter");
  await expect(page.getByText("Acknowledged", { exact: true })).toBeVisible();
  expect((await intents(page)).at(-1)).toEqual({
    kind: "acknowledgeIncident", project: "project-archive", incident: "inc-volume-9", tab: "incidents",
  });
  expect(requests).toEqual([]);
});

test("O8 renders the denied state and exits back to the list", async ({ page }) => {
  const requests = await mount(page, "?role=viewer&denied");
  await button(page, "Open incident from bell").press("Enter");
  await expect(page.getByText("You don’t have access")).toBeVisible();
  await expect(page.getByText("You no longer have access to this incident.")).toBeVisible();
  await expect(page.getByText("req-o8-denied")).toBeVisible();
  const exit = button(page, "Back to Alerts");
  await expect(exit).toBeFocused();
  await exit.press("Enter");
  await expect(button(page, "Open incident from bell")).toBeVisible();
  expect(await intents(page)).toEqual([
    { kind: "back", project: "project-archive", incident: "inc-volume-9", tab: "incidents" },
  ]);
  expect(requests).toEqual([]);
});
