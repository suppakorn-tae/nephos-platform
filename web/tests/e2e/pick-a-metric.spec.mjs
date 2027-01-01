// U37-O2 renders the metric picker from the explorer entry and stays render-only.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-o2/";
const output = new URL("../../out/", import.meta.url);
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("index.html", output), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/pick-a-metric.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-o2",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

async function mount(page, query = "") {
  const actions = [];
  const requests = [];
  await page.exposeFunction("observePickAMetric", action => actions.push(action));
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
      <title>O2 Pick a metric</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"><script defer src="${path}fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>`,
  }));
  await page.goto(path + query);
  return { actions, requests };
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const entry = page => button(page, "Pick a metric");
const dialog = page => page.getByRole("dialog", { name: "Pick a metric" });
const search = page => dialog(page).getByRole("searchbox", { name: "Search metrics" });
const activeOnly = page => dialog(page).getByRole("switch", { name: "Active only" });
const group = (page, name) => dialog(page).getByRole("group", { name: new RegExp(name, "i") });
const option = (page, name) => dialog(page).getByRole("button", { name, exact: true });

for (const [theme, width] of [["light", 1440], ["dark", 1440], ["light", 320]]) {
  test(`O2 ${theme} ${width} renders the picker from the explorer entry`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { actions, requests } = await mount(page);

    await entry(page).press("Enter");
    await expect(search(page)).toBeFocused();
    await expect(dialog(page)).toBeVisible();
    // The panel anchors under the opening control, clamped to the viewport.
    const entryBox = await entry(page).boundingBox();
    const dialogBox = await dialog(page).boundingBox();
    const viewport = page.viewportSize();
    const expectedTop = Math.min(Math.max(8, entryBox.y + entryBox.height + 8),
      Math.max(8, viewport.height - dialogBox.height - 8));
    const expectedLeft = Math.min(Math.max(8, entryBox.x), Math.max(8, viewport.width - dialogBox.width - 8));
    expect(Math.abs(dialogBox.y - expectedTop)).toBeLessThanOrEqual(2);
    expect(Math.abs(dialogBox.x - expectedLeft)).toBeLessThanOrEqual(2);
    for (const name of ["Resource", "Category", "Metric"]) {
      await expect(group(page, name)).toBeVisible();
    }
    for (const name of ["Orb", "Volume", "Node", "Project"]) {
      await expect(option(page, name)).toBeVisible();
    }
    await expect(option(page, "Orb")).toHaveAttribute("aria-pressed", "true");
    await expect(option(page, "CPU")).toHaveAttribute("aria-pressed", "true");
    await expect(option(page, "CPU utilization % of vCPU")).toHaveAttribute("aria-pressed", "true");
    await expect(dialog(page).getByText("% of vCPU")).toBeVisible();
    await expect(dialog(page).getByText("CPU steal")).toBeVisible();
    await expect(dialog(page).getByText("% waiting for the host")).toBeVisible();
    await expect(activeOnly(page)).toBeChecked();
    await expect(button(dialog(page), "Cancel")).toBeEnabled();
    await expect(button(dialog(page), "Apply")).toBeEnabled();
    await expect(dialog(page)).toHaveCSS("background-color",
      theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    const columns = await Promise.all(["Resource", "Category", "Metric"].map(name => group(page, name).boundingBox()));
    expect(columns.every(box => box)).toBeTruthy();
    if (width === 320) {
      expect(columns[0].y).toBeLessThan(columns[1].y);
      expect(columns[1].y).toBeLessThan(columns[2].y);
    } else {
      expect(columns[0].x).toBeLessThan(columns[1].x);
      expect(columns[1].x).toBeLessThan(columns[2].x);
    }

    await page.evaluate(() => globalThis.document.fonts.ready);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument");
    const { nodeId } = await cdp.send("DOM.querySelector",
      { nodeId: root.nodeId, selector: ".pick-a-metric-column-heading" });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts).toContainEqual(expect.objectContaining({ familyName: "Inter Variable", isCustomFont: true }));
    await cdp.detach();
    await page.screenshot({ path: testInfo.outputPath(`U37-O2-${theme}-${width}.png`) });

    // Escape exits without an intent and returns focus to the entry.
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
    await entry(page).press("Enter");
    await expect(search(page)).toBeFocused();

    // Search narrows only the metric column.
    await search(page).fill("steal");
    await expect(dialog(page).getByText("CPU steal")).toBeVisible();
    await expect(dialog(page).getByText("CPU utilization")).toHaveCount(0);
    await expect(group(page, "Resource")).toBeVisible();
    await search(page).fill("");
    await expect(option(page, "CPU utilization % of vCPU")).toBeVisible();

    // Active only toggles without changing the stored reference catalog.
    await activeOnly(page).click();
    await expect(activeOnly(page)).not.toBeChecked();
    await expect(option(page, "CPU utilization % of vCPU")).toBeVisible();
    await activeOnly(page).click();
    await expect(activeOnly(page)).toBeChecked();

    // Choosing another resource re-derives the category and metric columns.
    await option(page, "Volume").click();
    await expect(option(page, "Disk")).toHaveAttribute("aria-pressed", "true");
    await expect(dialog(page).getByText("Volume space used")).toBeVisible();
    await option(page, "Volume space used").click();
    await expect(option(page, "Volume space used")).toHaveAttribute("aria-pressed", "true");
    await button(dialog(page), "Apply").press("Enter");
    await expect(dialog(page)).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
    await expect(page.getByText("Metric Volume · Volume space used")).toBeVisible();
    expect(actions).toEqual([{
      type: "apply", selection: { resourceType: "volume", category: "disk", metric: "volume.space.used" },
    }]);

    // Reload keeps the owner's state in memory only; no mutation survives.
    await page.reload();
    await expect(entry(page)).toBeVisible();
    await expect(page.getByText("Metric Orb · CPU utilization")).toBeVisible();
    expect(actions).toHaveLength(1);
    expect(requests).toEqual([]);
  });
}

test("O2 recovers from a failed descriptor read through Retry", async ({ page }) => {
  const { actions, requests } = await mount(page, "?failure");
  await entry(page).press("Enter");
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByText("Couldn’t load metrics.")).toBeVisible();
  await expect(dialog(page).getByText("The descriptor read timed out.")).toBeVisible();
  await expect(dialog(page).getByText("metrics-77")).toBeVisible();
  await expect(activeOnly(page)).toHaveCount(0);
  await expect(button(dialog(page), "Apply")).toHaveCount(0);

  await button(dialog(page), "Retry").press("Enter");
  await expect(search(page)).toBeFocused();
  await expect(option(page, "Orb")).toBeVisible();
  expect(actions).toEqual([{ type: "retry" }]);
  expect(requests).toEqual([]);
});

test("O2 follows the alternate catalog and reveals inactive metrics without Active only", async ({ page }) => {
  const { actions, requests } = await mount(page, "?alternate");
  await expect(page.getByText("Metric Volume · Volume disk operations")).toBeVisible();
  await entry(page).press("Enter");
  await expect(option(page, "Volume")).toHaveAttribute("aria-pressed", "true");
  await expect(option(page, "Disk")).toHaveAttribute("aria-pressed", "true");
  await expect(option(page, "Volume disk operations Reads and writes per second")).toHaveAttribute("aria-pressed", "true");
  await expect(option(page, "Project")).toHaveCount(0);
  await expect(dialog(page).getByText("Volume disk errors")).toHaveCount(0);

  await activeOnly(page).click();
  await expect(dialog(page).getByText("Volume disk errors")).toBeVisible();
  await option(page, "Volume disk errors Failed operations per second").click();
  await button(dialog(page), "Apply").press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText("Metric Volume · Volume disk errors")).toBeVisible();
  expect(actions).toEqual([{
    type: "apply", selection: { resourceType: "volume", category: "disk", metric: "volume.disk.errors" },
  }]);
  expect(requests).toEqual([]);
});
