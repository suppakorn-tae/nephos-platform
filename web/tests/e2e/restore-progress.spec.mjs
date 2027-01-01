import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const gib = n => Math.round(n * 1024 ** 3);
const disk = (name, kind, sizeBytes) => ({
  kind, source_volume_id: `volume-${name}`, source_size_bytes: sizeBytes, size_bytes: sizeBytes,
  volume: { id: `volume-${name}`, name },
});
const backup = (id, orb, taken, disks, sizeGib) => ({
  id, state: "succeeded", workload: { id: `orb-${orb}`, name: orb },
  started_at: taken, finished_at: taken, error: null,
  files: disks.map(([name, kind, sizeBytes]) => disk(name, kind, sizeBytes)),
  manifest_verified: true, size_bytes: gib(sizeGib), etag: `"backup-${id}"`,
});
const now = "2026-12-18T04:00:00Z";
const base = {
  projectId: "project-ml", projectName: "ml", mode: "ready", canWrite: true,
  pageSize: 25, orderBy: "orb desc", now,
  nodes: [{ id: "node-forge-1", name: "forge-1", note: "forge-2 isn't answering" }],
  orbStates: { "orb-db-1": "unknown", "orb-web-1": "running" }, downNode: "forge-2",
  rows: [
    backup("bk-db1-1", "db-1", "2026-12-18T03:12:00Z",
      [["db-1-root", "root", gib(2.1)], ["db-1-data", "data", gib(3.3)]], 5.4),
    backup("bk-web1-1", "web-1", "2026-12-14T03:05:00Z", [["web-1-root", "root", gib(0.8)]], 0.8),
  ],
  replacement: {
    orb: { id: "orb-web-1", name: "web-1", etag: '"reviewed-web-1"',
      volumes: [{ id: "volume-web-1-root", name: "web-1-root", kind: "root", size_gib: 20 }] },
    mappings: [{ source_volume_id: "volume-web-1-root", target_volume_id: "volume-web-1-root" }],
    eligible: true,
  },
};

// Observed operation shapes carried over from the S33 design and the restore flow.
const replaceRunning = {
  id: "0193e0a4-dc90-7460-8df8-449d19556087", kind: "backup.restore", state: "running",
  target: { type: "orb", id: "orb-web-1", name: "web-1" },
  steps: [
    { seq: 3, name: "Overwrite web-1-root", state: "running" },
    { seq: 1, name: "Verify backup and target", state: "done" },
    { seq: 4, name: "Verify restored disk", state: "pending" },
    { seq: 2, name: "Stop web-1", state: "done" },
    { seq: 5, name: "Start web-1", state: "pending" },
  ],
  error: null,
};
const newOrbRunning = {
  id: "0193e0a4-26c4-73a1-9b2f-3d5e77f0c211", kind: "backup.restore", state: "running",
  target: { type: "orb", id: "orb-db-1-restore", name: "db-1-restore" },
  steps: [
    { seq: 2, name: "Allocate the new volumes", state: "running" },
    { seq: 1, name: "Verify backup and target", state: "done" },
    { seq: 3, name: "Copy the manifest files", state: "pending" },
    { seq: 4, name: "Start the new Orb", state: "pending" },
  ],
  error: null,
};
const newOrbSucceeded = {
  ...newOrbRunning, id: "0193e0a4-26c4-73a1-9b2f-3d5e77f0c212", state: "succeeded",
  steps: newOrbRunning.steps.map(step => ({ ...step, state: "done" })),
};
const newOrbFailed = {
  id: "0193e0a4-0b1d-72ec-8749-849f40d709a5", kind: "backup.restore", state: "failed",
  target: { type: "orb", id: "orb-db-1-restore", name: "db-1-restore" },
  steps: [
    { seq: 1, name: "Verify backup and target", state: "done" },
    { seq: 2, name: "Allocate the new volumes", state: "failed", error: "The pool could not allocate space." },
    { seq: 3, name: "Copy the manifest files", state: "skipped" },
    { seq: 4, name: "Start the new Orb", state: "skipped" },
  ],
  error: {
    type: "about:blank", status: 503, title: "Allocation failed", code: "NO_SPACE",
    detail: "The pool could not allocate space.", request_id: "req-87b430bec3a39066",
  },
};

const replaceData = { ...base, progress: { operation: replaceRunning, canView: true, orbName: "web-1" } };
const newOrbData = {
  ...base, progress: { operation: newOrbRunning, canView: true, newOrbName: "db-1-restore", sourceOrbName: "db-1" },
};
const pendingData = { ...base, progress: { operation: null, canView: true, newOrbName: "db-1-restore", sourceOrbName: "db-1" } };

let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/restore-points.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s33",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  const errors = [];
  await page.route("**/api/**", route => route.abort());
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/s10-fixture/restore-points.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.route(url => ["/project/overview/", "/project/backups/restore-points/"].includes(url.pathname), route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">${styles}
      <link rel="stylesheet" href="/s10-fixture/restore-points.css">
      <style>
        .app-shell-search input { width: min(100%, 30rem); color: var(--header-text); background: var(--header-control); }
        @media (width < 48rem) { .app-shell-search { display: none; } }
      </style></head>
      <body><div id="fixture"></div>
      <script>globalThis.s10Fixture = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="/s10-fixture/restore-points.js"></script></body></html>`,
  }));
  await page.goto("/project/overview/");
  const entry = page.getByRole("link", { name: "Backups", exact: true });
  await entry.press("Enter", { timeout: 5000 }).catch(error => {
    throw new Error(`Could not open S10: ${errors.join(", ")}`, { cause: error });
  });
  await expect(page.getByRole("heading", { name: "Restore points", exact: true })).toBeFocused();
  return { requests, errors };
}

const events = page => page.evaluate(() => globalThis.s10Events);
const button = (page, name) => page.getByRole("button", { name, exact: true });
const drawer = page => page.getByRole("dialog", { name: "Restore progress" });

// Entry action for replace: S10 review hands the mode to S21, which submits the replacement.
async function startReplace(page) {
  const opener = button(page, "Restore web-1 from 14 Dec, 03:05");
  await opener.press("Enter");
  await page.getByRole("radio", { name: /Replace web-1’s disks/ }).press("Space");
  const review = page.getByRole("alertdialog", { name: "Replace the disks of web-1?" });
  await expect(review).toBeVisible();
  await button(review, "Replace disks").press("Enter");
  await expect(review).toHaveCount(0);
  return opener;
}

// Entry action for new_orb: S10 submits the accepted draft without a review step.
async function startNewOrb(page) {
  const opener = button(page, "Restore db-1 from Today, 03:12");
  await opener.press("Enter");
  const restore = page.getByRole("dialog", { name: /Restore db-1 from today, 03:12/ });
  await button(restore, "Restore").press("Enter");
  return opener;
}

for (const [name, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`S33 renders the running replace restore in the ${name} layout`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const observations = await mount(page, replaceData);
    const opener = await startReplace(page);
    const panel = drawer(page);
    await expect(panel.getByRole("heading", { name: "Restore progress" })).toBeFocused();
    await expect(panel.getByText("Replace disks on web-1")).toBeVisible();
    await expect(panel.locator(".operation-summary dd").nth(1)).toContainText("Running");
    await expect(panel.getByText("2 of 5")).toBeVisible();
    await expect(panel.getByText(replaceRunning.id)).toBeVisible();
    await expect(panel.getByRole("listitem")).toHaveText([
      "1Verify backup and targetDone", "2Stop web-1Done", "3Overwrite web-1-rootRunning",
      "4Verify restored diskWaiting", "5Start web-1Waiting",
    ]);
    await expect(panel.getByRole("listitem").nth(2)).toHaveAttribute("aria-current", "step");
    await expect(panel.getByText("You can close this panel")).toBeVisible();
    await expect(panel.getByText("The original root disk is being overwritten. Wait for startup.")).toBeVisible();
    await expect(panel).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const box = await panel.boundingBox();
    expect(box).toEqual({ x: Math.max(0, width - 520), y: 48, width: Math.min(width, 520), height: 852 });
    const body = panel.getByRole("region", { name: "Restore operation progress" });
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
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: `.backup-progress ${selector}` });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toContain(family);
      }
      await session.detach();
    }
    const screenshot = await page.screenshot();
    await testInfo.attach(`S33-${name}`, { body: screenshot, contentType: "image/png" });
    if (env.U35_S33_EVIDENCE_DIR) {
      await mkdir(env.U35_S33_EVIDENCE_DIR, { recursive: true });
      await writeFile(join(env.U35_S33_EVIDENCE_DIR, `S33-${name}.png`), screenshot);
    }

    await page.keyboard.press("Tab");
    await expect(panel.getByRole("button", { name: "Close restore progress" })).toBeFocused();
    await view.press("Enter");
    await expect.poll(() => events(page)).toContainEqual({ kind: "viewOperation", operationId: replaceRunning.id });
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(opener).toBeFocused();
    expect(await events(page)).toContainEqual(expect.objectContaining({
      kind: "restoreBackup", backupId: "bk-web1-1",
      request: expect.objectContaining({ mode: "replace", target_orb_id: "orb-web-1" }),
    }));

    // Reload never redispatches: the owner-driven drawer stays closed and no write is replayed.
    await page.reload();
    await expect(page.getByRole("heading", { name: "Restore points", exact: true })).toBeFocused();
    await expect(drawer(page)).toHaveCount(0);
    expect(await events(page)).toEqual([]);
    expect(observations).toEqual({ requests: [], errors: [] });
  });
}

test("S33 renders the running new-Orb restore and distinguishes it from the source", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const observations = await mount(page, newOrbData);
  const opener = await startNewOrb(page);
  const panel = drawer(page);
  await expect(panel.getByRole("heading", { name: "Restore progress" })).toBeFocused();
  await expect(panel.getByText("Restore to db-1-restore")).toBeVisible();
  await expect(panel.getByText("db-1 keeps running untouched while the restore writes to the new Orb.")).toBeVisible();
  await expect(panel.getByText("1 of 4")).toBeVisible();
  await expect(panel.getByRole("listitem")).toHaveText([
    "1Verify backup and targetDone", "2Allocate the new volumesRunning",
    "3Copy the manifest filesWaiting", "4Start the new OrbWaiting",
  ]);
  await expect(button(panel, "Close")).toBeVisible();
  await button(panel, "Close").press("Enter");
  await expect(panel).toHaveCount(0);
  await expect(opener).toBeFocused();
  expect(await events(page)).toContainEqual({
    kind: "restoreBackup", projectId: base.projectId, backupId: "bk-db1-1",
    mode: "new_orb", new_orb_name: "db-1-restore", node_id: "node-forge-1",
  });
  expect(observations).toEqual({ requests: [], errors: [] });
});

test("S33 follows owner updates from pending to failed and to succeeded", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const observations = await mount(page, pendingData);
  await startNewOrb(page);
  const panel = drawer(page);
  await expect(panel.locator(".operation-summary dd").nth(1)).toContainText("Pending");
  await expect(panel.getByText("Unknown", { exact: true })).toBeVisible();
  await expect(panel.locator(".operation-summary dd").nth(3)).toContainText("Pending");
  await expect(panel.getByText("Waiting for operation progress…")).toBeVisible();

  await page.evaluate(operation => globalThis.s33UpdateOperation(operation), newOrbFailed);
  const alert = panel.getByRole("alert");
  await expect(alert).toContainText("What to do next");
  await expect(alert).toContainText("The pool could not allocate space.");
  await expect(panel.locator("code", { hasText: "req-87b430bec3a39066" })).toBeVisible();
  await expect(panel.locator(".operation-summary dd").nth(1)).toContainText("Failed");
  await expect(panel.getByRole("listitem")).toHaveText([
    "1Verify backup and targetDone", "2Allocate the new volumesFailed",
    "3Copy the manifest filesSkipped", "4Start the new OrbSkipped",
  ]);
  await expect(panel.getByRole("listitem").nth(1)).toHaveAttribute("data-state", "failed");
  const view = panel.getByRole("button", { name: "View operation" });
  await expect(view).toBeEnabled();
  await view.press("Enter");
  await expect.poll(() => events(page)).toContainEqual({ kind: "viewOperation", operationId: newOrbFailed.id });

  await page.evaluate(operation => globalThis.s33UpdateOperation(operation), newOrbSucceeded);
  await expect(panel.locator(".operation-summary dd").nth(1)).toContainText("Succeeded");
  await expect(panel.getByText("4 of 4")).toBeVisible();
  await expect(panel.getByText("You can close this panel")).toHaveCount(0);
  expect(observations).toEqual({ requests: [], errors: [] });
});

test("S33 withholds View operation when the owner has no read access", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const observations = await mount(page, {
    ...base, progress: { operation: newOrbRunning, canView: false, newOrbName: "db-1-restore", sourceOrbName: "db-1" },
  });
  await startNewOrb(page);
  const panel = drawer(page);
  const view = panel.getByRole("button", { name: "View operation" });
  await expect(view).toHaveAttribute("aria-disabled", "true");
  await view.press("Enter");
  expect(await events(page)).not.toContainEqual(expect.objectContaining({ kind: "viewOperation" }));
  await button(panel, "Close").press("Enter");
  await expect(panel).toHaveCount(0);
  expect(observations).toEqual({ requests: [], errors: [] });
});

// S34 continues the reviewed replace example from the S34 design PNG: the stop step fails,
// the overwrite and restart steps are skipped, and the request ID stays available.
const replaceFailed = {
  id: "0193e0a4-0b1d-72ec-8765-849f40d709a5", kind: "backup.restore", state: "failed",
  target: { type: "orb", id: "orb-web-1", name: "web-1" },
  steps: [
    { seq: 1, name: "Verify backup and target", state: "done" },
    { seq: 2, name: "Stop web-1", state: "failed", error: "The node stopped answering." },
    { seq: 3, name: "Overwrite web-1-root", state: "skipped" },
    { seq: 4, name: "Start web-1", state: "skipped" },
  ],
  error: {
    type: "about:blank", status: 503, title: "Node unreachable", code: "NODE_UNAVAILABLE",
    detail: "Node unreachable. Check web-1's state before retrying.", request_id: "req-87b430bec3a39066",
  },
};
const failedReplaceData = {
  ...base, progress: { operation: replaceRunning, canView: true, showFailureDrawer: true, orbName: "web-1" },
};
const failedDrawer = page => page.getByRole("dialog", { name: "Restore failed" });

for (const [name, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`S34 shows the failed replace restore in the ${name} layout`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const observations = await mount(page, failedReplaceData);
    const opener = await startReplace(page);
    const progress = page.getByRole("dialog", { name: "Restore progress" });
    await expect(progress.getByRole("heading", { name: "Restore progress" })).toBeFocused();
    await page.evaluate(operation => globalThis.s33UpdateOperation(operation), replaceFailed);
    await expect(progress).toHaveCount(0);

    const panel = failedDrawer(page);
    await expect(panel.getByRole("heading", { name: "Restore failed" })).toBeFocused();
    await expect(panel.getByText("Operation summary")).toBeVisible();
    await expect(panel.getByText("Replace disks on web-1")).toBeVisible();
    await expect(panel.locator(".operation-summary dd").nth(1)).toContainText("Failed");
    await expect(panel.getByText("1 of 4")).toBeVisible();
    await expect(panel.getByText(replaceFailed.id)).toBeVisible();
    await expect(panel.getByRole("listitem")).toHaveText([
      "1Verify backup and targetDone", "2Stop web-1Failed",
      "3Overwrite web-1-rootSkipped", "4Start web-1Skipped",
    ]);
    const failedStep = panel.getByRole("listitem").nth(1);
    await expect(failedStep).toHaveAttribute("data-state", "failed");
    await expect(failedStep).toHaveAttribute("aria-current", "step");
    const alert = panel.getByRole("alert");
    await expect(alert.getByText("What to do next")).toBeVisible();
    await expect(alert.getByText("Node unreachable. Check web-1's state before retrying.")).toBeVisible();
    await expect(panel.getByText("Request ID", { exact: true })).toBeVisible();
    await expect(panel.locator("code", { hasText: "req-87b430bec3a39066" })).toBeVisible();
    await expect(alert.getByText("req-87b430bec3a39066")).toHaveCount(0);
    await expect(panel).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await panel.boundingBox()).toEqual({
      x: Math.max(0, width - 520), y: 48, width: Math.min(width, 520), height: 852,
    });
    const body = panel.getByRole("region", { name: "Restore operation failure" });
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
    const screenshot = await page.screenshot();
    await testInfo.attach(`S34-${name}`, { body: screenshot, contentType: "image/png" });
    if (env.U35_S34_EVIDENCE_DIR) {
      await mkdir(env.U35_S34_EVIDENCE_DIR, { recursive: true });
      await writeFile(join(env.U35_S34_EVIDENCE_DIR, `S34-${name}.png`), screenshot);
    }

    await page.keyboard.press("Tab");
    await expect(panel.getByRole("button", { name: "Close restore failed" })).toBeFocused();
    await view.press("Enter");
    await expect.poll(() => events(page)).toContainEqual({ kind: "viewOperation", operationId: replaceFailed.id });
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(opener).toBeFocused();
    expect(await events(page)).toContainEqual(expect.objectContaining({
      kind: "restoreBackup", backupId: "bk-web1-1",
      request: expect.objectContaining({ mode: "replace", target_orb_id: "orb-web-1" }),
    }));

    // Reload never redispatches: the owner-driven drawer stays closed and no write is replayed.
    await page.reload();
    await expect(page.getByRole("heading", { name: "Restore points", exact: true })).toBeFocused();
    await expect(failedDrawer(page)).toHaveCount(0);
    expect(await events(page)).toEqual([]);
    expect(observations).toEqual({ requests: [], errors: [] });
  });
}

test("S34 withholds View operation when the owner has no read access", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const observations = await mount(page, {
    ...base, progress: { operation: replaceRunning, canView: false, showFailureDrawer: true, orbName: "web-1" },
  });
  const opener = await startReplace(page);
  await expect(page.getByRole("dialog", { name: "Restore progress" })).toBeVisible();
  await page.evaluate(operation => globalThis.s33UpdateOperation(operation), replaceFailed);
  const panel = failedDrawer(page);
  const view = panel.getByRole("button", { name: "View operation" });
  await expect(view).toHaveAttribute("aria-disabled", "true");
  await view.press("Enter");
  expect(await events(page)).not.toContainEqual(expect.objectContaining({ kind: "viewOperation" }));
  await button(panel, "Close").press("Enter");
  await expect(panel).toHaveCount(0);
  await expect(opener).toBeFocused();
  expect(observations).toEqual({ requests: [], errors: [] });
});

test("S34 follows a different operation and omits the missing request ID", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const failedNewOrb = {
    ...newOrbFailed,
    id: "0193e0a4-0b1d-72ec-8749-849f40d709a6",
    target: { type: "orb", id: "orb-web-2-restore", name: "web-2-restore" },
    error: { ...newOrbFailed.error, request_id: undefined },
  };
  const observations = await mount(page, {
    ...base,
    progress: {
      operation: newOrbRunning, canView: false, showFailureDrawer: true,
      newOrbName: "web-2-restore", sourceOrbName: "db-1",
    },
  });
  const opener = await startNewOrb(page);
  await expect(page.getByRole("dialog", { name: "Restore progress" })).toBeVisible();
  await page.evaluate(operation => globalThis.s33UpdateOperation(operation), failedNewOrb);
  const panel = failedDrawer(page);
  await expect(panel.getByText("Restore to web-2-restore")).toBeVisible();
  await expect(panel.getByText(failedNewOrb.id)).toBeVisible();
  await expect(panel.getByText("1 of 4")).toBeVisible();
  await expect(panel.getByRole("listitem")).toHaveText([
    "1Verify backup and targetDone", "2Allocate the new volumesFailed",
    "3Copy the manifest filesSkipped", "4Start the new OrbSkipped",
  ]);
  await expect(panel.getByRole("alert")).toContainText("The pool could not allocate space.");
  await expect(panel.getByText("Request ID", { exact: true })).toHaveCount(0);
  const view = panel.getByRole("button", { name: "View operation" });
  await expect(view).toHaveAttribute("aria-disabled", "true");

  await page.evaluate(operation => globalThis.s33UpdateOperation(operation), { ...failedNewOrb, steps: [], error: null });
  await expect(panel.getByText("Unknown", { exact: true })).toBeVisible();
  await expect(panel.getByText("No steps recorded for this operation.")).toBeVisible();
  await expect(panel.getByRole("alert")).toContainText("No failure details were recorded for this restore.");
  await button(panel, "Close").press("Enter");
  await expect(panel).toHaveCount(0);
  await expect(opener).toBeFocused();
  expect(await events(page)).not.toContainEqual(expect.objectContaining({ kind: "viewOperation" }));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Restore points", exact: true })).toBeFocused();
  await expect(failedDrawer(page)).toHaveCount(0);
  expect(await events(page)).toEqual([]);
  expect(observations).toEqual({ requests: [], errors: [] });
});
