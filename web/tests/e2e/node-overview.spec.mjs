/* global document, getComputedStyle, innerWidth */
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { session } from "../fixtures/add-node";
import { alternateNode, overviewNode } from "../fixtures/node-overview-data";

const screenshots = process.env.A5_SCREENSHOTS;
const nodePath = `/api/v1/admin/nodes/${overviewNode.id}`;
const listName = "forge";
let assets;

test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light", reducedMotion: "reduce" });
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/node-overview.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", outdir: "/virtual-a5", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

async function mount(page, scenario = "reference") {
  const node = scenario === "reference" ? overviewNode : alternateNode;
  const requests = [];
  let readDenied = false;
  await page.route("**/*", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api/") || request.method() !== "GET") {
      requests.push([request.method(), pathname]);
      if (request.method() !== "GET") return route.fulfill({ status: 405 });
      if (pathname === "/api/v1/auth/session") return route.fulfill({ json: session(true) });
      if (pathname === "/api/v1/admin/nodes") return route.fulfill({ json: { items: [{ ...node, name: listName }], total_size: 1 } });
      if (pathname === nodePath) return readDenied ? route.fulfill({ status: 403 }) :
        route.fulfill({ json: node, headers: { ETag: '"overview"' } });
      return route.fulfill({ status: 404 });
    }
    if (pathname === "/test-a5.js") return route.fulfill({ contentType: "text/javascript", body: assets.js });
    if (pathname === "/test-a5.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (pathname !== "/test-a5/") return route.fallback();
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en" data-theme="light"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>A5 fixture</title>${assets.styles}<link rel="stylesheet" href="/test-a5.css">
      </head><body><div id="fixture"></div><script>globalThis.a5Scenario = ${JSON.stringify(scenario)};</script>
      <script src="/test-a5.js"></script></body></html>` });
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/test-a5/");
  const row = page.getByRole("button", { name: listName, exact: true });
  await expect.poll(async () => errors.length ? errors : await row.count()).toBe(1);
  return {
    node, requests, deny: () => { readDenied = true; },
    row,
    overview: page.getByRole("region", { name: "Node overview" }),
  };
}

async function capture(page, name) {
  if (!screenshots) return;
  await mkdir(screenshots, { recursive: true });
  await page.screenshot({ path: join(screenshots, `${name}.png`) });
}

test("A5 opens from a node row, renders both themes and the narrow layout, and delegates actions", async ({ page }) => {
  const { node, row, overview, requests } = await mount(page);
  await row.press("Enter");
  const heading = overview.getByRole("heading", { name: node.name });
  await expect(heading).toBeFocused();
  await expect(overview.getByText("Up", { exact: true })).toBeVisible();
  await expect(overview.getByText("15 of 35.25")).toBeVisible();
  await expect(overview.getByText("3.21 / 2.84 / 2.16")).toBeVisible();
  const views = overview.getByRole("navigation", { name: "Node views" });
  await expect(views.getByText("Overview", { exact: true })).toHaveAttribute("aria-current", "page");
  await expect(views.getByRole("button")).toHaveText(["Workloads", "Storage", "Activity"]);
  const range = overview.getByRole("group", { name: "Metric time range" });
  await expect(range.getByRole("button")).toHaveText(["1 hour", "6 hours", "12 hours", "1 day", "2 days", "7 days", "14 days", "30 days", "Custom"]);
  await expect(range.getByRole("button", { name: "1 day" })).toHaveAttribute("aria-pressed", "true");
  await expect(overview.getByRole("figure")).toHaveCount(6);
  await expect(overview.getByRole("button", { name: /^Expand / })).toHaveCount(6);
  await expect(overview.getByRole("switch", { name: "Auto-refresh" })).toBeChecked();

  const first = overview.getByRole("figure", { name: "CPU utilization" });
  const third = overview.getByRole("figure", { name: "Load average" });
  const fourth = overview.getByRole("figure", { name: "Disk throughput" });
  expect((await first.boundingBox()).y).toBe((await third.boundingBox()).y);
  expect((await fourth.boundingBox()).x).toBe((await first.boundingBox()).x);
  expect((await fourth.boundingBox()).y).toBeGreaterThan((await first.boundingBox()).y);
  const last = await overview.getByRole("figure", { name: "Network" }).boundingBox();
  expect(last.y + last.height).toBeLessThanOrEqual(900);
  await page.evaluate(() => document.fonts.ready);
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("DOM.enable");
  await devtools.send("CSS.enable");
  const { root } = await devtools.send("DOM.getDocument");
  const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".node-overview h1" });
  const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBeTruthy();
  await devtools.detach();
  await heading.blur();
  await capture(page, "light-1440");

  const light = await first.evaluate(element => getComputedStyle(element).backgroundColor);
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await expect.poll(() => first.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(light);
  await capture(page, "dark-1440");

  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
  await page.setViewportSize({ width: 320, height: 900 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const remove = overview.getByRole("button", { name: "Remove node" });
  expect((await remove.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect((await third.boundingBox()).x).toBe((await first.boundingBox()).x);
  expect((await first.boundingBox()).width).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  await capture(page, "narrow-320");

  await heading.focus();
  await page.keyboard.press("Tab");
  const refreshNode = overview.getByRole("button", { name: "Refresh node", exact: true });
  await expect(refreshNode).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(remove).toBeFocused();
  await page.keyboard.press("Enter");
  await range.getByRole("button", { name: "6 hours" }).click();
  await expect(range.getByRole("button", { name: "6 hours" })).toBeFocused();
  await expect(range.getByRole("button", { name: "6 hours" })).toHaveAttribute("aria-pressed", "true");
  await expect(overview.getByRole("heading", { name: "Network" })).toBeVisible();
  await overview.getByRole("switch", { name: "Auto-refresh" }).press("Space");
  await expect(overview.getByRole("switch", { name: "Auto-refresh" })).not.toBeChecked();
  await overview.getByRole("button", { name: "Refresh metrics" }).click();
  await overview.getByRole("button", { name: "Expand CPU utilization" }).click();
  await overview.getByRole("button", { name: "Storage", exact: true }).click();
  expect(await page.evaluate(() => globalThis.a5Actions)).toEqual([
    ["refresh", node.id, "node"], ["remove", node.id], ["range", node.id, "6 hours"], ["auto", node.id, false],
    ["refresh", node.id, "metrics"], ["expand", node.id, "CPU utilization"], ["tab", node.id, "Storage"],
  ]);

  await overview.getByRole("button", { name: "Nodes" }).press("Enter");
  await expect(overview).toBeHidden();
  await expect(row).toBeFocused();
  await row.press("Enter");
  await expect(heading).toBeFocused();
  await page.reload();
  await expect(row).toBeVisible();
  await expect(overview).toBeHidden();
  expect(await page.evaluate(() => globalThis.a5Actions)).toEqual([]);
  expect(requests.filter(([, path]) => path === nodePath)).toEqual([["GET", nodePath], ["GET", nodePath]]);
  expect(requests.every(([method]) => method === "GET")).toBeTruthy();
});

test("A5 follows changed reads and permissions and leaves focus at the entry on a denied read", async ({ page }) => {
  const { node, row, overview, deny, requests } = await mount(page, "alternate");
  await row.press("Enter");
  await expect(overview.getByRole("heading", { name: node.name })).toBeFocused();
  await expect(overview.getByText("2.3 of 7.5")).toBeVisible();
  await expect(overview.getByText("Auto-refresh: 30 sec")).toBeVisible();
  await expect(overview.getByRole("button", { name: "Remove node" })).toHaveCount(0);
  await expect(overview.getByText("No samples in this range.")).toHaveCount(5);
  await expect(overview.getByText("3.21 / 2.84 / 2.16")).toHaveCount(0);
  await overview.getByRole("button", { name: "Nodes" }).press("Enter");
  await expect(row).toBeFocused();
  deny();
  await row.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Could not load node details");
  await expect(overview).toBeHidden();
  await expect(row).toBeFocused();
  expect(requests.every(([method]) => method === "GET")).toBeTruthy();
});

test("A5 keeps node details and refresh available after a metrics failure", async ({ page }) => {
  const { node, row, overview } = await mount(page, "failed");
  await row.press("Enter");
  await expect(overview.getByRole("alert")).toContainText("Could not load node metrics");
  await expect(overview.getByText("2.3 of 7.5")).toBeVisible();
  await overview.getByRole("button", { name: "Refresh metrics" }).press("Enter");
  expect(await page.evaluate(() => globalThis.a5Actions)).toEqual([["refresh", node.id, "metrics"]]);
});
