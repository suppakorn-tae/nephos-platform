// Exercise Metrics explorer states through the shared dashboard shell.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-o1/";
const output = new URL("../../out/", import.meta.url);
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("index.html", output), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/metrics-explorer.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-o1",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

async function mount(page, search = "") {
  const actions = [];
  const requests = [];
  await page.exposeFunction("observeExplorer", action => actions.push(action));
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });
  await page.route("**/api/**", route => route.abort());
  // Serve the export's exact styles and local assets through browser interception.
  await page.route(/\/(?:_next\/static\/.*\.css|fonts\/[^/]+\.woff2|nephos\.svg)$/, route =>
    route.fulfill({ path: fileURLToPath(new URL(`.${new URL(route.request().url()).pathname}`, output)) }));
  await page.route(`**${path}fixture.js`, route => route.fulfill({ contentType: "text/javascript", body: assets.js }));
  await page.route(`**${path}fixture.css`, route => route.fulfill({ contentType: "text/css", body: assets.css }));
  await page.route(url => url.pathname === path, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>O1 Metrics explorer</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"><script defer src="${path}fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>`,
  }));
  await page.goto(path + search);
  return { actions, requests };
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const entry = page => button(page, "Open metrics explorer");
const heading = page => page.getByRole("heading", { name: "Metrics explorer", exact: true });
const controls = page => page.getByRole("region", { name: "Query controls" });
const chart = page => page.getByRole("region", { name: "Orb · CPU utilization" });

for (const [theme, width] of [["light", 1440], ["dark", 1440], ["light", 320]]) {
  test(`O1 ${theme} ${width} renders the explorer from Monitoring`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { actions, requests } = await mount(page);

    await entry(page).press("Enter");
    await expect(heading(page)).toBeFocused();
    await page.reload();
    await expect(entry(page)).toBeVisible();
    expect(actions).toEqual([]);
    expect(requests).toEqual([]);
    await entry(page).press("Enter");
    await expect(heading(page)).toBeFocused();
    await expect(page.getByRole("tab", { name: "Builder" })).toHaveAttribute("aria-selected", "true");
    for (const name of ["Metric", "Aggregation", "Alignment period"]) {
      await expect(page.getByRole("combobox", { name, exact: true })).toBeVisible();
    }
    await expect(button(page, "Group by")).toBeVisible();
    await expect(page.getByRole("spinbutton", { name: "Threshold line optional" })).toHaveValue("80");
    await expect(button(page, "7 days")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(/18 Dec 2026, 18:51 \(GMT\+7\)/)).toBeVisible();
    await expect(page.getByRole("switch", { name: "Auto-refresh: 1 min" })).toBeChecked();
    await expect(button(page, "Save to dashboard")).toBeEnabled();
    await expect(button(page, "Create alert")).toBeEnabled();
    await expect(page.getByRole("heading", { name: "Series (5)" })).toBeVisible();
    await expect(page.getByRole("row", { name: /db-1/ })).toContainText("Unknown");
    await expect(controls(page)).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");

    const builder = await controls(page).boundingBox();
    const plot = await chart(page).boundingBox();
    if (width === 1440) {
      expect(plot.x).toBeGreaterThan(builder.x + builder.width);
      expect(Math.abs(plot.y - builder.y)).toBeLessThan(2);
    } else {
      expect(plot.y).toBeGreaterThan(builder.y + builder.height);
      expect(plot.x).toBe(builder.x);
    }
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
    if (width === 1440) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".metrics-explorer h1" });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.isCustomFont && font.familyName.includes("Inter"))).toBe(true);
      await cdp.detach();
    }
    await page.screenshot({ fullPage: true, path: testInfo.outputPath(`U37-O1-${theme}-${width}.png`) });

    const plotControl = page.getByRole("group", { name: /^Metric plot/ });
    await plotControl.press("ArrowRight");
    await expect(plotControl).toBeFocused();
    await expect(chart(page).getByRole("status")).toContainText("train-3");
    await page.getByRole("checkbox", { name: "Show series train-3" }).press("Space");
    await expect(page.getByRole("checkbox", { name: "Show series train-3" })).not.toBeChecked();
    await button(page, "Bar").press("Enter");
    await expect(button(page, "Bar")).toHaveAttribute("aria-pressed", "true");
    await button(page.getByRole("navigation", { name: "Breadcrumb" }), "Monitoring").press("Enter");
    await expect(entry(page)).toBeFocused();
    await expect.poll(() => actions.map(action => action.type)).toEqual(["monitoring"]);
    await page.reload();
    await expect(entry(page)).toBeVisible();
    expect(actions.map(action => action.type)).toEqual(["monitoring"]);
    expect(requests).toEqual([]);
  });

  test(`U37-O3 ${theme} ${width} positions searchable grouping choices over the Builder`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { actions, requests } = await mount(page);
    await entry(page).press("Enter");
    const trigger = button(page, "Group by");
    const panel = page.getByRole("group", { name: "Group by", exact: true });
    const search = panel.getByRole("searchbox", { name: "Find a label" });
    await expect(trigger).toHaveText("Orb");
    await trigger.press("Enter");
    await expect(search).toBeFocused();
    await expect(button(panel, "Orb")).toHaveAttribute("aria-pressed", "true");
    for (const label of ["Node", "Image", "Device (disk)", "Interface", "None"]) {
      await expect(button(panel, label)).toBeVisible();
    }
    await expect(panel).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const triggerBox = await trigger.boundingBox();
    const panelBox = await panel.boundingBox();
    expect(panelBox.x).toBeGreaterThanOrEqual(0);
    expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(width);
    expect(panelBox.y).toBeGreaterThanOrEqual(0);
    expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(900);
    if (width === 1440) {
      expect(Math.abs(panelBox.x - triggerBox.x)).toBeLessThan(2);
      const gap = panelBox.y - triggerBox.y - triggerBox.height;
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThanOrEqual(6);
    }
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
    await page.screenshot({ path: testInfo.outputPath(`U37-O3-${theme}-${width}.png`) });

    await search.fill("unused label");
    await expect(panel.getByRole("status")).toHaveText("No matching labels.");
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(trigger).toBeFocused();
    await trigger.press("Space");
    await expect(search).toHaveValue("");
    await search.fill("node");
    await page.keyboard.press("Tab");
    await expect(button(panel, "Node")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(panel).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveText("Node");
    await expect.poll(() => actions).toEqual([{
      type: "query-change",
      query: {
        metric: "orb.cpu.utilization", start: "2026-12-11T11:51:00Z", end: "2026-12-18T11:51:00Z",
        aggregation: "mean", group_by: ["node"], alignment_period_s: 300, aligner: "mean",
      },
    }]);
    await trigger.press("Enter");
    await page.reload();
    await expect(entry(page)).toBeVisible();
    await entry(page).press("Enter");
    await expect(trigger).toHaveText("Orb");
    await expect(panel).toBeHidden();
    expect(actions).toHaveLength(1);
    expect(requests).toEqual([]);
  });
}

test("U37-O3 uses the viewer's metric labels and the owner's per-action permission", async ({ page }) => {
  const { actions, requests } = await mount(page, "?viewer");
  await entry(page).press("Enter");
  await expect(button(page, "Save to dashboard")).toBeDisabled();
  const trigger = button(page, "Group by");
  const panel = page.getByRole("group", { name: "Group by", exact: true });
  await expect(trigger).toHaveText("Disk attachment");
  await trigger.press("Enter");
  await expect(button(panel, "Disk attachment")).toHaveAttribute("aria-pressed", "true");
  await expect(button(panel, "Node")).toHaveCount(0);
  await button(panel, "None").click();
  await expect(trigger).toHaveText("None");
  await expect.poll(() => actions).toMatchObject([{ type: "query-change", query: { metric: "volume.disk.ops" } }]);
  expect(actions[0].query.group_by).toBeUndefined();

  await page.goto(path + "?no-query");
  await entry(page).press("Enter");
  await expect(trigger).toBeDisabled();
  await trigger.press("Enter");
  await expect(panel).toBeHidden();
  expect(actions).toHaveLength(1);
  expect(requests).toEqual([]);
});

test("O1 keeps failed panel recovery and member actions independent", async ({ page }) => {
  const { actions, requests } = await mount(page);
  await entry(page).press("Enter");
  await button(page, "Refresh metrics").press("Enter");
  await expect(chart(page).getByText("Refreshing… Showing previous results.")).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("metrics-42");
  await expect(page.getByRole("group", { name: /^Metric plot/ })).toBeVisible();
  await button(page, "Retry").press("Enter");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await button(page, "Save to dashboard").press("Enter");
  await expect.poll(() => actions).toMatchObject([
    { type: "refresh" }, { type: "retry", panel: "series" },
    { type: "save-dashboard", query: { metric: "orb.cpu.utilization", group_by: ["resource"] } },
  ]);
  expect(requests).toEqual([]);
});

test("O1 follows a different scope, range, metric and permissions and preserves a dirty query", async ({ page }) => {
  const { actions, requests } = await mount(page, "?viewer");
  await entry(page).press("Enter");
  await expect(page.getByText("project = Orion", { exact: true })).toBeVisible();
  await expect(button(page, "6 hours")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("combobox", { name: "Metric", exact: true })).toHaveText("Volume · Disk operations");
  await expect(page.getByRole("row", { name: /archive-east/ })).toContainText("145 ops/s");
  await expect(button(page, "Save to dashboard")).toBeDisabled();
  await expect(button(page, "Create alert")).toBeDisabled();
  await button(page, "Save to dashboard").press("Enter");
  expect(actions).toEqual([]);

  const builder = page.getByRole("tab", { name: "Builder" });
  const query = page.getByRole("tab", { name: "Query" });
  await builder.press("ArrowRight");
  await expect(query).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(query).toHaveAttribute("aria-selected", "true");
  const editor = page.getByRole("textbox", { name: "Metric query" });
  await expect(editor).toHaveValue(/volume.disk.ops/);
  await editor.fill("invalid");
  await expect(button(page, "Run")).toBeDisabled();
  await query.press("ArrowLeft");
  await expect(builder).toBeFocused();
  await page.keyboard.press("Enter");
  const confirmation = page.getByRole("alertdialog", { name: "Leave without saving?" });
  await expect(confirmation).toBeVisible();
  await button(confirmation, "Keep editing").press("Enter");
  await expect(editor).toHaveValue("invalid");
  await editor.fill('{"metric":"orb.memory.used"}');
  await button(page, "Run").press("Enter");
  await expect(builder).toBeFocused();
  await expect(page.getByRole("combobox", { name: "Metric", exact: true })).toHaveText("Orb · Memory used");
  await expect.poll(() => actions.map(action => action.type)).toEqual(["run"]);
  expect(requests).toEqual([]);
});

for (const [theme, width] of [["light", 1440], ["dark", 1440], ["light", 320], ["dark", 390], ["light", 768], ["light", 1024]]) {
  test(`U37-O4 ${theme} ${width} recovers from the observed empty result`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { actions, requests } = await mount(page, "?empty");
    await entry(page).press("Enter");
    await expect(heading(page)).toBeFocused();
    const result = page.getByRole("region", { name: "Orb · Disk IOPS" });
    const clear = button(result, "Clear filter");
    await expect(clear).toHaveCount(0);
    await button(page, "Refresh metrics").press("Enter");
    await expect(result.getByText("No data for this filter")).toBeVisible();
    await expect(result.getByRole("status")).toHaveText("No samples in ml matched node = atlas in the queried time range.");
    await expect(page.getByRole("group", { name: /^Metric plot/ })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /^Series/ })).toHaveCount(0);
    await expect(page.getByRole("combobox", { name: "Metric", exact: true })).toHaveText("Orb · Disk IOPS");
    await expect(button(page, "Remove filter node = atlas")).toBeVisible();
    await expect(button(page, "7 days")).toHaveAttribute("aria-pressed", "true");
    await expect(button(page, "Save to dashboard")).toBeEnabled();
    await expect(button(page, "Create alert")).toBeEnabled();
    await expect(result).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const builder = await controls(page).boundingBox();
    const panel = await result.boundingBox();
    if (width >= 1024) {
      expect(panel.x).toBeGreaterThan(builder.x + builder.width);
      expect(panel.y).toBe(builder.y);
    } else {
      expect(panel.x).toBe(builder.x);
      expect(panel.y).toBeGreaterThan(builder.y + builder.height);
    }
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
    if (width === 1440) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".metrics-explorer-empty .read-state-title" });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.isCustomFont && font.familyName.includes("Inter"))).toBe(true);
      await cdp.detach();
    }
    await page.screenshot({ fullPage: true, path: testInfo.outputPath(`U37-O4-${theme}-${width}.png`) });

    await page.getByRole("spinbutton", { name: "Threshold line optional" }).press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(clear).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(clear).toHaveCount(0);
    await expect(button(page, "+ Add filter")).toBeFocused();
    await expect(page.getByRole("group", { name: /^Metric plot/ })).toBeVisible();
    await button(page.getByRole("navigation", { name: "Breadcrumb" }), "Monitoring").press("Enter");
    await expect(entry(page)).toBeFocused();
    const expected = [{ type: "refresh" }, { type: "clear-filter", id: "node-atlas" }, { type: "monitoring" }];
    await expect.poll(() => actions).toEqual(expected);
    await page.reload();
    await expect(entry(page)).toBeVisible();
    expect(actions).toEqual(expected);
    expect(requests).toEqual([]);
  });
}

test("U37-O4 uses the second scope and filter and blocks actions when access changes", async ({ page }) => {
  const { actions, requests } = await mount(page, "?empty&viewer");
  await entry(page).press("Enter");
  await button(page, "Refresh metrics").press("Enter");
  const result = page.getByRole("region", { name: "Volume · Disk operations" });
  await expect(result.getByRole("status")).toHaveText("No samples in Orion matched node = north-2 in the queried time range.");
  await expect(button(page, "6 hours")).toHaveAttribute("aria-pressed", "true");
  await expect(button(page, "Save to dashboard")).toBeDisabled();
  await expect(button(page, "Create alert")).toBeDisabled();
  await expect(button(result, "Clear filter")).toBeEnabled();
  await page.reload();
  await expect(entry(page)).toBeVisible();
  await expect.poll(() => actions).toEqual([{ type: "refresh" }]);
  await page.goto(path + "?empty&no-query");
  await entry(page).press("Enter");
  await button(page, "Refresh metrics").press("Enter");
  const clear = button(result, "Clear filter");
  await expect(clear).toBeDisabled();
  await clear.press("Enter");
  await button(page, "Remove filter node = north-2").press("Enter");
  await expect(result.getByText("No data for this filter")).toBeVisible();
  expect(actions).toEqual([{ type: "refresh" }, { type: "refresh" }]);
  expect(requests).toEqual([]);
});
