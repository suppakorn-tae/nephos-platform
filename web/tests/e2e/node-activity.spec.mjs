/* global document, getComputedStyle, window */
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { session } from "../fixtures/add-node";
import { alternateActivityNode, alternateQuery, referenceActivityNode, referenceQuery } from "../fixtures/node-activity-data";

const screenshots = process.env.A77_SCREENSHOTS;
let assets;

test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light", reducedMotion: "reduce" });
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/node-activity.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", outdir: "/virtual-a77", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

async function mount(page, scenario) {
  const node = scenario === "alternate" ? alternateActivityNode : referenceActivityNode;
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api/") || request.method() !== "GET") {
      requests.push([request.method(), pathname]);
      if (request.method() !== "GET") return route.fulfill({ status: 405 });
      if (pathname === "/api/v1/auth/session") return route.fulfill({ json: session(true) });
      if (pathname === "/api/v1/admin/nodes") return route.fulfill({ json: { items: [node], total_size: 1 } });
      if (pathname === `/api/v1/admin/nodes/${node.id}`) return route.fulfill({ json: node, headers: { ETag: '"a77-node"' } });
      return route.fulfill({ status: 404 });
    }
    if (pathname === "/test-a77.js") return route.fulfill({ contentType: "text/javascript", body: assets.js });
    if (pathname === "/test-a77.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (pathname !== "/test-a77/") return route.fallback();
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en" data-theme="light"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>A77 fixture</title>${assets.styles}<link rel="stylesheet" href="/test-a77.css">
      </head><body><div id="fixture"></div><script>globalThis.a77Scenario = ${JSON.stringify(scenario)};</script>
      <script src="/test-a77.js"></script></body></html>` });
  });
  await page.goto("/test-a77/");
  const row = page.getByRole("button", { name: node.name, exact: true });
  await row.press("Enter");
  await expect(page.getByRole("heading", { name: node.name })).toBeFocused();
  const views = page.getByRole("navigation", { name: "Node views" });
  const entry = views.getByRole("button", { name: "Activity", exact: true });
  await entry.press("Enter");
  const detail = page.getByRole("region", { name: "Node details", exact: true });
  const panel = detail.getByRole("region", { name: "Node activity" });
  await expect(panel.getByRole("heading")).toBeFocused();
  return { node, row, requests, views, entry, detail, panel };
}

async function capture(page, name) {
  if (!screenshots) return;
  await mkdir(screenshots, { recursive: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: join(screenshots, `${name}.png`), fullPage: true });
}

test("A77 opens with keyboard focus, preserves the node context and supports both themes and phone layout", async ({ page }) => {
  const { node, row, requests, views, entry, detail, panel } = await mount(page, "reference");
  await expect(views.getByText("Activity", { exact: true })).toHaveAttribute("aria-current", "page");
  for (const name of ["Overview", "Workloads", "Storage"]) {
    await expect(views.getByRole("button", { name, exact: true })).toBeVisible();
  }
  await expect(detail.getByRole("button", { name: "Refresh node" })).toBeVisible();
  await expect(detail.getByRole("button", { name: "Remove node" })).toBeVisible();
  await expect(panel.getByText(`Audit events for ${node.name} · Last 7 days · Newest first`)).toBeVisible();
  await expect(panel.getByRole("columnheader")).toHaveText(["Time (UTC+7)", "Actor", "Event", "Details"]);
  await expect(panel.getByRole("row")).toHaveCount(7);
  await expect(panel.getByRole("row", { name: /CPU ratio changed/ })).toContainText(/18 Dec, 18:12.*Admin.*1× → 1\.5× \(inherited\)/);
  await expect(panel.getByRole("row").last()).toContainText("Node joined");
  await expect(panel.getByRole("button")).toHaveCount(0);

  const heading = panel.getByRole("heading");
  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".node-activity-header h2" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBeTruthy();
  await cdp.detach();
  await heading.blur();
  await capture(page, "light-1440");

  const background = await panel.evaluate(element => getComputedStyle(element).backgroundColor);
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await expect.poll(() => panel.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(background);
  await capture(page, "dark-1440");

  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await expect(panel.getByRole("row", { name: /Certificate renewed/ }).getByText("Details", { exact: true })).toBeVisible();
  await expect(panel.getByText("Next renewal on 3 Feb")).toBeVisible();
  const overview = views.getByRole("button", { name: "Overview" });
  expect((await overview.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await capture(page, "narrow-320");

  await overview.press("Enter");
  await expect(entry).toBeFocused();
  await entry.press("Enter");
  await detail.getByRole("button", { name: "Nodes", exact: true }).press("Enter");
  await expect(row).toBeFocused();
  await row.press("Enter");
  await entry.press("Enter");
  await expect(panel).toBeVisible();
  await page.reload();
  await expect(row).toBeVisible();
  await expect(panel).toBeHidden();
  expect(await page.evaluate(() => globalThis.a77Actions)).toEqual([]);
  expect(requests).toContainEqual(["GET", `/api/v1/admin/nodes/${node.id}`]);
  expect(requests.every(([method, path]) => method === "GET" && !path.endsWith("/audit-events"))).toBeTruthy();
});

test("A77 follows alternate inputs and delegates the next read with the node and filters", async ({ page }) => {
  const { node, detail, panel } = await mount(page, "alternate");
  await expect(detail.getByRole("button", { name: "Remove node" })).toHaveCount(0);
  await expect(panel.getByText(`Audit events for ${node.name} · Last 24 hours · Newest first`)).toBeVisible();
  await expect(panel.getByRole("row")).toHaveCount(2);
  await expect(panel.getByRole("row").last().getByRole("cell")).toHaveText(
    ["22 Nov, 06:34", "Mira", "Provisioning note added", "—"], { useInnerText: true },
  );
  await page.keyboard.press("Tab");
  const next = panel.getByRole("button", { name: "Next page" });
  await expect(next).toBeFocused();
  await next.press("Enter");
  await expect(panel.getByRole("heading")).toBeFocused();
  await expect(panel.getByRole("status")).toHaveText("No audit events on this page.");
  expect(await page.evaluate(() => globalThis.a77Actions)).toEqual([
    ["tab", node.id, "Activity"], ["audit", { ...alternateQuery, node: node.id, page_token: "audit-next" }],
  ]);
});

test("A77 reserves the table geometry and announces loading once", async ({ page }) => {
  const { panel } = await mount(page, "loading");
  await expect(panel.getByRole("status")).toHaveText("Loading node activity…");
  await expect(panel.getByRole("table")).toHaveCount(0);
  const bounds = await panel.boundingBox();
  await page.evaluate(() => globalThis.resolveA77());
  await expect(panel.getByRole("table")).toBeVisible();
  await expect(panel.getByRole("status")).toHaveCount(0);
  expect(await panel.boundingBox()).toEqual(bounds);
});

test("A77 recovers from a failed read through the owner callback", async ({ page }) => {
  const { node, panel } = await mount(page, "failure");
  await expect(panel.getByRole("alert")).toContainText("a77-audit-read");
  await page.keyboard.press("Tab");
  const retry = panel.getByRole("button", { name: "Retry" });
  await expect(retry).toBeFocused();
  await retry.press("Enter");
  await expect(panel.getByRole("status")).toHaveText("No audit events match this view.");
  await expect(panel.getByRole("heading")).toBeFocused();
  expect(await page.evaluate(() => globalThis.a77Actions)).toEqual([
    ["tab", node.id, "Activity"], ["audit", { ...referenceQuery, node: node.id }],
  ]);
});

test("A77 offers a keyboard return to Overview when audit access is denied", async ({ page }) => {
  const { views, entry, panel } = await mount(page, "denied");
  await expect(panel.getByRole("alert")).toContainText("You don’t have permission");
  await expect(panel.getByRole("button")).toHaveCount(0);
  await views.getByRole("button", { name: "Overview" }).press("Enter");
  await expect(entry).toBeFocused();
});
