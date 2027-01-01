// Checks S27 from snapshot confirmation through dismissal or an observed operation read.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const volume = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", name: "train-data",
  node: { id: "node-forge-1", name: "forge-1" }, pool: { id: "pool-nvme", name: "nvme-thin" },
};
const running = {
  id: "0193e0a4-8e91-7c58-8443-a732f873b239",
  target: { type: "volume", id: volume.id, name: volume.name },
  state: "running",
  steps: [
    { seq: 2, name: "Create the snapshot", state: "running" },
    { seq: 3, name: "Record the restore point", state: "pending" },
    { seq: 1, name: "Check thin pool", state: "done" },
  ],
};
const reference = {
  project: { id: "project-ml", name: "ml · Model training" }, volume, operation: running,
  attachedTo: { id: "orb-train-3", name: "train-3" },
  idempotencyKey: "be437f3e-5634-48be-9888-ec164d7b9467", canCreate: true, canViewOperation: true,
};
const archive = { ...volume, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", name: "archive-data" };
const failed = {
  id: "73612438-1cf4-4d27-a193-5519ed537efb",
  target: { type: "volume", id: archive.id, name: archive.name },
  state: "failed",
  steps: [
    { seq: 1, name: "Check archive pool", state: "failed", error: "The storage pool stopped responding." },
    { seq: 2, name: "Save archive snapshot", state: "skipped" },
  ],
  error: {
    type: "about:blank", status: 503, title: "Storage unavailable", code: "STORAGE_UNAVAILABLE",
    detail: "Lost contact with the storage node.", request_id: "0e8a172b-da6c-4a36-9e9a-dc54124d7e40",
  },
};
const alternate = { ...reference, volume: archive, operation: failed, resume: true, canCreate: false };

const path = "/test-snapshot-creation/";
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/snapshot-creation.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s27-fixture",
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
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>S27 Snapshot creation</title>
      ${styles}<link rel="stylesheet" href="${path}snapshot-creation.css"></head><body>
      <div id="fixture"></div><script>globalThis.s27Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}snapshot-creation.js"></script></body></html>` });
    const filename = pathname.startsWith(path) && pathname.slice(path.length);
    if (Object.hasOwn(assets, filename)) return route.fulfill({
      contentType: filename.endsWith(".js") ? "text/javascript" : "text/css", body: assets[filename],
    });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const panel = page => page.getByRole("dialog", { name: "Snapshot creation" });
const takeSnapshot = scope => scope.getByRole("button", { name: "Take snapshot", exact: true });
const view = dialog => dialog.getByRole("button", { name: "View operation" });
const close = dialog => dialog.getByRole("button", { name: "Close", exact: true });
const actions = page => page.evaluate(() => globalThis.s27Actions);

async function confirmSnapshot(page) {
  await takeSnapshot(page).press("Enter");
  const review = page.getByRole("dialog", { name: "Volume snapshot" });
  const name = review.getByRole("textbox", { name: "Name" });
  await expect(name).toBeFocused();
  await name.fill("before-training");
  await takeSnapshot(review).press("Enter");
  await expect(review).toHaveCount(0);
}

for (const [width, theme] of [[1440, "light"], [1440, "dark"], [320, "light"], [320, "dark"]]) {
  test(`S27 follows S14 acceptance at ${width}px in ${theme} theme`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const requests = await mount(page);
    const dialog = panel(page);
    await expect(dialog).toHaveCount(0);
    await confirmSnapshot(page);

    const headerClose = dialog.getByRole("button", { name: "Close snapshot creation" });
    const details = dialog.getByRole("region", { name: "Snapshot creation details" });
    await expect(dialog).toHaveAccessibleDescription("Operation summary");
    await expect(dialog.getByRole("heading", { name: "Snapshot creation" })).toBeFocused();
    await expect(dialog.getByText("Snapshot train-data", { exact: true })).toBeVisible();
    await expect(dialog.locator(".status-badge")).toHaveText("Running");
    await expect(dialog.getByText("1 of 3")).toBeVisible();
    await expect(dialog.getByText(running.id)).toBeVisible();
    const steps = dialog.getByRole("listitem");
    await expect(steps).toHaveText([
      /Check thin pool\s*Done/, /Create the snapshot\s*Running/, /Record the restore point\s*Waiting/,
    ]);
    await expect(steps.nth(1)).toHaveAttribute("aria-current", "step");
    await expect(dialog.getByText("You can close this panel")).toBeVisible();
    await expect(dialog.getByText("The volume remains attached to train-3 during the snapshot.")).toBeVisible();
    await expect(dialog).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await dialog.boundingBox()).toEqual(width === 320
      ? { x: 0, y: 0, width: 320, height: 900 }
      : { x: 920, y: 48, width: 520, height: 852 });
    expect(await details.evaluate(region => region.scrollWidth)).toBe(await details.evaluate(region => region.clientWidth));
    if (width === 320) {
      for (const control of [headerClose, close(dialog), view(dialog)]) {
        expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
    }
    await page.evaluate(() => globalThis.document.fonts.ready);
    if (width === 1440 && theme === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".snapshot-creation h2", /^Inter/], [".snapshot-creation code", /^IBM Plex Mono$/]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(family)]));
      }
      await session.detach();
    }
    const capture = testInfo.outputPath(`S27-${width}-${theme}.png`);
    await page.screenshot({ path: capture });
    await testInfo.attach(`S27 ${width}px ${theme}`, { path: capture, contentType: "image/png" });

    for (const control of [headerClose, details, close(dialog), view(dialog)]) {
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
    }
    await page.keyboard.press("Enter");
    expect(await actions(page)).toEqual([
      { project: reference.project.id, volume: volume.id, idempotency_key: reference.idempotencyKey, body: { name: "before-training" } },
      { operation: running.id },
    ]);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(takeSnapshot(page)).toBeFocused();
    await page.reload();
    await expect(takeSnapshot(page)).toBeEnabled();
    await expect(dialog).toHaveCount(0);
    expect(await actions(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("S27 resumes an observed failure for a viewer without replaying creation", async ({ page }) => {
  const requests = await mount(page, alternate);
  const dialog = panel(page);
  await expect(dialog.getByText("Snapshot archive-data", { exact: true })).toBeVisible();
  await expect(dialog.getByText("0 of 2")).toBeVisible();
  await expect(dialog.getByText(failed.id)).toBeVisible();
  const step = dialog.getByRole("listitem").first();
  await expect(step).toHaveAttribute("aria-current", "step");
  await expect(step).toContainText(failed.steps[0].error);
  await expect(dialog.getByRole("listitem").last()).toContainText("Skipped");
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText("Snapshot creation failed");
  await expect(alert).toContainText(failed.error.detail);
  await expect(alert).toContainText(`Request ID ${failed.error.request_id}`);
  await page.reload();
  await expect(dialog.getByText(failed.id)).toBeVisible();
  expect(await actions(page)).toEqual([]);
  await view(dialog).click();
  expect(await actions(page)).toEqual([{ operation: failed.id }]);
  await close(dialog).click();
  await expect(dialog).toHaveCount(0);
  await expect(takeSnapshot(page)).toBeDisabled();
  expect(requests).toEqual([]);
});

test("S27 hides the operation and disables navigation when read access is denied", async ({ page }) => {
  const requests = await mount(page, { ...alternate, canViewOperation: false });
  const dialog = panel(page);
  await expect(dialog.getByText("You don’t have access to this operation.")).toBeVisible();
  await expect(dialog.getByText(failed.id)).toHaveCount(0);
  await expect(dialog.getByText("Snapshot archive-data")).toHaveCount(0);
  await expect(view(dialog)).toBeDisabled();
  await view(dialog).press("Enter");
  expect(await actions(page)).toEqual([]);
  await dialog.getByRole("button", { name: "Close snapshot creation" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(takeSnapshot(page)).toBeDisabled();
  expect(requests).toEqual([]);
});
