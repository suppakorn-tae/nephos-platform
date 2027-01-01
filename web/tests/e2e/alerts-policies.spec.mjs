// U39-O6 verifies the Policies entry, controlled rows and scoped intents in the dashboard shell.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-o6/";
const projectId = "project-ml";
const commands = ["getAlertPolicy", "listIncidents", "updateAlertPolicy", "previewAlertPolicy", "deleteAlertPolicy"];
const rows = [
  ["cpu", "High CPU", null, "CPU utilization > 80% for 15 min", "All Orbs in ml", 0, true],
  ["quota", "Quota near cap", null, "Any quota > 90% used", "ml", 0, true],
  ["network", "Network conflict", "range_reserved", "Built in: a VPC range becomes reserved", "VPCs owned by ml", 1, true],
  ["node", "Node down", "node_down", "Built in: node stops answering", "Nodes running ml’s Orbs", 1, true],
  ["backup", "Backup failed", "backup_failed", "Built in: a backup job fails", "Orbs with backups", 1, true],
  ["disk", "Low disk", null, "Disk used > 90% for 30 min", "train-data, db-1-data", 0, false],
].map(([id, name, built_in, conditionLabel, appliesTo, openIncidents, enabled]) =>
  ({ id, name, built_in, conditionLabel, appliesTo, openIncidents, enabled, allowedCommands: commands }))
  .sort((a, b) => b.name.localeCompare(a.name));
const reference = {
  projectId, name: "ml", canCreate: true,
  state: {
    kind: "ready", result: { items: rows, total_size: 6 }, hiddenColumns: [],
    query: { filter: "", order_by: "name desc", page_size: 25 }, offset: 0, pageNumber: 1,
  },
};

let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/alerts-policies.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-o6-fixture",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(bundle.outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data = reference) {
  const requests = [];
  await page.route("**/*", async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || /^\/api(?:\/|$)/.test(pathname)) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>O6 Alert policies</title>${styles}<link rel="stylesheet" href="${path}alerts-policies.css">
      <div id="fixture"></div>
      <script>globalThis.o6Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}alerts-policies.js"></script>` });
    const asset = pathname.slice(path.length);
    if (pathname.startsWith(path) && assets[asset]) {
      return route.fulfill({ contentType: asset.endsWith(".js") ? "text/javascript" : "text/css", body: assets[asset] });
    }
    return route.fallback();
  });
  await page.goto(path);
  return requests;
}

const panel = page => page.getByRole("region", { name: /^Policies/ });
const policyTab = page => page.getByRole("button", { name: "Policies", exact: true });
const row = (page, id) => page.locator(`[data-policy="${id}"]`);
const intents = page => page.evaluate(() => globalThis.o6Intents);

async function enter(page) {
  await expect(panel(page)).toHaveCount(0);
  await policyTab(page).press("Enter");
  await expect(policyTab(page)).toHaveAttribute("aria-current", "page");
  await expect(panel(page).getByRole("heading")).toBeFocused();
}

for (const [theme, width] of [["light", 1444], ["dark", 1444], ["light", 320]]) {
  test(`O6 renders from the Policies tab in ${theme} at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const requests = await mount(page);
    await enter(page);
    await expect(page.getByRole("button", { name: "Create policy" })).toBeEnabled();
    await expect(panel(page).getByRole("heading")).toHaveText("Policies (6)");
    await expect(panel(page).getByRole("searchbox", { name: "Filter policies" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Choose policy columns" })).toBeVisible();
    await expect(panel(page).getByRole("columnheader", { name: "Policy", exact: true })).toHaveAttribute("aria-sort", "descending");
    await expect(panel(page).locator("[data-policy]")).toHaveCount(6);
    await expect(row(page, "cpu")).toContainText("CPU utilization > 80% for 15 min");
    await expect(row(page, "network")).toContainText("VPCs owned by ml");
    await expect(row(page, "network").getByRole("button", { name: "Turn off Network conflict" })).toBeVisible();
    await expect(row(page, "network").getByRole("button", { name: /Edit|Preview|More actions/ })).toHaveCount(0);
    await expect(row(page, "disk").getByRole("switch")).not.toBeChecked();
    await expect(row(page, "cpu").getByRole("button", { name: "Preview High CPU" })).toBeVisible();
    await expect(panel(page).getByRole("combobox", { name: "Rows per page" })).toHaveText("25");
    await expect(panel(page).getByText("1–6 of 6")).toBeVisible();
    await expect(panel(page)).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    if (width === 320) {
      expect((await row(page, "cpu").getByRole("switch").boundingBox()).height).toBeGreaterThanOrEqual(44);
      for (const breakpoint of [390, 768, 1024, 1440]) {
        await page.setViewportSize({ width: breakpoint, height: 904 });
        expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(breakpoint);
      }
      await page.setViewportSize({ width, height: 904 });
    } else {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
      const { root } = await session.send("DOM.getDocument");
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".o6-panel h2" });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.familyName.startsWith("Inter") && font.glyphCount > 0)).toBe(true);
    }
    await panel(page).getByRole("heading").blur();
    await page.screenshot({ path: testInfo.outputPath(`U39-O6-${theme}-${width}.png`), fullPage: true });
    expect(await intents(page)).toEqual([]);

    await page.reload();
    await expect(panel(page)).toBeVisible();
    expect(await intents(page)).toEqual([]);
    await page.getByRole("button", { name: /^Incidents 2$/ }).press("Enter");
    await expect(panel(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Incidents 2$/ })).toBeFocused();
    expect(requests).toEqual([]);
  });
}

test("O6 emits scoped review and enablement intents from the permitted row controls", async ({ page }) => {
  const requests = await mount(page);
  await enter(page);
  await row(page, "cpu").getByRole("button", { name: "High CPU", exact: true }).press("Enter");
  await expect(row(page, "cpu").getByRole("button", { name: "High CPU", exact: true })).toHaveAttribute("aria-current", "true");
  await row(page, "cpu").getByRole("button", { name: "Incidents for High CPU" }).press("Enter");
  await row(page, "cpu").getByRole("button", { name: "Edit High CPU" }).press("Enter");
  await row(page, "cpu").getByRole("button", { name: "Preview High CPU" }).press("Enter");
  const more = row(page, "cpu").getByRole("button", { name: "More actions for High CPU" });
  await more.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Delete policy" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
  await more.press("Enter");
  await page.getByRole("menuitem", { name: "Delete policy" }).press("Enter");
  await expect(more).toBeFocused();
  const toggle = row(page, "network").getByRole("switch");
  await toggle.press("Space");
  await expect(toggle).toBeChecked();
  expect(await intents(page)).toEqual([
    ...["getAlertPolicy", "listIncidents", "edit", "previewAlertPolicy", "reviewDeletion"].map(kind => ({ kind, projectId, policyId: "cpu" })),
    { kind: "setEnabled", projectId, policyId: "network", enabled: false },
  ]);
  expect(requests).toEqual([]);
});

test("O6 follows changed scope, filters, cursor and per-action permissions", async ({ page }) => {
  const alternate = { ...reference, projectId: "project-lab", name: "lab", canCreate: false, state: {
    ...reference.state, selectedPolicyId: "ram", pageNumber: 2, offset: 10, previousPageToken: "before",
    query: { filter: "", order_by: "name", page_size: 10 },
    result: { total_size: 24, next_page_token: "after", items: [{
      id: "ram", name: "Memory ceiling", built_in: null, conditionLabel: "Memory above 63% for 8 min",
      appliesTo: "Build workers", openIncidents: 7, enabled: false,
      allowedCommands: ["getAlertPolicy", "previewAlertPolicy"],
    }] },
  } };
  await mount(page, alternate);
  await enter(page);
  const memory = row(page, "ram");
  await expect(memory).toContainText("Memory above 63% for 8 min");
  await expect(memory).toContainText("Build workers");
  await expect(memory.locator('[data-column="open"]')).toHaveText("7");
  await expect(memory.getByRole("button", { name: "Memory ceiling", exact: true })).toHaveAttribute("aria-current", "true");
  await expect(memory.getByRole("switch")).toBeDisabled();
  await expect(memory.getByRole("button", { name: "Preview Memory ceiling" })).toBeEnabled();
  await expect(memory.getByRole("button", { name: /More actions|^Edit|^Incidents/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create policy" })).toBeDisabled();
  await expect(panel(page).getByText("11–11 of 24")).toBeVisible();
  await page.getByRole("button", { name: "Next page" }).press("Enter");
  expect(await intents(page)).toEqual([{ kind: "page", token: "after" }]);
  const filter = page.getByRole("searchbox", { name: "Filter policies" });
  await filter.fill("missing");
  await expect(panel(page).getByText("No policies match your filter.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).press("Enter");
  await expect(filter).toBeFocused();
  await expect(memory).toBeVisible();
  const columns = page.getByRole("button", { name: "Choose policy columns" });
  await columns.press("Enter");
  await page.getByRole("menuitemcheckbox", { name: "Applies to" }).press("Enter");
  await page.keyboard.press("Escape");
  await expect(columns).toBeFocused();
  await expect(memory.getByText("Build workers")).toHaveCount(0);
});

test("O6 requires a fresh read after a stale write", async ({ page }) => {
  await mount(page, { ...reference, state: { ...reference.state, stalePolicy: { id: "cpu", name: "High CPU", requestId: "req-412" } } });
  await enter(page);
  await expect(page.getByRole("alert")).toContainText("req-412");
  await expect(row(page, "cpu").getByRole("switch")).toBeDisabled();
  await expect(row(page, "cpu").getByRole("button", { name: /Edit|More actions/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Refresh policy" }).press("Enter");
  expect(await intents(page)).toEqual([{ kind: "refreshPolicy", projectId, policyId: "cpu" }]);
});

test("O6 offers the owner a retry after a failed list read", async ({ page }) => {
  await mount(page, { ...reference, state: { kind: "error", instruction: "Try again.", requestId: "req-list" } });
  await enter(page);
  await expect(page.getByRole("alert")).toContainText("req-list");
  await expect(page.getByRole("table", { name: /^Policies/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Retry" }).press("Enter");
  expect(await intents(page)).toEqual([{ kind: "retry" }]);
});
