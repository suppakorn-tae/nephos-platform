// Verifies C24 entry, scoped read intents, access changes and responsive rendering.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const project = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const orb = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const since = "2026-11-04T02:02:00Z";
const actor = { kind: "account", name: "Tae" };
const reference = {
  projectName: "ml · Model training",
  orb: { id: orb, project_id: project, name: "dev-1", state: "running", etag: '"orb-1"',
    home_node: { id: "forge", name: "forge-1" }, millivcpu: 2000, ram_mib: 4096,
    volumes: [], created_at: "2026-12-02T02:14:00Z" },
  filters: { q: "", range: { label: "Last 30 days", since } },
  timeZone: "+07:00",
  pagination: { number: 1, offset: 0, size: 25, sizes: [25, 50, 100] },
  canOpen: true, canExport: true, canPower: true,
  read: { kind: "ready", page: { total_size: 4, items: [
    { id: 4, at: "2026-12-04T02:02:00Z", actor, action: "update", actionLabel: "Snapshot",
      summary: "Took before-upgrade of root and dev-1-data" },
    { id: 3, at: "2026-12-03T11:40:00Z", actor, action: "update", summary: "Security groups: added ssh" },
    { id: 2, at: "2026-12-02T03:15:00Z", actor, action: "update", actionLabel: "Snapshot",
      summary: "Took clean-install of root" },
    { id: 1, at: "2026-12-02T02:14:00Z", actor, action: "create",
      summary: "n1.medium, Ubuntu 24.04, on forge-1" },
  ] } },
};
const alternate = {
  ...reference,
  projectName: "ops",
  orb: { ...reference.orb, id: "8849171d-8ec2-4b61-8077-b05243fe3f41",
    project_id: "6707ba9d-8444-4d0b-9c91-962e0912e28a", name: "edge-cache" },
  filters: { q: "maintenance" },
  timeZone: "UTC",
  pagination: { number: 2, offset: 10, size: 10, sizes: [10, 25], previous: {} },
  canExport: false, canPower: false,
  read: { kind: "ready", page: { total_size: 31, next_page_token: "opaque-next", items: [
    { id: 9, at: "2026-11-25T21:45:00Z", actor: { kind: "iam", name: "ops-bot" },
      action: "update", summary: "Maintenance changed the network for edge-cache" },
  ] } },
};

// Freeze the browser clock so relative "Today/Yesterday" labels do not depend on when CI runs
// (audit-log.spec.mjs pattern). The reference rows span 2-4 Dec 2026 at UTC+7, so 02:02Z on
// 4 Dec makes the newest row "Today, 09:02" and the 3 Dec row "Yesterday, 18:40".
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-04T02:02:00Z") });
});

const path = "/test-orb-activity/";
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orb-activity.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c24",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = { styles, css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text };
});

async function mount(page, fixture) {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path + "fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === path + "fixture.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>C24 Orb activity</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"></head><body><div id="fixture"></div>
      <script>globalThis.c24Data = ${JSON.stringify(fixture).replaceAll("<", "\\u003c")}</script>
      <script defer src="${path}fixture.js"></script></body></html>` });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const entry = page => page.getByRole("button", { name: "Activity", exact: true });
const panel = page => page.getByRole("region", { name: /^Activity/ });
const intents = page => page.evaluate(() => globalThis.c24Intents);

for (const [theme, width] of [["light", 1440], ["dark", 1440], ["light", 320], ["dark", 390]]) {
  test(`C24 enters and exits via C12 in ${theme} at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    await expect(panel(page)).toHaveCount(0);
    await entry(page).press("Enter");
    await expect(entry(page)).toBeFocused();
    await expect(entry(page)).toHaveAttribute("aria-current", "page");
    await expect(panel(page).getByRole("heading")).toHaveText("Activity (4)");
    await expect(panel(page)).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await expect(panel(page).getByRole("table").getByRole("row")).toHaveCount(5);
    await expect(panel(page).getByRole("columnheader", { name: "When (UTC+7)" })).toHaveAttribute("aria-sort", "descending");
    // The When column renders relative day labels in the column timeZone (C24 design copy).
    await expect(panel(page).getByText("Today, 09:02", { exact: true })).toBeVisible();
    await expect(panel(page).getByText("Yesterday, 18:40", { exact: true })).toBeVisible();
    await expect(panel(page).getByRole("button", { name: "Choose columns" })).toBeEnabled();
    await expect(panel(page).getByRole("button", { name: "Clear filters" })).toBeVisible();
    await expect(panel(page).getByRole("button", { name: "Remove time filter: Last 30 days" })).toBeVisible();
    await expect(panel(page).getByRole("combobox", { name: "Rows per page" })).toHaveText("25");
    await expect(panel(page).getByText("1–4 of 4")).toBeVisible();
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    await page.evaluate(() => globalThis.document.fonts.ready);
    if (width === 1440) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".orb-activity h2" });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(/Inter/)]));
      await cdp.detach();
      // Plain percent widths resolve per column under table-layout: fixed; the C24 PNG splits
      // the table When 15% / Who 8% / Action 10% / Details 67%. All columns share equal padding and
      // the percents sum to 100%, so compare each resolved column width against the sum of widths (dead
      // min()/calc() percents collapsed every column to an equal share and would fail these shares).
      const shares = await panel(page).getByRole("columnheader").evaluateAll(cells => {
        const widths = cells.map(cell => parseFloat(globalThis.getComputedStyle(cell).width));
        const total = widths.reduce((sum, width) => sum + width, 0);
        return widths.map(width => width / total);
      });
      expect(shares[0]).toBeCloseTo(0.15, 2);
      expect(shares[1]).toBeCloseTo(0.08, 2);
      expect(shares[2]).toBeCloseTo(0.1, 2);
      expect(shares[3]).toBeCloseTo(0.67, 2);
    }
    const screenshot = await page.screenshot({ path: testInfo.outputPath(`C24-${theme}-${width}.png`), animations: "disabled" });
    await testInfo.attach(`C24-${theme}-${width}`, { body: screenshot, contentType: "image/png" });

    await page.keyboard.press("Tab");
    await expect(panel(page).getByRole("button", { name: "Export activity" })).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(panel(page).getByRole("textbox", { name: "Filter activity" })).toBeFocused();
    expect(await intents(page)).toEqual([["listAuditEvents", {
      project, resource_type: "orb", resource_id: orb, since, q: "", page_size: 25, order_by: "at desc",
    }], ["export", { project, orb }]]);
    await page.reload();
    await expect(entry(page)).toHaveAttribute("aria-current", "page");
    await expect(panel(page).getByRole("table")).toBeVisible();
    expect(await intents(page)).toEqual([]);
    await page.getByRole("button", { name: "Details", exact: true }).press("Enter");
    await expect(panel(page)).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
    expect(await intents(page)).toEqual([["details", { project, orb }]]);
    expect(requests).toEqual([]);
  });
}

test("C24 uses the selected Orb, viewer controls and owner-supplied pagination", async ({ page }) => {
  const requests = await mount(page, alternate);
  await entry(page).click();
  await expect(page.getByRole("heading", { name: "edge-cache", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeDisabled();
  await expect(panel(page).getByRole("button", { name: "Export activity" })).toBeDisabled();
  await expect(panel(page).getByRole("heading")).toHaveText("Activity (31)");
  await expect(panel(page).getByText("ops-bot")).toBeVisible();
  await expect(panel(page).getByText("25 Nov, 21:45")).toBeVisible();
  await expect(panel(page).getByText("11–11 of 31")).toBeVisible();
  const search = panel(page).getByRole("textbox", { name: "Filter activity" });
  await expect(search).toHaveValue("maintenance");
  await panel(page).getByRole("button", { name: "Clear filters" }).press("Enter");
  await expect(search).toBeFocused();
  await expect(search).toBeEmpty();
  await search.fill("network");
  await panel(page).getByRole("button", { name: "Choose columns" }).press("Enter");
  await page.getByRole("menuitemcheckbox", { name: "Who" }).press("Enter");
  await expect(panel(page).getByRole("columnheader", { name: "Who", exact: true })).toHaveCount(0);
  await panel(page).getByRole("button", { name: "Previous page" }).click();
  await panel(page).getByRole("button", { name: "Next page" }).click();
  await panel(page).getByRole("combobox", { name: "Rows per page" }).click();
  await page.getByRole("option", { name: "25", exact: true }).click();
  const query = { project: alternate.orb.project_id, resource_type: "orb", resource_id: alternate.orb.id,
    q: "network", page_size: 10, order_by: "at desc" };
  // The guarded Previous click over the tokenless cursor emits nothing (O5 guard), so the
  // same-page re-list entry is gone; Next still emits its opaque token.
  expect(await intents(page)).toEqual([
    ["listAuditEvents", { ...query, q: "maintenance" }],
    ["listAuditEvents", { ...query, q: "" }],
    ["listAuditEvents", query],
    ["listAuditEvents", { ...query, page_token: "opaque-next" }],
    ["listAuditEvents", { ...query, page_size: 25 }],
  ]);
  expect(requests).toEqual([]);
});

test("C24 retries a failed read and presents revoked access in the selected tab", async ({ page }) => {
  const requests = await mount(page, {
    ...alternate,
    read: { kind: "error", requestId: "req-c24" },
    recoveredRead: { kind: "denied" },
  });
  await entry(page).click();
  await expect(panel(page).getByRole("alert")).toContainText("req-c24");
  await panel(page).getByRole("button", { name: "Retry" }).press("Enter");
  await expect(panel(page).getByRole("heading", { name: "Activity" })).toBeFocused();
  await expect(panel(page).getByRole("alert")).toContainText("You don’t have permission");
  await expect(panel(page).getByRole("textbox")).toHaveCount(0);
  await expect(panel(page).getByRole("table")).toHaveCount(0);
  await expect(panel(page).getByRole("button")).toHaveCount(0);
  expect((await intents(page)).map(([action]) => action)).toEqual(["listAuditEvents", "listAuditEvents"]);
  expect(requests).toEqual([]);
});

test("C12 disables Activity when the owner withholds the entry action", async ({ page }) => {
  const requests = await mount(page, { ...alternate, canOpen: false });
  await expect(entry(page)).toBeDisabled();
  await expect(panel(page)).toHaveCount(0);
  expect(await intents(page)).toEqual([]);
  expect(requests).toEqual([]);
});
