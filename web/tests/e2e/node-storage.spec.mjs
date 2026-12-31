/* global document, getComputedStyle, window */
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { session } from "../fixtures/add-node";
import { alternateStorageNode, referenceStorageNode } from "../fixtures/node-storage-data";

const screenshots = process.env.A76_SCREENSHOTS;
let assets;

test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light", reducedMotion: "reduce" });
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/node-storage.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", outdir: "/virtual-a76", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

async function mount(page, scenario) {
  const node = scenario === "alternate" ? alternateStorageNode : referenceStorageNode;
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
        return route.fulfill({ json: node, headers: { ETag: '"a76-node"' } });
      }
      return route.fulfill({ status: 404 });
    }
    if (pathname === "/test-a76.js") return route.fulfill({ contentType: "text/javascript", body: assets.js });
    if (pathname === "/test-a76.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (pathname !== "/test-a76/") return route.fallback();
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en" data-theme="light"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>A76 fixture</title>${assets.styles}<link rel="stylesheet" href="/test-a76.css">
      </head><body><div id="fixture"></div><script>globalThis.a76Scenario = ${JSON.stringify(scenario)};</script>
      <script src="/test-a76.js"></script></body></html>` });
  });
  await page.goto("/test-a76/");
  const row = page.getByRole("button", { name: node.name, exact: true });
  await row.press("Enter");
  await expect(page.getByRole("heading", { name: node.name })).toBeFocused();
  await page.getByRole("button", { name: "Storage", exact: true }).press("Enter");
  const detail = page.getByRole("region", { name: /^Node (details|overview)$/ });
  const pools = detail.getByRole("region", { name: /^Storage pools/ });
  await expect(pools.getByRole("heading")).toBeFocused();
  const volumes = detail.getByRole("region", { name: /^Volumes/ });
  return { node, row, detail, pools, volumes, requests };
}

async function capture(page, name) {
  if (!screenshots) return;
  await mkdir(screenshots, { recursive: true });
  await page.screenshot({ path: join(screenshots, `${name}.png`), fullPage: true });
}

test("A76 opens from node details, shows storage in both themes and returns focus on exit", async ({ page }) => {
  const { node, detail, pools, volumes, row, requests } = await mount(page, "reference");
  const views = detail.getByRole("navigation", { name: "Node views" });
  await expect(views.getByText("Storage", { exact: true })).toHaveAttribute("aria-current", "page");
  for (const name of ["Overview", "Workloads", "Activity"]) {
    await expect(views.getByRole("button", { name, exact: true })).toBeVisible();
  }
  await expect(detail.getByRole("heading", { name: node.name })).toBeVisible();
  await expect(detail.getByRole("button", { name: "Refresh node" })).toBeVisible();
  const remove = detail.getByRole("button", { name: "Remove node" });
  await expect(remove).toBeVisible();
  await expect(pools.getByRole("heading", { name: "Storage pools (1)" })).toBeFocused();
  await expect(pools.getByRole("columnheader")).toHaveText(["Pool", "Device", "Used", "Promised", "Ratio", "Warn / block", "Status"]);
  await expect(pools.getByRole("row", { name: /nvme-thin/ })).toContainText(/Unavailable.*1\.24 \/ 2 TiB · 62%.*2\.6 \/ 4 TiB.*2× inherited.*80% \/ 90%.*Healthy/);
  await expect(volumes.getByRole("heading")).toHaveText("Volumes (12)");
  await expect(volumes.getByText(/Showing 1–6 of 12/)).toContainText("detached volumes");
  await expect(volumes.getByRole("columnheader")).toHaveText(["Volume", "Project", "Pool", "Workload", "Size", "Status"]);
  await expect(volumes.getByRole("row")).toHaveCount(7);
  await expect(volumes.getByRole("row", { name: /archive/ })).toContainText(/ml.*nvme-thin.*—.*512 GiB.*Detached/);
  await expect(volumes.getByRole("row", { name: /api-1-root/ })).toContainText(/web.*nvme-thin.*api-1.*40 GiB.*Attached/);
  const next = detail.getByRole("button", { name: "Next page" });
  await page.keyboard.press("Tab");
  await expect(next).toBeFocused();

  await page.evaluate(() => document.fonts.ready);
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("DOM.enable");
  await devtools.send("CSS.enable");
  const { root } = await devtools.send("DOM.getDocument");
  const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".node-storage h2" });
  const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBeTruthy();
  await devtools.detach();
  await next.blur();
  await page.evaluate(() => window.scrollTo(0, 0));
  await capture(page, "light-1440");
  const background = await pools.evaluate(element => getComputedStyle(element).backgroundColor);
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await expect.poll(() => pools.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(background);
  await capture(page, "dark-1440");
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await expect(volumes.getByRole("row", { name: /build-1-root/ }).getByText("Project", { exact: true })).toBeVisible();
  const health = await pools.getByText("Healthy", { exact: true }).boundingBox();
  const poolsBounds = await pools.boundingBox();
  const volumesBounds = await volumes.boundingBox();
  expect(health.y + health.height).toBeLessThan(poolsBounds.y + poolsBounds.height);
  expect(poolsBounds.y + poolsBounds.height).toBeLessThan(volumesBounds.y);
  expect((await next.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await capture(page, "narrow-320");

  await views.getByRole("button", { name: "Overview" }).press("Enter");
  const storage = views.getByRole("button", { name: "Storage" });
  await expect(storage).toBeFocused();
  await storage.press("Enter");
  await detail.getByRole("button", { name: "Nodes", exact: true }).press("Enter");
  await expect(row).toBeFocused();
  await row.press("Enter");
  await storage.press("Enter");
  await expect(pools).toBeVisible();
  await page.reload();
  await expect(row).toBeVisible();
  await expect(pools).toBeHidden();
  expect(await page.evaluate(() => globalThis.a76Actions)).toEqual([]);
  expect(requests.every(([method]) => method === "GET")).toBeTruthy();
  expect(requests.some(([, path]) => path.endsWith("/volumes") || path.endsWith("/storage-pools"))).toBe(false);
});

test("A76 renders alternate values and permissions and delegates pagination", async ({ page }) => {
  const { node, detail, pools, volumes } = await mount(page, "alternate");
  await expect(detail.getByRole("button", { name: "Remove node" })).toHaveCount(0);
  await expect(pools.getByRole("row", { name: /bulk-ssd/ })).toContainText(/88 \/ 100 GiB · 88%.*140 \/ 150 GiB.*1\.5×.*85% \/ 95%.*Warning/);
  await expect(volumes.getByText(/Showing 2–2 of 3/)).toBeVisible();
  await expect(volumes.getByRole("row", { name: /telemetry-cache/ })).toContainText(/Observability.*bulk-ssd.*77 GiB.*Detached/);
  await page.keyboard.press("Tab");
  const previous = detail.getByRole("button", { name: "Previous page" });
  await expect(previous).toBeFocused();
  await page.keyboard.press("Tab");
  const next = detail.getByRole("button", { name: "Next page" });
  await expect(next).toBeFocused();
  await next.press("Enter");
  await expect(volumes.getByRole("heading")).toBeFocused();
  await previous.press("Enter");
  expect(await page.evaluate(() => globalThis.a76Actions)).toEqual([
    ["tab", node.id, "Storage"],
    ["volumes", { node: node.id, page_size: 1, page_token: "bulk-next", order_by: "name" }],
    ["volumes", { node: node.id, page_size: 1, order_by: "name" }],
  ]);
});

test("A76 reserves table geometry and announces each loading region once", async ({ page }) => {
  const { pools, volumes } = await mount(page, "loading");
  await expect(pools.getByRole("status")).toHaveText("Loading storage pools…");
  await expect(volumes.getByRole("status")).toHaveText("Loading volumes…");
  await expect(volumes.getByRole("table")).toHaveCount(0);
  const before = [await pools.boundingBox(), await volumes.boundingBox()];
  await page.evaluate(() => globalThis.resolveA76());
  await expect(volumes.getByRole("table")).toBeVisible();
  await expect(pools.getByRole("status")).toHaveCount(0);
  await expect(volumes.getByRole("status")).toHaveCount(0);
  expect([await pools.boundingBox(), await volumes.boundingBox()]).toEqual(before);
});

test("A76 keeps pools visible when the volume read fails and delegates a permitted retry", async ({ page }) => {
  const { node, pools, volumes } = await mount(page, "failure");
  await expect(pools.getByRole("table")).toBeVisible();
  await expect(volumes.getByRole("alert")).toContainText("a76-volume-read");
  await page.keyboard.press("Tab");
  const retry = volumes.getByRole("button", { name: "Retry" });
  await expect(retry).toBeFocused();
  await retry.press("Enter");
  await expect(volumes.getByRole("status")).toHaveText("No volumes on this node.");
  await expect(volumes.getByRole("heading")).toBeFocused();
  expect(await page.evaluate(() => globalThis.a76Actions)).toEqual([
    ["tab", node.id, "Storage"], ["volumes", { node: node.id }],
  ]);
});

test("A76 offers a return to Overview after a denied read", async ({ page }) => {
  const { detail, volumes } = await mount(page, "denied");
  await expect(volumes.getByRole("alert")).toContainText("You don’t have permission");
  await expect(volumes.getByRole("button")).toHaveCount(0);
  await detail.getByRole("button", { name: "Overview" }).press("Enter");
  await expect(detail.getByRole("button", { name: "Storage" })).toBeFocused();
});
