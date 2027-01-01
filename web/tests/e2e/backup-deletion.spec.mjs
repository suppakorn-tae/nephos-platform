// Exercises the S20 → S32 owner handoff without contacting the API.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const operation = {
  id: "0193e0a4-055b-79fd-8146-3ee2c4481b4e",
  state: "running",
  steps: [
    { seq: 2, name: "Remove the disk files", state: "running" },
    { seq: 1, name: "Check selected restore point", state: "done" },
    { seq: 3, name: "Refresh the restore list", state: "pending" },
  ],
};
const gib = 1024 ** 3;
function backup(id, orb, taken, size) {
  const disks = orb === "db-1" ? ["root", "data"] : ["root"];
  return {
    id, workload: { id: `orb-${orb}`, name: orb }, state: "succeeded",
    started_at: taken, finished_at: taken, manifest_verified: true, size_bytes: Math.round(size * gib),
    files: disks.map(kind => ({
      kind, source_volume_id: `${orb}-${kind}`, source_size_bytes: gib, size_bytes: gib,
      volume: { id: `${orb}-${kind}`, name: `${orb}-${kind}` },
    })),
  };
}

const reference = {
  projectId: "project-ml", projectName: "ml", mode: "ready", canWrite: true,
  orderBy: "orb desc", pageSize: 25, now: "2026-12-18T04:00:00Z", nodes: [], orbStates: {},
  rows: [
    backup("db-latest", "db-1", "2026-12-18T03:12:00Z", 5.4),
    backup("db-17", "db-1", "2026-12-17T03:10:00Z", 5.1),
    backup("db-16", "db-1", "2026-12-16T03:11:00Z", 5.2),
    backup("db-15", "db-1", "2026-12-15T03:09:00Z", 5),
    backup("db-14", "db-1", "2026-12-14T03:12:00Z", 5.1),
    backup("web-14", "web-1", "2026-12-14T03:05:00Z", 0.8),
    backup("db-13", "db-1", "2026-12-13T03:10:00Z", 4.9),
    backup("db-12", "db-1", "2026-12-12T03:08:00Z", 4.9),
    backup("web-07", "web-1", "2026-12-07T03:04:00Z", 0.7),
    backup("web-30", "web-1", "2026-11-30T03:06:00Z", 0.7),
    backup("web-23", "web-1", "2026-11-23T03:05:00Z", 0.7),
  ],
  deletion: { operation, canView: true },
};
const otherProject = {
  ...reference, projectId: "project-archive", projectName: "Archive",
  rows: [backup("archive-backup", "archive-7", "2026-12-07T13:45:00Z", 2)],
};
const path = "/project/backups/restore-points/";
const assetPrefix = "/s32-fixture/";
let assets;
let styles;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/restore-points.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s32",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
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
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>S32 Backup deletion</title>
      ${styles}<link rel="stylesheet" href="${assetPrefix}restore-points.css">
      <style>@media (width < 48rem) { .app-shell-search { display: none; } }</style></head>
      <body><div id="fixture"></div>
      <script>globalThis.s10Fixture = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script defer src="${assetPrefix}restore-points.js"></script></body></html>` });
    const asset = pathname.startsWith(assetPrefix) && assets[pathname.slice(assetPrefix.length)];
    if (asset) return route.fulfill({
      body: asset, contentType: pathname.endsWith(".css") ? "text/css" : "text/javascript",
    });
    return route.continue();
  });
  await page.goto(path);
  return { requests, errors };
}

const drawer = page => page.getByRole("dialog", { name: "Backup deletion" });
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const intents = page => page.evaluate(() =>
  globalThis.s10Events.filter(event => ["deleteBackup", "viewOperation"].includes(event.kind)));

async function confirmDeletion(page, id) {
  const opener = button(page, `Delete restore point ${id}`);
  await opener.press("Enter");
  const review = page.getByRole("alertdialog");
  await expect(review).toBeVisible();
  await button(review, "Delete backup").press("Enter");
  await expect(review).toHaveCount(0);
  return opener;
}

test.use({ timezoneId: "UTC" });
for (const [name, theme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`S32 renders the running deletion in the ${name} layout`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const observations = await mount(page, reference);
    const opener = await confirmDeletion(page, "db-latest");
    const panel = drawer(page);
    await expect(panel.getByRole("heading", { name: "Backup deletion" })).toBeFocused();
    await expect(panel.getByText("Delete backup of db-1")).toBeVisible();
    await expect(panel.getByText("1 of 3")).toBeVisible();
    await expect(panel.getByText(operation.id)).toBeVisible();
    await expect(panel.getByRole("listitem")).toHaveText([
      "1Check selected restore pointDone", "2Remove the disk filesRunning", "3Refresh the restore listWaiting",
    ]);
    await expect(panel.getByRole("listitem").nth(1)).toHaveAttribute("aria-current", "step");
    await expect(panel.getByText("Other backup runs remain available.")).toBeVisible();
    await expect(panel).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await panel.boundingBox()).toEqual({
      x: Math.max(0, width - 520), y: 48, width: Math.min(width, 520), height: 852,
    });
    const body = panel.getByRole("region", { name: "Backup deletion progress" });
    expect(await body.evaluate(element => element.scrollWidth)).toBe(await body.evaluate(element => element.clientWidth));
    const view = button(panel, "View operation");
    if (width === 320) {
      for (const control of [view, button(panel, "Close"), button(panel, "Close backup deletion")]) {
        expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
    }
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
    const screenshot = await page.screenshot({ path: testInfo.outputPath(`S32-${name}.png`) });
    await testInfo.attach(`S32-${name}`, { body: screenshot, contentType: "image/png" });

    await page.keyboard.press("Tab");
    await expect(button(panel, "Close backup deletion")).toBeFocused();
    await view.press("Enter");
    expect(await intents(page)).toEqual([
      { kind: "deleteBackup", projectId: reference.projectId, backupId: "db-latest" },
      { kind: "viewOperation", operationId: operation.id },
    ]);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(opener).toBeFocused();
    await expect(page.getByRole("heading", { name: "Restore points (11)" })).toBeVisible();
    expect(observations).toEqual({ requests: [], errors: [] });
  });
}

test("S32 follows pending, queued and failed observations and keeps restricted operation details disabled", async ({ page }) => {
  const observations = await mount(page, { ...otherProject, deletion: { operation: null, canView: false } });
  const opener = await confirmDeletion(page, "archive-backup");
  const panel = drawer(page);
  const view = button(panel, "View operation");
  await expect(panel.getByText("Delete backup of archive-7")).toBeVisible();
  await expect(panel.getByText("Waiting for operation progress…")).toBeVisible();
  await expect(view).toBeDisabled();

  const id = "0193e0a4-055b-79fd-8146-3ee2c4481b4f";
  await page.evaluate(value => globalThis.s32UpdateOperation(value), { id, state: "queued", steps: [] });
  await expect(panel.getByText("Queued", { exact: true })).toBeVisible();
  await expect(panel.getByText(id)).toBeVisible();
  await expect(view).toBeDisabled();
  await view.press("Enter");

  await page.evaluate(value => globalThis.s32UpdateOperation(value), {
    id, state: "failed",
    steps: [{ seq: 1, name: "Remove archive files", state: "failed" }],
    error: { title: "Deletion failed", detail: "The backup folder is unavailable.", request_id: "archive-delete-failed" },
  });
  await expect(panel.getByText("0 of 1")).toBeVisible();
  await expect(panel.getByText("The backup folder is unavailable.")).toBeVisible();
  await expect(panel.getByText("archive-delete-failed")).toBeVisible();
  await expect(panel.getByText("You can close this panel")).toHaveCount(0);
  expect(await intents(page)).toEqual([
    { kind: "deleteBackup", projectId: otherProject.projectId, backupId: "archive-backup" },
  ]);
  await button(panel, "Close").click();
  await expect(opener).toBeFocused();
  expect(observations).toEqual({ requests: [], errors: [] });
});

test("S32 renders successful completion and reload does not reissue the deletion intent", async ({ page }) => {
  const observations = await mount(page, reference);
  await confirmDeletion(page, "db-latest");
  const panel = drawer(page);
  await page.evaluate(value => globalThis.s32UpdateOperation(value), {
    ...operation, state: "succeeded", steps: operation.steps.map(step => ({ ...step, state: "done" })),
  });
  await expect(panel.getByText("Succeeded")).toBeVisible();
  await expect(panel.getByText("3 of 3")).toBeVisible();
  await expect(panel.getByText("You can close this panel")).toHaveCount(0);

  await page.reload();
  await expect(button(page, "Delete restore point db-latest")).toBeVisible();
  await expect(panel).toHaveCount(0);
  expect(await intents(page)).toEqual([]);
  expect(observations).toEqual({ requests: [], errors: [] });
});
