// Exercises O5 from the Alerts entry action: table, filters, intents, focus, themes and failure states.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-o5/";
const fixture = "alerts-incidents";
const project = "project-ml";
// The incident rows from O5-alerts-incidents.png, ordered by the message-desc query.
const reference = {
  project, projectName: "ml", now: "2026-12-18T18:51:00",
  openIncidents: 2, canAcknowledge: true, canCreatePolicy: true,
  timeWindow: { label: "Last 7 days", since: "2026-12-11T18:51:00" },
  query: { q: "", status: "", order_by: "message desc", page_size: 25 },
  result: { total_size: 4, next_page_token: null, items: [
    { id: "inc-train-3", kind: "high_cpu", severity: "warning", policy: { id: "policy-high-cpu", name: "High CPU" },
      resource: { id: "orb-train-3", name: "train-3" }, message: "train-3 CPU above 80% for 15 min",
      status: "resolved", raised_at: "2026-12-18T11:40:00", resolved_at: "2026-12-18T12:45:00" },
    { id: "inc-lab-legacy", kind: "range_reserved", severity: "warning", policy: { id: "policy-network", name: "Network conflict" },
      resource: { id: "orb-lab-legacy", name: "lab-legacy" }, message: "lab-legacy uses a reserved range",
      status: "open", raised_at: "2026-12-18T13:00:00", resolved_at: null },
    { id: "inc-forge-2", kind: "node_down", severity: "warning", policy: { id: "policy-node-down", name: "Node down" },
      resource: { id: "node-forge-2", name: "forge-2" }, message: "forge-2 not answering",
      status: "open", raised_at: "2026-12-18T14:08:00", resolved_at: null },
    { id: "inc-backup", kind: "backup_failed", severity: "warning", policy: { id: "policy-backup", name: "Backup failed" },
      resource: { id: "orb-web-1", name: "web-1" }, message: "Backup failed: NAS folder full",
      status: "acknowledged", raised_at: "2026-12-18T13:51:00", resolved_at: null },
  ] },
};

let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL(`../fixtures/${fixture}.tsx`, import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-o5-fixture",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname === "/api" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>O5 Alerts</title>
      ${styles}<link rel="stylesheet" href="${path}${fixture}.css">
      <div id="fixture"></div>
      <script>globalThis.o5Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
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

const rail = page => page.locator('nav[aria-label="Monitoring"]');
const heading = page => page.getByRole("heading", { name: "Alerts", exact: true });
const row = (page, id) => page.locator(`[data-incident="${id}"]`);
const details = (page, message) => page.getByRole("button", { name: `Details for ${message}`, exact: true });
const acknowledge = (page, message) => page.getByRole("button", { name: `Acknowledge ${message}`, exact: true });
const intents = page => page.evaluate(() => globalThis.o5Intents);
const panel = page => page.locator(".o5-panel");

async function enter(page) {
  // The entry action of O5: the Monitoring rail opens the Alerts view.
  await rail(page).getByRole("link", { name: "Alerts", exact: true }).click();
  await expect(heading(page)).toBeFocused();
}

for (const [name, width, colorScheme] of [["light", 1444, "light"], ["dark", 1444, "dark"], ["320", 320, "light"]]) {
  test(`O5 displays the incident list from its entry action (${name})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    // Before the entry action the view stays unmounted.
    await expect(page.getByRole("heading", { name: "Monitoring", exact: true })).toBeVisible();
    await expect(heading(page)).toHaveCount(0);
    await enter(page);

    // Breadcrumb, heading copy and the primary action from the PNG.
    await expect(page.getByRole("button", { name: "ml", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Monitoring", exact: true })).toBeVisible();
    await expect(page.locator('nav[aria-label="Breadcrumb"] [aria-current="page"]')).toHaveText("Alerts");
    await expect(page.getByText("Problems in ml. They ring the bell; other channels come later.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Create policy" })).toBeVisible();

    // The shared tab strip keeps Incidents current with the owner's open count.
    const incidentsTab = page.getByRole("button", { name: /^Incidents/ });
    await expect(incidentsTab).toHaveAttribute("aria-current", "page");
    await expect(incidentsTab).toContainText("2");
    await expect(page.getByRole("button", { name: "Policies", exact: true })).not.toHaveAttribute("aria-current");

    // The panel title carries the result count and the columns match the PNG.
    await expect(page.getByRole("heading", { name: /^Incidents \(4\)/ })).toBeVisible();
    for (const label of ["Alert", "Policy", "Resource", "Started", "Duration", "Status"]) {
      await expect(page.locator(`th[data-column="${label.toLowerCase()}"]`)).toHaveCount(1);
    }

    // Rows follow the message-desc query, with the design's started and duration copy.
    const rows = page.locator("[data-incident]");
    await expect(rows).toHaveCount(4);
    await expect(row(page, "inc-train-3").locator("th")).toContainText("train-3 CPU above 80% for 15 min");
    await expect(row(page, "inc-train-3").locator('[data-column="started"]')).toHaveText("Today, 11:40");
    await expect(row(page, "inc-train-3").locator('[data-column="duration"]')).toHaveText("1 h 05 min");
    await expect(row(page, "inc-lab-legacy").locator('[data-column="duration"]')).toHaveText("5 h 51 min");
    await expect(row(page, "inc-forge-2").locator('[data-column="started"]')).toHaveText("Today, 14:08");
    await expect(row(page, "inc-forge-2").locator('[data-column="duration"]')).toHaveText("4 h 43 min");
    await expect(row(page, "inc-backup").locator('[data-column="duration"]')).toHaveText("5 h 00 min");
    await expect(row(page, "inc-forge-2").locator('[data-column="status"]')).toContainText("Open");
    await expect(row(page, "inc-backup").locator('[data-column="status"]')).toContainText("Acknowledged");
    await expect(row(page, "inc-train-3").locator('[data-column="status"]')).toContainText("Resolved");

    // Only the two open rows carry the member Acknowledge action.
    await expect(acknowledge(page, "forge-2 not answering")).toBeVisible();
    await expect(acknowledge(page, "lab-legacy uses a reserved range")).toBeVisible();
    await expect(acknowledge(page, "train-3 CPU above 80% for 15 min")).toHaveCount(0);
    await expect(acknowledge(page, "Backup failed: NAS folder full")).toHaveCount(0);
    await expect(details(page, "forge-2 not answering")).toBeVisible();

    // Applied criteria render as a removable chip plus inline Clear filters.
    await expect(page.locator(".o5-chip")).toContainText("Last 7 days");
    await expect(page.getByRole("button", { name: "Remove Last 7 days filter" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Clear filters", exact: true })).toBeVisible();

    // The footer range and single-page paging state match a 25-row page.
    await expect(page.locator(".o5-pages > span").first()).toHaveText("1–4 of 4");
    await expect(page.locator(".o5-page")).toHaveText("1");
    await expect(page.getByRole("button", { name: "Previous page" })).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByRole("button", { name: "Next page" })).toHaveAttribute("aria-disabled", "true");

    // The theme keeps the console surface tokens.
    await expect(panel(page)).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    if (name === "320") {
      const box = await acknowledge(page, "forge-2 not answering").boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    expect(await intents(page)).toEqual([]);

    await page.evaluate(() => globalThis.document.fonts.ready);
    await page.screenshot({ fullPage: true, path: testInfo.outputPath(`O5-${name}.png`) });

    // Reload re-renders from the same owner data: no mutation, no requests, fresh intents.
    await page.reload();
    await enter(page);
    await expect(rows).toHaveCount(4);
    expect(await intents(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("O5 hands filter, sort, column and row intents to the owner", async ({ page }) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const requests = await mount(page, reference);
  await enter(page);

  // The sort arrow matches the actual order and flips with the query.
  const sort = page.getByRole("button", { name: "Alert", exact: true });
  await expect(page.locator("thead th").first()).toHaveAttribute("aria-sort", "descending");
  await sort.press("Enter");
  await expect(page.locator("thead th").first()).toHaveAttribute("aria-sort", "ascending");
  await expect(page.locator("[data-incident]").first()).toContainText("Backup failed: NAS folder full");
  await sort.press("Enter");
  await expect(page.locator("[data-incident]").first()).toContainText("train-3 CPU above 80% for 15 min");

  // Keyboard focus walks the tools row: search, status, chip removal, Clear filters, columns.
  const search = page.getByLabel("Filter incidents");
  await search.focus();
  await expect(search).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Status")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Remove Last 7 days filter" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Clear filters", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Choose columns" })).toBeFocused();

  // The applied window stays a removable chip; removing it drops the chip and Clear filters.
  await page.getByRole("button", { name: "Remove Last 7 days filter" }).click();
  await expect(page.locator(".o5-chip")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Clear filters", exact: true })).toHaveCount(0);

  // Search narrows the owner's rows; Clear filters restores them.
  await search.fill("forge");
  await expect(page.locator("[data-incident]")).toHaveCount(1);
  await expect(row(page, "inc-forge-2")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(page.locator("[data-incident]")).toHaveCount(4);
  await expect(search).toHaveValue("");

  // The status selector filters by the owner's status enum.
  await page.getByLabel("Status").click();
  await page.getByRole("option", { name: "Resolved" }).click();
  await expect(page.locator("[data-incident]")).toHaveCount(1);
  await expect(row(page, "inc-train-3")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();

  // The column menu hides a column when the owner toggles it.
  await page.getByRole("button", { name: "Choose columns" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Policy", exact: true }).click();
  await expect(page.locator('thead th[data-column="policy"]')).toHaveCount(0);
  await expect(row(page, "inc-forge-2").locator('td[data-column="policy"]')).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Choose columns" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Policy", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator('thead th[data-column="policy"]')).toHaveCount(1);

  // Row actions and the entry path emit typed intents without any request.
  await acknowledge(page, "forge-2 not answering").press("Enter");
  await details(page, "forge-2 not answering").press("Enter");
  await row(page, "inc-forge-2").locator('td[data-column="resource"]').getByRole("button").press("Enter");
  await page.getByRole("button", { name: "Refresh incidents" }).press("Enter");
  await page.getByRole("button", { name: "Monitoring", exact: true }).press("Enter");
  await page.getByRole("button", { name: "ml", exact: true }).press("Enter");
  expect(await intents(page)).toEqual([
    { kind: "acknowledgeIncident", project, incidentId: "inc-forge-2" },
    { kind: "openIncident", project, incidentId: "inc-forge-2" },
    { kind: "openResource", project, incidentId: "inc-forge-2", resourceId: "node-forge-2" },
    { kind: "refresh", project },
    { kind: "openMonitoring", project },
    { kind: "exit", project },
  ]);
  expect(requests).toEqual([]);
});

test("O5 keeps the tab strip shared while the owner owns the Policies panel", async ({ page }) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await mount(page, reference);
  await enter(page);
  await page.getByRole("button", { name: "Policies", exact: true }).click();
  await expect(page.getByRole("button", { name: "Policies", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: /^Incidents/ })).not.toHaveAttribute("aria-current");
  await expect(page.getByText("Policies are owned by the O6 screen.")).toBeVisible();
  await expect(page.locator("[data-incident]")).toHaveCount(0);
  await page.getByRole("button", { name: /^Incidents/ }).click();
  await expect(page.locator("[data-incident]")).toHaveCount(4);
});

test("O5 follows changed values and lost permissions", async ({ page }) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await mount(page, {
    project: "project-archive", projectName: "archive", now: "2027-01-05T09:30:00",
    openIncidents: 1, canAcknowledge: false, canCreatePolicy: false, timeWindow: null,
    query: { q: "", status: "open", order_by: "message", page_size: 10 },
    result: { total_size: 1, next_page_token: null, items: [
      { id: "inc-disk-2", kind: "quota_near_cap", severity: "critical", policy: null, resource: null,
        message: "disk-2 quota near cap", status: "open", raised_at: "2027-01-05T08:15:00", resolved_at: null },
    ] },
  });
  await enter(page);
  // A viewer loses the Acknowledge action and the Create policy entry stays disabled.
  await expect(acknowledge(page, "disk-2 quota near cap")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create policy" })).toHaveAttribute("aria-disabled", "true");
  // The critical severity renders the danger icon; a null policy and resource render em dashes.
  await expect(row(page, "inc-disk-2").locator("svg.o5-severity-critical")).toBeVisible();
  await expect(row(page, "inc-disk-2").locator('td[data-column="policy"]')).toHaveText("—");
  await expect(row(page, "inc-disk-2").locator('td[data-column="resource"]')).toHaveText("—");
  // Different clock and values change the labels; no filters means no chip or Clear filters.
  await expect(row(page, "inc-disk-2").locator('[data-column="started"]')).toHaveText("Today, 08:15");
  await expect(row(page, "inc-disk-2").locator('[data-column="duration"]')).toHaveText("1 h 15 min");
  await expect(page.locator(".o5-chip")).toHaveCount(0);
  // Clear filters stays reserved for applied criteria: the status filter is one.
  await expect(page.getByRole("button", { name: "Clear filters", exact: true })).toBeVisible();
  await expect(page.locator(".o5-pages > span").first()).toHaveText("1–1 of 1");
});

test("O5 focuses the exit action when the owner denies the read", async ({ page }) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const requests = await mount(page, { ...reference, mode: "denied", instruction: "Access denied." });
  await rail(page).getByRole("link", { name: "Alerts", exact: true }).click();
  // NoPermission moves focus to its exit action, so the heading is only rendered.
  await expect(heading(page)).toBeVisible();
  await expect(page.getByText("You don’t have access")).toBeVisible();
  await expect(page.locator("[data-incident]")).toHaveCount(0);
  const exit = page.getByRole("button", { name: "Back to project" });
  await expect(exit).toBeFocused();
  await exit.press("Enter");
  expect(await intents(page)).toEqual([{ kind: "exit", project }]);
  expect(requests).toEqual([]);
});

test("O5 offers a retry when the owner reports a failed read", async ({ page }) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const requests = await mount(page, { ...reference, mode: "error", instruction: "Try again.", requestId: "req-1" });
  await enter(page);
  await expect(page.getByText("Alerts failed to load.")).toBeVisible();
  await expect(page.locator("[data-incident]")).toHaveCount(0);
  await page.getByRole("button", { name: "Retry" }).press("Enter");
  expect(await intents(page)).toEqual([{ kind: "refresh", project }]);
  expect(requests).toEqual([]);
});

test("O5 shows the skeleton while the owner reads the incidents", async ({ page }) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await mount(page, { ...reference, mode: "loading" });
  await enter(page);
  await expect(page.getByText("Loading incidents in ml…")).toBeVisible();
  await expect(page.locator("[data-incident]")).toHaveCount(0);
});
