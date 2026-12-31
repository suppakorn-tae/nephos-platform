/* global document, getComputedStyle */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { session } from "../fixtures/add-node";
import { downNode, alternateDownNode } from "../fixtures/node-down-data";

const screenshots = process.env.A6_SCREENSHOTS;
let styles, js, css;

test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light", reducedMotion: "reduce" });
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const links = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(links).toBeTruthy();
  styles = links.join("");
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/node-down.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", outdir: "/virtual-a6", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  css = outputFiles.find(file => file.path.endsWith(".css")).text;
  js = outputFiles.find(file => file.path.endsWith(".js")).text;
});

async function mount(page, alternate = false) {
  const node = alternate ? alternateDownNode : downNode;
  const nodePath = `/api/v1/admin/nodes/${node.id}`;
  const requests = [];
  let denied = false;
  await page.route("**/*", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api/") || request.method() !== "GET") {
      requests.push([request.method(), pathname]);
      if (request.method() !== "GET") return route.fulfill({ status: 405 });
      if (pathname === "/api/v1/auth/session") return route.fulfill({ json: session(true) });
      if (pathname === "/api/v1/admin/nodes") return route.fulfill({ json: { items: [node], total_size: 1 } });
      if (pathname === nodePath) return denied ? route.fulfill({ status: 403 }) :
        route.fulfill({ json: node, headers: { ETag: '"down"' } });
      return route.fulfill({ status: 404 });
    }
    if (pathname === "/test-a6.js") return route.fulfill({ contentType: "text/javascript", body: js });
    if (pathname === "/test-a6.css") return route.fulfill({ contentType: "text/css", body: css });
    if (pathname !== "/test-a6/") return route.fallback();
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en" data-theme="light"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>A6 fixture</title>${styles}<link rel="stylesheet" href="/test-a6.css">
      </head><body><div id="fixture"></div><script>globalThis.a6Alternate = ${alternate};</script>
      <script src="/test-a6.js"></script></body></html>` });
  });
  await page.goto("/test-a6/");
  return {
    node, nodePath, requests, deny: () => { denied = true; },
    row: page.getByRole("table").getByRole("button", { name: node.name, exact: true }),
    overview: page.getByRole("region", { name: "Node overview" }),
  };
}

async function capture(page, name, fullPage = false) {
  if (screenshots) await page.screenshot({ path: join(screenshots, `${name}.png`), fullPage });
}

test("A6 opens by keyboard and retains Overview controls, historical charts and outage context", async ({ page }) => {
  const { node, nodePath, requests, row, overview } = await mount(page);
  await row.press("Enter");
  const heading = overview.getByRole("heading", { name: node.name, exact: true });
  await expect(heading).toBeFocused();
  await expect(overview.getByText("Down for 3 min")).toBeVisible();
  const notice = overview.getByRole("alert");
  await expect(notice).toHaveText("forge-2 stopped answering at 14:08. Quorum holds with 2 of 3 control nodes. If forge-2 is still down at 14:13, Strata makes atlas a stand-in.");
  const views = overview.getByRole("navigation", { name: "Node views" });
  await expect(views.getByText("Overview", { exact: true })).toHaveAttribute("aria-current", "page");
  await expect(views.getByRole("button")).toHaveText(["Workloads", "Storage", "Activity"]);
  const ranges = overview.getByRole("group", { name: "Metric time range" });
  await expect(ranges.getByRole("button")).toHaveText(["1 hour", "6 hours", "12 hours", "1 day", "2 days", "7 days", "14 days", "30 days", "Custom"]);
  await expect(ranges.getByRole("button", { name: "1 hour" })).toHaveAttribute("aria-pressed", "true");
  await expect(overview.getByRole("switch", { name: "Auto-refresh" })).toBeChecked();
  for (const reading of ["12 of 23.25", "18 of 48 GiB", "Allocation retained", "Usage unavailable", "Live readings unavailable"]) {
    await expect(overview.getByText(reading, { exact: true })).toBeVisible();
  }
  await expect(overview.getByRole("table")).toHaveCount(0);
  const charts = overview.getByRole("figure");
  await expect(charts).toHaveCount(6);
  await expect(overview.getByRole("button", { name: /^Expand / })).toHaveCount(6);
  expect((await views.boundingBox()).y).toBeLessThan((await notice.boundingBox()).y);
  expect((await notice.boundingBox()).y).toBeLessThan((await ranges.boundingBox()).y);
  expect((await charts.nth(2).boundingBox()).y).toBe((await charts.first().boundingBox()).y);
  expect((await charts.nth(3).boundingBox()).x).toBe((await charts.first().boundingBox()).x);
  expect((await charts.nth(3).boundingBox()).y).toBeGreaterThan((await charts.first().boundingBox()).y);
  const last = await charts.last().boundingBox();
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

  const banner = notice.locator("..");
  const light = await banner.evaluate(element => getComputedStyle(element).backgroundColor);
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await expect.poll(() => banner.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(light);
  await capture(page, "dark-1440");
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  const remove = overview.getByRole("button", { name: "Remove node" });
  expect((await remove.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect((await charts.nth(2).boundingBox()).x).toBe((await charts.first().boundingBox()).x);
  await capture(page, "light-320", true);

  await heading.focus();
  await page.keyboard.press("Tab");
  const refresh = overview.getByRole("button", { name: "Refresh node" });
  await expect(refresh).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(remove).toBeFocused();
  await page.keyboard.press("Enter");
  await overview.getByRole("button", { name: "Refresh metrics" }).press("Enter");
  await views.getByRole("button", { name: "Workloads" }).press("Enter");
  expect(await page.evaluate(() => globalThis.a6Actions)).toEqual([
    ["refresh", node.id, "node"], ["remove", node.id], ["refresh", node.id, "metrics"], ["tab", node.id, "Workloads"],
  ]);

  await overview.getByRole("button", { name: "Nodes", exact: true }).press("Enter");
  await expect(overview).toBeHidden();
  await expect(row).toBeFocused();
  await row.press("Enter");
  await expect(heading).toBeFocused();
  await page.reload();
  await expect(row).toBeVisible();
  await expect(overview).toBeHidden();
  await row.press("Enter");
  await expect(heading).toBeFocused();
  expect(await page.evaluate(() => globalThis.a6Actions)).toEqual([]);
  expect(requests.filter(([, path]) => path === nodePath)).toHaveLength(3);
  expect(requests.every(([method]) => method === "GET")).toBeTruthy();
  expect(requests.some(([, path]) => path.includes("metrics"))).toBeFalsy();
});

test("A6 follows changed owner observations and permissions and restores focus on a denied read", async ({ page }) => {
  const { node, requests, row, overview, deny } = await mount(page, true);
  await row.press("Enter");
  await expect(overview.getByRole("heading", { name: node.name })).toBeFocused();
  await expect(overview.getByText("2.3 of 7.5")).toBeVisible();
  await expect(overview.getByRole("alert")).toContainText("Quorum is lost with 1 of 5 control nodes. No eligible stand-in.");
  await expect(overview.getByText("No samples in this range.")).toHaveCount(6);
  await expect(overview.getByRole("switch", { name: "Auto-refresh" })).not.toBeChecked();
  await expect(overview.getByRole("button", { name: "Remove node" })).toHaveCount(0);
  await overview.getByRole("button", { name: "Nodes", exact: true }).press("Enter");
  await expect(row).toBeFocused();
  deny();
  await row.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Could not load node details");
  await expect(row).toBeFocused();
  await expect(overview).toBeHidden();
  expect(requests.every(([method]) => method === "GET")).toBeTruthy();
});
