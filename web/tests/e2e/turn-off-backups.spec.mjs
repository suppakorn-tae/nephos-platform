// Checks the S18 entry action, the confirmation states, keyboard use, permissions and reference layouts.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const project = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const ref = (id, name) => ({ id, name });
const dbPolicy = {
  workload: ref("orb-db", "db-1"), enabled: true, etag: '"db-policy-v3"',
  destination_id: "nas-backups", mode: "interval", every_n: 1, unit: "day", keep_last: 7,
  enabled_by: ref("account-tk", "Tae Kim"), enabled_at: "2026-11-01T03:00:00Z",
  last_backup: { id: "backup-91", state: "succeeded", finished_at: "2026-12-03T03:12:00Z", error: null },
  next_run_at: "2026-12-04T03:00:00Z", size_bytes: 40787107840,
};
const webPolicy = {
  ...dbPolicy, workload: ref("orb-web", "web-1"), etag: '"web-policy-v1"', every_n: 1, unit: "week",
  keep_last: 4, last_backup: { id: "backup-92", state: "failed", finished_at: "2026-12-03T13:51:00Z", error: "NAS folder full" },
  next_run_at: "2026-12-21T03:00:00Z", size_bytes: 3221225472,
};
const offPolicy = (id, name) => ({ workload: ref(id, name), enabled: false, etag: `"${id}-policy-v1"` });
const reference = {
  project, projectName: "ml · Model training",
  rows: [
    { orb: ref("orb-db", "db-1"), policy: dbPolicy, canDisable: true },
    { orb: ref("orb-train", "train-3"), policy: offPolicy("orb-train", "train-3"), canDisable: false },
    { orb: ref("orb-web", "web-1"), policy: webPolicy, canDisable: true },
    { orb: ref("orb-dev", "dev-1"), policy: offPolicy("orb-dev", "dev-1"), canDisable: false },
  ],
};
const ciPolicy = {
  ...dbPolicy, workload: ref("orb-ci", "ci-1"), etag: '"ci-policy-v9"', every_n: 1, unit: "week",
  next_run_at: "2026-12-22T05:30:00Z", size_bytes: 12884901888,
};
const alternate = {
  project: "project-ops", projectName: "Operations",
  rows: [
    { orb: ref("orb-ci", "ci-1"), policy: ciPolicy, canDisable: true },
    { orb: ref("orb-batch", "batch-1"), policy: { ...dbPolicy, workload: ref("orb-batch", "batch-1"), etag: '"batch-policy-v2"' }, canDisable: false },
    { orb: ref("orb-lab", "lab-1"), policy: offPolicy("orb-lab", "lab-1"), canDisable: false },
  ],
  reject: "412 Precondition failed. The policy changed since this dialog opened. Review the current schedule before retrying.",
};

const path = "/test-turn-off-backups/";
let assets;
let appCss;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  // Serve the app stylesheet from disk so theme tokens never race the static server.
  const href = styles.match(/\bhref="([^"]+\.css)"/)?.[1];
  expect(href).toBeTruthy();
  appCss = new Map([[href, await readFile(new URL("../../out" + href, import.meta.url), "utf8")]]);
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/turn-off-backups.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-s18",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = { styles, css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text };
});

async function mount(page, data) {
  const requests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), new URL(request.url()).pathname]);
    }
  });
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname.startsWith("/api/")) return route.abort();
    if (pathname === path + "fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === path + "fixture.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (appCss.has(pathname)) return route.fulfill({ contentType: "text/css", body: appCss.get(pathname) });
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>S18 Turn off backups</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"></head><body><div id="fixture"></div>
      <script>globalThis.s18Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script defer src="${path}fixture.js"></script></body></html>` });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const actions = page => page.evaluate(() => globalThis.s18Actions);
const setRows = (page, rows) => page.evaluate(next => globalThis.s18SetRows(next), rows);
const dialog = page => page.getByRole("alertdialog", { name: /^Turn off backups for / });

async function openTurnOff(page, orbName) {
  const label = `Actions for ${orbName}`;
  await page.getByRole("button", { name: label }).press("Enter");
  const menu = page.getByRole("menu", { name: label });
  await menu.getByRole("menuitem", { name: "Turn off backups" }).press("Enter");
  return dialog(page);
}

for (const [capture, colorScheme, width] of [["light", "light", 1444], ["dark", "dark", 1444], ["320", "light", 320]]) {
  test(`S18 renders the turn-off confirmation from the S8 entry in the ${capture} layout`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    const entry = page.getByRole("button", { name: "Actions for db-1" });
    await expect(page.getByRole("heading", { name: "Backups" })).toBeVisible();
    const review = await openTurnOff(page, "db-1");
    const cancel = review.getByRole("button", { name: "Cancel" });
    const turnOff = review.getByRole("button", { name: "Turn off", exact: true });
    const close = review.getByRole("button", { name: "Close" });
    await expect(cancel).toBeFocused();
    await expect(review.getByText(
      "No new scheduled runs will start. Existing restore points remain available.",
    )).toBeVisible();
    await expect(close).toBeVisible();
    await expect(turnOff).toBeEnabled();
    await expect(review).toHaveCSS("background-color",
      colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");

    const box = await review.boundingBox();
    expect(box.x + box.width / 2).toBeCloseTo(width / 2, 0);
    if (width === 1444) {
      expect(box.width).toBeCloseTo(504, 0);
    } else {
      expect(box.x).toBeGreaterThan(0);
      expect(box.x + box.width).toBeLessThan(width);
      expect(await review.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(box.width);
      expect((await cancel.boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect((await turnOff.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    await page.evaluate(() => globalThis.document.fonts.ready);
    if (capture === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      const { nodeId } = await session.send("DOM.querySelector", {
        nodeId: root.nodeId, selector: ".turn-off-backups-header .confirm-dialog-title",
      });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.map(font => font.familyName)).toContain("Inter Variable");
      await session.detach();
    }
    const evidence = process.env.S18_EVIDENCE_DIR ?? testInfo.outputDir;
    await mkdir(evidence, { recursive: true });
    const screenshot = await page.screenshot({ path: join(evidence, `S18-${capture}.png`), animations: "disabled" });
    await testInfo.attach(`S18-${capture}`, { body: screenshot, contentType: "image/png" });

    // Keyboard exit restores the entry and submits nothing.
    await page.keyboard.press("Tab");
    await expect(turnOff).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(review).toHaveCount(0);
    await expect(entry).toBeFocused();
    expect(await actions(page)).toEqual([["open", { project, orb: "orb-db" }], ["cancel", { project, orb: "orb-db" }]]);

    // Confirming emits one disableBackups intent carrying the getBackupPolicy ETag.
    await openTurnOff(page, "db-1");
    await turnOff.press("Enter");
    await expect(review).toHaveCount(0);
    expect(await actions(page)).toEqual([
      ["open", { project, orb: "orb-db" }], ["cancel", { project, orb: "orb-db" }],
      ["open", { project, orb: "orb-db" }],
      ["disableBackups", { project, orb: "orb-db", ifMatch: '"db-policy-v3"' }],
    ]);
    await page.reload();
    await expect(entry).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    expect(requests).toEqual([]);
  });
}

test("S18 follows refreshed policies, permissions and a rejected disable", async ({ page }) => {
  const requests = await mount(page, alternate);
  // Off rows only offer the enable entry; no confirmation mounts for them.
  const offMenu = page.getByRole("button", { name: "Actions for lab-1" });
  await offMenu.press("Enter");
  const offList = page.getByRole("menu", { name: "Actions for lab-1" });
  await expect(offList.getByRole("menuitem", { name: "Turn off backups" })).toHaveCount(0);
  await offList.getByRole("menuitem", { name: "Turn on backups" }).press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  expect(await actions(page)).toEqual([["enable-intent", { project: "project-ops", orb: "orb-lab" }]]);

  const review = await openTurnOff(page, "ci-1");
  const cancel = review.getByRole("button", { name: "Cancel" });
  const turnOff = review.getByRole("button", { name: "Turn off", exact: true });
  await expect(review.getByRole("heading", { name: "Turn off backups for ci-1?" })).toBeVisible();

  // A 412 keeps the dialog open with the failure and request ID for review,
  // and withholds the action until the owner reopens with a fresh read.
  await turnOff.press("Enter");
  await expect(review).toBeVisible();
  await expect(review.getByText(alternate.reject)).toBeVisible();
  await expect(review.getByText("request-412")).toBeVisible();
  await expect(turnOff).toBeDisabled();
  await cancel.press("Enter");
  await expect(review).toHaveCount(0);

  const reopened = await openTurnOff(page, "ci-1");
  const retry = reopened.getByRole("button", { name: "Turn off", exact: true });
  await expect(retry).toBeEnabled();
  // The stubbed owner rejects again, so the dialog stays open for a third review.
  await retry.press("Enter");
  await expect(reopened).toBeVisible();
  expect(await actions(page)).toEqual([
    ["enable-intent", { project: "project-ops", orb: "orb-lab" }],
    ["open", { project: "project-ops", orb: "orb-ci" }],
    ["disableBackups", { project: "project-ops", orb: "orb-ci", ifMatch: '"ci-policy-v9"' }],
    ["cancel", { project: "project-ops", orb: "orb-ci" }],
    ["open", { project: "project-ops", orb: "orb-ci" }],
    ["disableBackups", { project: "project-ops", orb: "orb-ci", ifMatch: '"ci-policy-v9"' }],
  ]);
  await reopened.getByRole("button", { name: "Cancel" }).press("Enter");
  await expect(reopened).toHaveCount(0);

  // A viewer role withholds the action without removing the explanation.
  const viewerRows = alternate.rows.map(row => row.orb.id === "orb-ci" ? { ...row, canDisable: false } : row);
  await setRows(page, viewerRows);
  const denied = await openTurnOff(page, "ci-1");
  await expect(denied.getByText("You don’t have permission to turn off backups for this Orb.")).toBeVisible();
  await expect(denied.getByRole("button", { name: "Turn off", exact: true })).toBeDisabled();
  await denied.getByRole("button", { name: "Cancel" }).press("Enter");
  await expect(denied).toHaveCount(0);

  // A weak ETag blocks submission until the owner re-reads the policy.
  await setRows(page, alternate.rows.map(row => row.orb.id === "orb-ci"
    ? { ...row, policy: { ...row.policy, etag: 'W/"ci-policy-v9"' } } : row));
  const weak = await openTurnOff(page, "ci-1");
  await expect(weak.getByText("Refresh the policy to verify its ETag before turning off backups.")).toBeVisible();
  await expect(weak.getByRole("button", { name: "Turn off", exact: true })).toBeDisabled();

  // A policy disabled mid-review stops the confirmation.
  await setRows(page, alternate.rows.map(row => row.orb.id === "orb-ci"
    ? { ...row, policy: { ...row.policy, etag: '"ci-policy-v9"', enabled: false } } : row));
  await expect(weak.getByText("Recurring backups are already off for ci-1.")).toBeVisible();
  await expect(weak.getByRole("button", { name: "Turn off", exact: true })).toBeDisabled();
  await weak.getByRole("button", { name: "Cancel" }).press("Enter");
  await expect(weak).toHaveCount(0);
  expect(requests).toEqual([]);
});
