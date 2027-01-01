// Exercises the render-only S19 → S30 → S31 transition over the Backups list.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const orb = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", name: "web-1" };
const operationId = "0193e0a4-8de6-77c4-8ac2-83ca0863694a";
const requestId = "req-2609b6d67c120349";
const recovery = "The NAS is full. Free space or change the backup destination, then run another backup.";
const failed = {
  id: operationId,
  target: orb,
  state: "failed",
  steps: [
    { seq: 3, name: "Write the compressed file", state: "failed" },
    { seq: 1, name: "Check destination", state: "done" },
    { seq: 4, name: "Publish the restore point", state: "skipped" },
    { seq: 2, name: "Take a temporary snapshot", state: "done" },
  ],
  error: { title: "Destination full", detail: recovery, request_id: requestId },
};
const running = {
  ...failed,
  state: "running",
  steps: failed.steps.map(step => ({
    ...step, state: step.seq === 3 ? "running" : step.seq === 4 ? "pending" : step.state,
  })),
  error: null,
};
const row = (target, schedule) => ({
  orb: target,
  schedule,
  destination: { id: "nas", name: "NAS backup folder" },
  disks: [{ id: "root", name: `${target.name}-root` }],
  canRun: !!schedule,
});
const schedule = {
  label: "Every 1 week", last: "Today, 13:51", outcome: "Failed: NAS folder full",
  next: "Mon 21 Dec, 03:00", kept: "4 weekly", size: "3 GiB",
};
const reference = {
  project: "project-ml", projectName: "ml · Model training",
  rows: [
    row({ id: "db", name: "db-1" }, {
      label: "Every 1 day", last: "Today, 03:12", outcome: "Finished in 12 min",
      next: "Tomorrow, 03:00", kept: "7 daily", size: "38 GiB",
    }),
    row({ id: "train", name: "train-3" }),
    row(orb, schedule),
    row({ id: "dev", name: "dev-1" }),
  ],
  progress: { operation: running, canView: true, showFailureDrawer: true },
};

const fixturePath = "/test-backup-failed/";
let assets;
let styles;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/run-backup-now.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-s31",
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
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>S31 Backup failed</title>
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

const drawer = page => page.getByRole("dialog", { name: "Backup failed" });
const updateOperation = (page, operation) => page.evaluate(value => globalThis.s30UpdateOperation(value), operation);

async function startBackup(page, target) {
  const opener = page.getByRole("button", { name: `Back up now for ${target.name}` });
  await opener.press("Enter");
  const review = page.getByRole("dialog", { name: "Run backup now" });
  await expect(review.getByRole("textbox", { name: "Orb" })).toHaveValue(target.name);
  await review.getByRole("button", { name: "Back up", exact: true }).press("Enter");
  await expect(review).toHaveCount(0);
  return opener;
}

for (const [name, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`S31 shows the failed backup in the ${name} layout`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const observations = await mount(page, reference);
    const opener = await startBackup(page, orb);
    const progress = page.getByRole("dialog", { name: "Backup progress" });
    await expect(progress.getByText("The Orb keeps running during the copy.")).toBeVisible();
    await expect(progress.getByRole("listitem").filter({ hasText: "Write the compressed file" }))
      .toHaveAttribute("aria-current", "step");
    await updateOperation(page, failed);
    await expect(progress).toHaveCount(0);

    const panel = drawer(page);
    await expect(panel.getByRole("heading", { name: "Backup failed" })).toBeFocused();
    await expect(panel.getByText("Operation summary")).toBeVisible();
    await expect(panel.getByText("Back up web-1")).toBeVisible();
    await expect(panel.getByText("2 of 4")).toBeVisible();
    await expect(panel.getByText(operationId)).toBeVisible();
    await expect(panel.getByRole("listitem")).toHaveText([
      "1Check destinationDone", "2Take a temporary snapshotDone",
      "3Write the compressed fileFailed", "4Publish the restore pointSkipped",
    ]);
    await expect(panel.getByRole("listitem").nth(2)).toHaveAttribute("aria-current", "step");
    const alert = panel.getByRole("alert");
    await expect(alert.getByText("What to do next")).toBeVisible();
    await expect(alert.getByText(recovery)).toBeVisible();
    await expect(panel.getByText(requestId)).toBeVisible();
    await expect(alert.getByText(requestId)).toHaveCount(0);
    await expect(panel).toHaveCSS("background-color",
      colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await panel.boundingBox()).toEqual({
      x: Math.max(0, width - 520), y: 48, width: Math.min(width, 520), height: 852,
    });
    const body = panel.getByRole("region", { name: "Backup operation failure" });
    expect(await body.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
    const view = panel.getByRole("button", { name: "View operation" });
    const close = panel.getByRole("button", { name: "Close", exact: true });
    if (width === 320) {
      expect((await view.boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect((await close.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }

    await page.evaluate(() => globalThis.document.fonts.ready);
    if (name === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [["h2", "Inter Variable"], ["code", "IBM Plex Mono"]]) {
        const { nodeId } = await session.send("DOM.querySelector", {
          nodeId: root.nodeId, selector: `.backup-failed ${selector}`,
        });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toContain(family);
      }
      await session.detach();
    }
    const screenshot = await page.screenshot({ path: testInfo.outputPath(`S31-${name}.png`) });
    await testInfo.attach(`S31-${name}`, { body: screenshot, contentType: "image/png" });

    await page.keyboard.press("Tab");
    await expect(panel.getByRole("button", { name: "Close backup failed" })).toBeFocused();
    await view.press("Enter");
    expect(await page.evaluate(() => globalThis.s30Views)).toEqual([operationId]);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(opener).toBeFocused();
    expect(await page.evaluate(() => globalThis.s19Runs)).toEqual([{ project: reference.project, orb: orb.id }]);
    expect(observations).toEqual({ requests: [], errors: [] });
  });
}

test("S31 follows a different operation and omits the missing request ID", async ({ page }) => {
  const target = { id: "archive-orb", name: "archive-7" };
  const observation = {
    id: "0193e0a4-8de6-77c4-8ac2-83ca0863694b",
    target: { id: target.id },
    state: "failed",
    steps: [{ seq: 1, name: "Verify destination", state: "failed", error: "Check the archive mount before retrying." }],
  };
  const observations = await mount(page, {
    project: "project-research", projectName: "Research",
    rows: [row(target, schedule), row(orb, schedule)],
    progress: { operation: null, canView: false, showFailureDrawer: true },
  });
  const filter = page.getByRole("textbox", { name: "Filter by Orb" });
  await filter.fill("archive");
  const opener = await startBackup(page, target);
  await expect(page.getByRole("dialog", { name: "Backup progress" }).getByText("Waiting for operation progress…"))
    .toBeVisible();
  await updateOperation(page, observation);
  const panel = drawer(page);
  await expect(panel.getByText("Back up archive-7")).toBeVisible();
  await expect(panel.getByText(observation.id)).toBeVisible();
  await expect(panel.getByText("0 of 1")).toBeVisible();
  await expect(panel.getByRole("alert")).toContainText(observation.steps[0].error);
  await expect(panel.getByText("Request ID", { exact: true })).toHaveCount(0);
  const view = panel.getByRole("button", { name: "View operation" });
  await expect(view).toBeDisabled();
  await view.press("Enter");
  expect(await page.evaluate(() => globalThis.s30Views)).toEqual([]);

  await updateOperation(page, { ...observation, steps: [] });
  await expect(panel.getByText("Unknown", { exact: true })).toBeVisible();
  await expect(panel.getByText("No steps recorded for this operation.")).toBeVisible();
  await expect(panel.getByRole("alert")).toContainText("No failure details were recorded for this backup.");
  await panel.getByRole("button", { name: "Close", exact: true }).click();
  await expect(panel).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(filter).toHaveValue("archive");
  expect(await page.evaluate(() => globalThis.s19Runs)).toEqual([{ project: "project-research", orb: target.id }]);
  await page.reload();
  await expect(opener).toBeVisible();
  await expect(panel).toHaveCount(0);
  expect(await page.evaluate(() => globalThis.s19Runs)).toEqual([]);
  expect(observations).toEqual({ requests: [], errors: [] });
});
