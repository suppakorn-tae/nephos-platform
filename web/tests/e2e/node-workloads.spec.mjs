/* global document, getComputedStyle */
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { session } from "../fixtures/add-node";
import { alternateWorkloadNode, referenceWorkloadNode } from "../fixtures/node-workloads-data";

const screenshots = process.env.A75_SCREENSHOTS;
let assets;

test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light", reducedMotion: "reduce" });
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/node-workloads.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", outdir: "/virtual-a75", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

async function mount(page, scenario) {
  const node = scenario === "alternate" ? alternateWorkloadNode : referenceWorkloadNode;
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api/") || request.method() !== "GET") {
      requests.push([request.method(), pathname]);
      if (request.method() !== "GET") return route.fulfill({ status: 405 });
      if (pathname === "/api/v1/auth/session") return route.fulfill({ json: session(true) });
      if (pathname === "/api/v1/admin/nodes") return route.fulfill({ json: { items: [node], total_size: 1 } });
      if (pathname === `/api/v1/admin/nodes/${node.id}`) {
        return route.fulfill({ json: node, headers: { ETag: '"a75-node"' } });
      }
      return route.fulfill({ status: 404 });
    }
    if (pathname === "/test-a75.js") return route.fulfill({ contentType: "text/javascript", body: assets.js });
    if (pathname === "/test-a75.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (pathname !== "/test-a75/") return route.fallback();
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en" data-theme="light"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>A75 fixture</title>${assets.styles}<link rel="stylesheet" href="/test-a75.css">
      </head><body><div id="fixture"></div><script>globalThis.a75Scenario = ${JSON.stringify(scenario)};</script>
      <script src="/test-a75.js"></script></body></html>` });
  });
  await page.goto("/test-a75/");
  const row = page.getByRole("button", { name: node.name, exact: true });
  await row.press("Enter");
  await expect(page.getByRole("heading", { name: node.name })).toBeFocused();
  await page.getByRole("button", { name: "Workloads", exact: true }).press("Enter");
  const detail = page.getByRole("region", { name: "Node details" });
  const panel = detail.getByRole("region", { name: /^Workloads/ });
  await expect(panel.getByRole("heading")).toBeFocused();
  return { node, row, detail, panel, requests };
}

async function capture(page, name) {
  if (!screenshots) return;
  await mkdir(screenshots, { recursive: true });
  await page.screenshot({ path: join(screenshots, `${name}.png`), fullPage: true });
}

test("A75 opens from the existing node tabs and uses the shared shell in both themes and at 320px", async ({ page }) => {
  const { node, detail, panel, row, requests } = await mount(page, "reference");
  const heading = panel.getByRole("heading", { name: "Workloads (9)" });
  await expect(heading).toBeFocused();
  await expect(detail.getByRole("heading", { name: node.name })).toBeVisible();
  const views = detail.getByRole("navigation", { name: "Node views" });
  await expect(views.getByText("Workloads", { exact: true })).toHaveAttribute("aria-current", "page");
  for (const name of ["Overview", "Storage", "Activity"]) {
    await expect(views.getByRole("button", { name })).toBeVisible();
  }
  await expect(detail.getByRole("button", { name: "Refresh node" })).toBeVisible();
  await expect(detail.getByRole("button", { name: "Remove node" })).toBeVisible();
  await expect(panel.getByText("15 vCPU allocated", { exact: false })).toContainText("25 GiB RAM allocated");
  await expect(panel.getByRole("columnheader")).toHaveText(["Name", "Project", "Type", "Status", "vCPU", "RAM"]);
  await expect(panel.getByRole("row")).toHaveCount(10);
  await expect(panel.getByRole("row", { name: /worker-1/ })).toContainText("Stopped");
  await expect(panel.getByRole("row", { name: /build-1/ })).toContainText("course-sen201");
  await expect(panel.getByRole("button")).toHaveCount(0);

  await page.evaluate(() => document.fonts.ready);
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("DOM.enable");
  await devtools.send("CSS.enable");
  const { root } = await devtools.send("DOM.getDocument");
  const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".node-workloads h2" });
  const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBeTruthy();
  await devtools.detach();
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
  await expect(panel.getByRole("row", { name: /build-1/ }).getByText("Project", { exact: true })).toBeVisible();
  const rowHeading = panel.getByRole("rowheader", { name: "build-1" });
  expect((await rowHeading.boundingBox()).height).toBeLessThan(32);
  const remove = detail.getByRole("button", { name: "Remove node" });
  expect((await remove.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await capture(page, "narrow-320");

  await detail.getByRole("button", { name: "Refresh node" }).press("Enter");
  await remove.press("Enter");
  expect(await page.evaluate(() => globalThis.a75Actions)).toEqual([
    ["tab", node.id, "Workloads"], ["refresh", node.id, "node"], ["review", node.id],
  ]);
  await remove.focus();
  await page.keyboard.press("Tab");
  const overview = views.getByRole("button", { name: "Overview" });
  await expect(overview).toBeFocused();
  await overview.press("Enter");
  const workloads = page.getByRole("button", { name: "Workloads", exact: true });
  await expect(workloads).toBeFocused();
  await workloads.press("Enter");
  await detail.getByRole("button", { name: "Nodes", exact: true }).press("Enter");
  await expect(row).toBeFocused();
  await row.press("Enter");
  await page.getByRole("button", { name: "Workloads", exact: true }).press("Enter");
  await expect(panel).toBeVisible();
  await page.reload();
  await expect(row).toBeVisible();
  await expect(panel).toBeHidden();
  expect(await page.evaluate(() => globalThis.a75Actions)).toEqual([]);
  expect(requests.every(([method]) => method === "GET")).toBeTruthy();
});

test("A75 uses alternate values and permissions and passes the server cursor to the owner", async ({ page }) => {
  const { node, detail, panel, requests } = await mount(page, "alternate");
  await expect(detail.getByRole("button", { name: "Remove node" })).toHaveCount(0);
  await expect(panel.getByRole("heading", { name: "Workloads (2)" })).toBeVisible();
  const row = panel.getByRole("row", { name: /telemetry-pipeline/ });
  await expect(row).toContainText(/Observability.*Unknown.*1\.234.*1\.5 GiB/);
  await expect(panel.getByText("2.3 vCPU allocated", { exact: false })).toContainText("RAM allocation unavailable");
  await page.keyboard.press("Tab");
  const next = panel.getByRole("button", { name: "Next page" });
  await expect(next).toBeFocused();
  await next.press("Enter");
  expect(await page.evaluate(() => globalThis.a75Actions)).toEqual([
    ["tab", node.id, "Workloads"],
    ["read", { node: node.id, page_size: 1, order_by: "name", page_token: "cursor-2" }],
  ]);
  expect(requests.some(([, path]) => path.endsWith("/workloads"))).toBe(false);
});

test("A75 reserves the loading table and announces loading once", async ({ page }) => {
  const { panel } = await mount(page, "loading");
  await expect(panel.getByRole("status")).toHaveText("Loading node workloads…");
  await expect(panel.getByRole("table")).toHaveCount(0);
  const loading = await panel.boundingBox();
  await page.evaluate(() => globalThis.resolveA75());
  await expect(panel.getByRole("table")).toBeVisible();
  await expect(panel.getByRole("status")).toHaveCount(0);
  const ready = await panel.boundingBox();
  expect(ready).toEqual(loading);
});

test("A75 displays a failed read and delegates a safe retry to the owner", async ({ page }) => {
  const { node, panel } = await mount(page, "failure");
  await expect(panel.getByRole("alert")).toContainText("a75-read");
  await page.keyboard.press("Tab");
  const retry = panel.getByRole("button", { name: "Retry" });
  await expect(retry).toBeFocused();
  await retry.press("Enter");
  await expect(panel.getByRole("status")).toHaveText("No workloads on this node.");
  await expect(panel.getByRole("heading")).toBeFocused();
  expect(await page.evaluate(() => globalThis.a75Actions)).toEqual([
    ["tab", node.id, "Workloads"], ["read", { node: node.id }],
  ]);
});

test("A75 offers Overview after a denied read", async ({ page }) => {
  const { panel, detail } = await mount(page, "denied");
  await expect(panel.getByRole("alert")).toContainText("You don’t have permission");
  await expect(panel.getByRole("alert")).toContainText("a75-denied");
  await expect(panel.getByRole("button", { name: "Retry" })).toHaveCount(0);
  await detail.getByRole("button", { name: "Overview" }).press("Enter");
  await expect(page.getByRole("button", { name: "Workloads", exact: true })).toBeFocused();
});
