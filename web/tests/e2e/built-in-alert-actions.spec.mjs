// Verifies U39-O21 in the policy row with keyboard, permission and static export checks.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-o21/";
const fixture = "built-in-alert-actions";
const both = ["listIncidents", "updateAlertPolicy"];
const policies = [
  { id: "cpu", name: "High CPU", built_in: null, enabled: true,
    condition: "CPU utilization > 80% for 15 min", appliesTo: "All Orbs in ml", open: 0 },
  { id: "quota", name: "Quota near cap", built_in: null, enabled: true,
    condition: "Any quota > 90% used", appliesTo: "ml", open: 0 },
  { id: "network", name: "Network conflict", built_in: "range_reserved", enabled: true,
    condition: "Built in: a VPC range becomes reserved", appliesTo: "VPCs owned by ml", open: 1 },
  { id: "node", name: "Node down", built_in: "node_down", enabled: true,
    condition: "Built in: node stops answering", appliesTo: "Nodes running ml’s Orbs", open: 1 },
  { id: "backup", name: "Backup failed", built_in: "backup_failed", enabled: true,
    condition: "Built in: a backup job fails", appliesTo: "Orbs with backups", open: 1 },
  { id: "disk", name: "Low disk", built_in: null, enabled: false,
    condition: "Disk used > 90% for 30 min", appliesTo: "train-data, db-1-data", open: 0 },
];
const reference = {
  projectId: "project-ml", projectName: "ml", policies,
  allowed: Object.fromEntries(policies.map(row => [row.id, both])),
};

let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL(`../fixtures/${fixture}.tsx`, import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-o21-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || /^\/api(?:\/|$)/.test(pathname)) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>O21 Built-in alert actions</title>
      ${styles}<link rel="stylesheet" href="${path}${fixture}.css">
      <div id="fixture"></div>
      <script>globalThis.o21Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}${fixture}.js"></script>` });
    const asset = pathname.slice(path.length);
    if (pathname.startsWith(path) && assets[asset]) {
      return route.fulfill({ contentType: asset.endsWith(".js") ? "text/javascript" : "text/css", body: assets[asset] });
    }
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const row = (page, id) => page.locator(`[data-policy="${id}"]`);
const intents = page => page.evaluate(() => globalThis.o21Intents);

for (const [theme, width] of [["light", 1444], ["dark", 1444], ["light", 320]]) {
  test(`O21 opens incidents and returns to the row (${theme}, ${width}px)`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    const node = row(page, "node");
    const incidents = node.getByRole("button", { name: "Incidents for Node down", exact: true });
    const toggle = node.getByRole("button", { name: "Turn off Node down", exact: true });
    await expect(node.getByRole("button")).toHaveCount(2);
    await expect(row(page, "cpu").getByRole("button", { name: /Incidents|Turn (off|on)/ })).toHaveCount(0);

    // Tab order follows the two inline controls. The hint is dismissible without moving focus.
    await page.getByRole("textbox", { name: "Filter policies" }).focus();
    for (let step = 0; step < 9; step++) await page.keyboard.press("Tab");
    await expect(incidents).toBeFocused();
    const hint = page.getByRole("tooltip", { name: "View incidents" });
    await expect(hint).toBeVisible();
    await expect(incidents).toHaveCSS("outline-color", theme === "dark" ? "rgb(138, 180, 248)" : "rgb(47, 92, 230)");
    await expect(incidents).toHaveCSS("color", theme === "dark" ? "rgb(196, 200, 206)" : "rgb(59, 67, 81)");
    await page.evaluate(() => globalThis.document.fonts.ready);
    const session = await page.context().newCDPSession(page);
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root } = await session.send("DOM.getDocument");
    const { nodeId } = await session.send("DOM.querySelector", {
      nodeId: root.nodeId, selector: '[data-policy="node"] .built-in-alert-incidents .button-label',
    });
    const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts.some(font => /^Inter(?: Variable)?$/.test(font.familyName) && font.isCustomFont)).toBe(true);

    for (const control of [incidents, toggle, hint]) {
      const box = await control.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      if (width === 320 && control !== hint) expect(box.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ fullPage: true, path: testInfo.outputPath(`O21-${theme}-${width}.png`) });

    await page.keyboard.press("Escape");
    await expect(hint).toHaveCount(0);
    await expect(incidents).toBeFocused();
    expect(await intents(page)).toEqual([]);
    await page.keyboard.press("Tab");
    await expect(toggle).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Incidents for Node down" })).toBeFocused();
    await page.getByRole("button", { name: "Back to policies" }).press("Enter");
    await expect(incidents).toBeFocused();
    await expect(toggle).toBeVisible();
    expect(await intents(page)).toEqual([{ command: "listIncidents", projectId: "project-ml", policyId: "node" }]);

    await toggle.press("Space");
    await expect(node.getByRole("button", { name: "Turn on Node down" })).toBeFocused();
    expect(await intents(page)).toEqual([
      { command: "listIncidents", projectId: "project-ml", policyId: "node" },
      { command: "updateAlertPolicy", projectId: "project-ml", policyId: "node", enabled: false },
    ]);
    await page.reload();
    await expect(toggle).toBeVisible();
    expect(await intents(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("O21 uses the current policy, state and per-action permissions", async ({ page }) => {
  const requests = await mount(page, {
    projectId: "project-art", projectName: "Art",
    policies: [
      { id: "worker", name: "Render worker unavailable", built_in: "node_down", enabled: false,
        condition: "A render worker stops responding", appliesTo: "Render nodes", open: 4 },
      { id: "pool", name: "Pool capacity", built_in: "pool_block", enabled: false,
        condition: "A pool has no free space", appliesTo: "Media pools", open: 0 },
      { id: "backup", name: "Archive backup failed", built_in: "backup_failed", enabled: true,
        condition: "An archive copy fails", appliesTo: "Archive", open: 0 },
    ],
    allowed: { worker: ["listIncidents"], pool: ["updateAlertPolicy"], backup: [] },
  });
  await expect(row(page, "worker").getByRole("button")).toHaveCount(1);
  await expect(row(page, "worker").getByRole("button", { name: "Incidents for Render worker unavailable" })).toBeVisible();
  await expect(row(page, "backup").getByRole("button")).toHaveCount(0);
  await expect(row(page, "pool").getByRole("button")).toHaveCount(1);
  await row(page, "pool").getByRole("button", { name: "Turn on Pool capacity" }).press("Enter");
  await expect(row(page, "pool").getByRole("button", { name: "Turn off Pool capacity" })).toBeFocused();
  expect(await intents(page)).toEqual([
    { command: "updateAlertPolicy", projectId: "project-art", policyId: "pool", enabled: true },
  ]);
  expect(requests).toEqual([]);
});
