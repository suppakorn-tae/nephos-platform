// Verifies S19's accepted-operation handoff to S30 without network requests.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const db = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", name: "db-1" };
const operation = {
  id: "0193e0a4-8de6-77c4-8ac2-83ca0863694a",
  target: db,
  state: "running",
  steps: [
    { seq: 3, name: "Write compressed files", state: "running" },
    { seq: 1, name: "Check destination", state: "done" },
    { seq: 2, name: "Snapshot both disks", state: "done" },
    { seq: 5, name: "Record restore point", state: "pending" },
    { seq: 4, name: "Remove temporary snapshots", state: "pending" },
  ],
};
const row = (orb, schedule) => ({
  orb, schedule, canRun: !!schedule,
  destination: { id: "nas", name: "NAS backup folder" },
  disks: [{ id: "root", name: `${orb.name}-root` }, { id: "data", name: `${orb.name}-data` }],
});
const schedule = {
  label: "Every 1 day", last: "Today, 03:12", outcome: "Finished in 12 min",
  next: "Tomorrow, 03:00", kept: "7 daily", size: "38 GiB",
};
const reference = {
  project: "project-ml", projectName: "ml · Model training",
  rows: [
    row(db, schedule),
    row({ id: "train", name: "train-3" }),
    row({ id: "web", name: "web-1" }, {
      label: "Every 1 week", last: "Today, 13:51", outcome: "Failed: NAS folder full",
      next: "Mon 21 Dec, 03:00", kept: "4 weekly", size: "3 GiB",
    }),
    row({ id: "dev", name: "dev-1" }),
  ],
  progress: { operation, canView: true },
};
const fixturePath = "/test-backup-progress/";
let assets;
let styles;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/run-backup-now.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-s30",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || pathname === "/api" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === fixturePath) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>S30 Backup progress</title>
      ${styles}<link rel="stylesheet" href="${fixturePath}run-backup-now.css"></head>
      <body><div id="fixture"></div>
      <script>globalThis.s19Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script defer src="${fixturePath}run-backup-now.js"></script></body></html>` });
    const asset = pathname.startsWith(fixturePath) && assets[pathname.slice(fixturePath.length)];
    if (asset) return route.fulfill({ body: asset, contentType: pathname.endsWith(".css") ? "text/css" : "text/javascript" });
    return route.continue();
  });
  await page.goto(fixturePath);
  return { requests, errors };
}

const drawer = page => page.getByRole("dialog", { name: "Backup progress" });

async function startBackup(page, orb) {
  const opener = page.getByRole("button", { name: `Back up now for ${orb.name}` });
  await opener.press("Enter");
  const review = page.getByRole("dialog", { name: "Run backup now" });
  await review.getByRole("button", { name: "Back up", exact: true }).press("Enter");
  await expect(review).toHaveCount(0);
  return opener;
}

for (const [name, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`S30 renders an observed backup in the ${name} layout`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const observations = await mount(page, reference);
    const opener = await startBackup(page, db);
    const panel = drawer(page);
    await expect(panel.getByRole("heading", { name: "Backup progress" })).toBeFocused();
    await expect(panel.getByText("Back up db-1")).toBeVisible();
    await expect(panel.getByText("2 of 5")).toBeVisible();
    await expect(panel.getByText(operation.id)).toBeVisible();
    await expect(panel.getByRole("listitem")).toHaveText([
      "1Check destinationDone", "2Snapshot both disksDone", "3Write compressed filesRunning",
      "4Remove temporary snapshotsWaiting", "5Record restore pointWaiting",
    ]);
    await expect(panel.getByRole("listitem").nth(2)).toHaveAttribute("aria-current", "step");
    await expect(panel.getByText("The Orb keeps running during the copy.")).toBeVisible();
    await expect(panel).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const box = await panel.boundingBox();
    expect(box).toEqual({ x: Math.max(0, width - 520), y: 48, width: Math.min(width, 520), height: 852 });
    const body = panel.getByRole("region", { name: "Backup operation progress" });
    expect(await body.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
    const view = panel.getByRole("button", { name: "View operation" });
    if (width === 320) expect((await view.boundingBox()).height).toBeGreaterThanOrEqual(44);

    await page.evaluate(() => globalThis.document.fonts.ready);
    if (name === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [["h2", "Inter Variable"], ["code", "IBM Plex Mono"]]) {
        const { nodeId } = await session.send("DOM.querySelector", {
          nodeId: root.nodeId, selector: `.backup-progress ${selector}`,
        });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toContain(family);
      }
      await session.detach();
    }
    const screenshot = await page.screenshot({ path: testInfo.outputPath(`S30-${name}.png`) });
    await testInfo.attach(`S30-${name}`, { body: screenshot, contentType: "image/png" });
    await page.keyboard.press("Tab");
    await expect(panel.getByRole("button", { name: "Close backup progress" })).toBeFocused();
    await view.press("Enter");
    await expect.poll(() => page.evaluate(() => globalThis.s30Views)).toEqual([operation.id]);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(opener).toBeFocused();
    expect(await page.evaluate(() => globalThis.s19Runs)).toEqual([{ project: reference.project, orb: db.id }]);
    expect(observations).toEqual({ requests: [], errors: [] });
  });
}

test("S30 follows owner updates and keeps details unavailable without permission", async ({ page }) => {
  const orb = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", name: "archive-7" };
  const queued = {
    id: "0193e0a4-8de6-77c4-8ac2-83ca0863694b", target: { id: orb.id }, state: "queued", steps: [],
  };
  const observations = await mount(page, {
    project: "project-research", projectName: "Research", rows: [row(orb, schedule)],
    progress: { operation: null, canView: false },
  });
  const opener = await startBackup(page, orb);
  const panel = drawer(page);
  const view = panel.getByRole("button", { name: "View operation" });
  await expect(panel.getByText("Waiting for operation progress…")).toBeVisible();
  await expect(panel.getByText("Unknown")).toBeVisible();
  await expect(view).toBeDisabled();
  const update = snapshot => page.evaluate(value => globalThis.s30UpdateOperation(value), snapshot);
  await update(queued);
  await expect(panel.getByText("Back up archive-7")).toBeVisible();
  await expect(panel.getByText("Queued")).toBeVisible();
  await expect(panel.getByText(queued.id)).toBeVisible();
  await expect(panel.getByText("No steps recorded for this operation.")).toBeVisible();
  await update({ ...queued, state: "failed", steps: [
    { seq: 1, name: "Verify storage destination", state: "failed" },
    { seq: 2, name: "Publish manifest", state: "skipped" },
  ], error: { title: "Backup failed", detail: "Free space on the archive before retrying.", request_id: "req-s30" } });
  await expect(panel.getByRole("alert")).toContainText("Free space on the archive before retrying.");
  await expect(panel.getByRole("alert")).toContainText("Request ID req-s30");
  await expect(panel.getByText("0 of 2")).toBeVisible();
  await expect(panel.getByText("Skipped")).toBeVisible();
  await expect(view).toBeDisabled();
  await view.press("Enter");
  expect(await page.evaluate(() => globalThis.s30Views)).toEqual([]);
  await panel.getByRole("button", { name: "Close", exact: true }).click();
  await expect(opener).toBeFocused();
  await startBackup(page, orb);
  await update({ ...queued, state: "succeeded", steps: [{ seq: 1, name: "Publish manifest", state: "done" }] });
  await expect(panel.getByText("Succeeded")).toBeVisible();
  await expect(panel.getByText("1 of 1")).toBeVisible();
  await panel.getByRole("button", { name: "Close backup progress" }).click();
  await expect(opener).toBeFocused();
  await page.reload();
  await expect(opener).toBeVisible();
  await expect(panel).toHaveCount(0);
  expect(await page.evaluate(() => globalThis.s19Runs)).toEqual([]);
  expect(observations).toEqual({ requests: [], errors: [] });
});
