// Checks S28 from the S15 deleteSnapshot acceptance through dismissal, an observed
// failure read and a denied read. U33-S28. Render-only: the fixture owner records
// intents and makes no network calls; reloading never replays the deletion.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const snapshot = {
  id: "snapshot-clean-install", name: "clean-install",
  volume: { id: "volume-dev-1-root", name: "dev-1-root" }, etag: '"snap-clean-install-1"',
};
const running = {
  id: "0193e0a4-dda3-7862-89e9-a3511073ad65",
  target: { type: "snapshot", id: snapshot.id, name: snapshot.name },
  state: "running",
  // Out of order on purpose: the drawer sorts the observed steps by seq.
  steps: [
    { seq: 2, name: "Remove snapshot volume", state: "running" },
    { seq: 3, name: "Refresh pool usage", state: "pending" },
    { seq: 1, name: "Check references", state: "done" },
  ],
};
const reference = {
  project: "project-ml", snapshot, operation: running,
  useAlternate: false, canDelete: true, canViewOperation: true,
};
const deleteIntent = { projectId: "project-ml", snapshotId: "snapshot-clean-install", ifMatch: '"snap-clean-install-1"' };
const alternateSnapshot = {
  id: "snapshot-weekly-1209", name: "weekly-1209",
  volume: { id: "volume-train-data", name: "train-data" }, etag: '"snap-weekly-1209-1"',
};
const failed = {
  id: "0193e0a4-b6d4-4f52-9c67-2ab34bcd5e81",
  target: { type: "snapshot", id: alternateSnapshot.id, name: alternateSnapshot.name },
  state: "failed",
  steps: [
    { seq: 1, name: "Check references", state: "failed", error: "An open restore point still references the snapshot." },
    { seq: 2, name: "Remove snapshot volume", state: "skipped" },
  ],
  error: {
    type: "about:blank", status: 409, title: "Conflict", code: "RESOURCE_IN_USE",
    detail: "The snapshot is still referenced by an open restore point.",
    request_id: "5ad2f8c0-31b7-4e64-8d92-0c7e6a1f2b43",
  },
};
const alternate = { ...reference, snapshot: alternateSnapshot, operation: failed, useAlternate: true };

const path = "/test-snapshot-deletion/";
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/snapshot-deletion.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s28-fixture",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data = reference) {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname === "/api" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>S28 Snapshot deletion</title>
      ${styles}<link rel="stylesheet" href="${path}snapshot-deletion.css"></head><body>
      <div id="fixture"></div><script>globalThis.s28Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}snapshot-deletion.js"></script></body></html>` });
    const filename = pathname.startsWith(path) && pathname.slice(path.length);
    if (Object.hasOwn(assets, filename)) return route.fulfill({
      contentType: filename.endsWith(".js") ? "text/javascript" : "text/css", body: assets[filename],
    });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const panel = page => page.getByRole("dialog", { name: "Snapshot deletion" });
const review = page => page.getByRole("alertdialog", { name: /Delete/ });
const rowDelete = (page, name) => page.getByRole("button", { name: `Delete ${name}`, exact: true });
const view = dialog => dialog.getByRole("button", { name: "View operation" });
const close = dialog => dialog.getByRole("button", { name: "Close", exact: true });
const actions = page => page.evaluate(() => globalThis.s28Actions);

async function capture(page, testInfo, name) {
  const filename = `S28-snapshot-deletion-${name}.png`;
  const directory = env.U33_S28_EVIDENCE_DIR;
  if (directory) {
    await mkdir(directory, { recursive: true });
    await page.screenshot({ path: join(directory, filename) });
    await testInfo.attach(name, { path: join(directory, filename), contentType: "image/png" });
  } else {
    await page.screenshot({ path: testInfo.outputPath(filename) });
    await testInfo.attach(name, { path: testInfo.outputPath(filename), contentType: "image/png" });
  }
}

for (const [width, theme] of [[1440, "light"], [1440, "dark"], [320, "light"], [320, "dark"]]) {
  test(`S28 follows S15 acceptance at ${width}px in ${theme} theme`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const requests = await mount(page);
    const drawer = panel(page);
    await expect(drawer).toHaveCount(0);
    const entry = rowDelete(page, "clean-install");
    await entry.click();
    const check = review(page);
    await expect(check.getByRole("heading", { name: "Delete clean-install?", exact: true })).toBeVisible();
    await check.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(check).toHaveCount(0);

    const headerClose = drawer.getByRole("button", { name: "Close snapshot deletion" });
    const details = drawer.getByRole("region", { name: "Snapshot deletion details" });
    await expect(drawer).toHaveAccessibleDescription("Operation summary");
    await expect(drawer.getByRole("heading", { name: "Snapshot deletion" })).toBeFocused();
    await expect(drawer.getByText("Delete clean-install", { exact: true })).toBeVisible();
    await expect(drawer.locator(".status-badge")).toHaveText("Running");
    await expect(drawer.getByText("1 of 3")).toBeVisible();
    await expect(drawer.getByText(running.id)).toBeVisible();
    const steps = drawer.getByRole("listitem");
    await expect(steps).toHaveText([
      /Check references\s*Done/, /Remove snapshot volume\s*Running/, /Refresh pool usage\s*Waiting/,
    ]);
    await expect(steps.nth(1)).toHaveAttribute("aria-current", "step");
    await expect(drawer.getByText("You can close this panel")).toBeVisible();
    await expect(drawer.getByText("Space shared with other disks remains allocated.")).toBeVisible();
    await expect(drawer).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await drawer.boundingBox()).toEqual(width === 320
      ? { x: 0, y: 0, width: 320, height: 900 }
      : { x: 920, y: 48, width: 520, height: 852 });
    expect(await details.evaluate(region => region.scrollWidth)).toBe(await details.evaluate(region => region.clientWidth));
    if (width === 320) {
      for (const control of [headerClose, close(drawer), view(drawer)]) {
        expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
    }
    await page.evaluate(() => globalThis.document.fonts.ready);
    if (width === 1440 && theme === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".snapshot-deletion h2", /^Inter/], [".snapshot-deletion code", /^IBM Plex Mono$/]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(family)]));
      }
      await session.detach();
    }
    await capture(page, testInfo, `${width}-${theme}`);

    for (const control of [headerClose, details, close(drawer), view(drawer)]) {
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
    }
    await page.keyboard.press("Enter");
    expect(await actions(page)).toEqual([deleteIntent, { operation: running.id }]);
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(entry).toBeFocused();
    await page.reload();
    await expect(panel(page)).toHaveCount(0);
    await expect(rowDelete(page, "clean-install")).toBeEnabled();
    expect(await actions(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("S28 follows the selected row and dataset into the observed failure", async ({ page }) => {
  const requests = await mount(page, alternate);
  const entry = rowDelete(page, "weekly-1209");
  await entry.click();
  const check = review(page);
  await expect(check.getByRole("heading", { name: "Delete weekly-1209?", exact: true })).toBeVisible();
  await check.getByRole("button", { name: "Delete", exact: true }).click();
  const drawer = panel(page);
  await expect(drawer.getByText("Delete weekly-1209", { exact: true })).toBeVisible();
  await expect(drawer.getByText("0 of 2")).toBeVisible();
  await expect(drawer.getByText(failed.id)).toBeVisible();
  const step = drawer.getByRole("listitem").first();
  await expect(step).toHaveAttribute("aria-current", "step");
  await expect(step).toContainText(failed.steps[0].error);
  await expect(drawer.getByRole("listitem").last()).toContainText("Skipped");
  const alert = drawer.getByRole("alert");
  await expect(alert).toContainText("Snapshot deletion failed");
  await expect(alert).toContainText(failed.error.detail);
  await expect(alert).toContainText(`Request ID ${failed.error.request_id}`);
  await close(drawer).click();
  await expect(drawer).toHaveCount(0);
  await expect(entry).toBeFocused();
  expect(requests).toEqual([]);
});

test("S28 resumes an observed failure after reload without replaying deletion", async ({ page }) => {
  const requests = await mount(page, { ...alternate, resume: true });
  const drawer = panel(page);
  await expect(drawer.getByText(failed.id)).toBeVisible();
  await page.reload();
  await expect(panel(page).getByText(failed.id)).toBeVisible();
  expect(await actions(page)).toEqual([]);
  await view(panel(page)).click();
  expect(await actions(page)).toEqual([{ operation: failed.id }]);
  await close(panel(page)).click();
  await expect(panel(page)).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("S28 hides the operation and disables navigation when read access is denied", async ({ page }) => {
  const requests = await mount(page, { ...reference, resume: true, canViewOperation: false });
  const drawer = panel(page);
  await expect(drawer.getByText("You don’t have access to this operation.")).toBeVisible();
  await expect(drawer.getByText(running.id)).toHaveCount(0);
  await expect(drawer.getByText("Delete clean-install")).toHaveCount(0);
  await expect(view(drawer)).toBeDisabled();
  await view(drawer).press("Enter");
  expect(await actions(page)).toEqual([]);
  await drawer.getByRole("button", { name: "Close snapshot deletion" }).click();
  await expect(drawer).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("a viewer sees the permission notice and never mounts the deletion", async ({ page }) => {
  const requests = await mount(page, { ...reference, canDelete: false });
  const entry = rowDelete(page, "clean-install");
  await entry.click();
  const check = review(page);
  await expect(check.getByRole("status")).toContainText("You don’t have permission to delete this snapshot.");
  const remove = check.getByRole("button", { name: "Delete", exact: true });
  await expect(remove).toHaveAttribute("aria-disabled", "true");
  await remove.dispatchEvent("click");
  expect(await actions(page)).toEqual([]);
  await expect(panel(page)).toHaveCount(0);
  expect(requests).toEqual([]);
});
