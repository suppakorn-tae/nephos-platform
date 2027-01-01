// Exercises U33-S29 over S6 with synthetic acceptance and observed operation states.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const running = {
  id: "0193e0a4-10f5-7795-813c-eb7cd479907b",
  target: { type: "volume", id: "volume-dev-1-root", name: "dev-1-root" },
  state: "running",
  steps: [
    { seq: 3, name: "Roll back the disk", state: "running" },
    { seq: 1, name: "Check the restore point", state: "done" },
    { seq: 4, name: "Check disk state", state: "pending" },
    { seq: 2, name: "Confirm the Orb is stopped", state: "done" },
  ],
};
const reference = { operation: running, useAlternate: false, canRollback: true, canViewOperation: true };
const failed = {
  id: "0193e0a4-b6d4-4f52-9c67-2ab34bcd5e81",
  target: { type: "volume", id: "volume-train-data", name: "train-data" },
  state: "failed",
  steps: [
    { seq: 1, name: "Restore the data volume", state: "failed", error: "The node stopped reporting disk state." },
    { seq: 2, name: "Verify data volume", state: "skipped" },
  ],
  error: {
    type: "about:blank", status: 503, title: "Node unavailable", code: "NODE_UNAVAILABLE",
    detail: "The operation could not verify the restored disk.",
    request_id: "5ad2f8c0-31b7-4e64-8d92-0c7e6a1f2b43",
  },
};
const resumed = { operation: failed, useAlternate: true, canRollback: false, canViewOperation: true, resume: true };

const path = "/test-rollback-progress/";
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/rollback-progress.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s29-fixture",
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
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>S29 Rollback progress</title>
      ${styles}<link rel="stylesheet" href="${path}rollback-progress.css"></head><body>
      <div id="fixture"></div><script>globalThis.s29Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}rollback-progress.js"></script></body></html>` });
    const filename = pathname.startsWith(path) && pathname.slice(path.length);
    if (Object.hasOwn(assets, filename)) return route.fulfill({
      contentType: filename.endsWith(".js") ? "text/javascript" : "text/css", body: assets[filename],
    });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const panel = page => page.getByRole("dialog", { name: "Rollback progress" });
const rollback = (page, volume, snapshot) => page.getByRole("row")
  .filter({ has: page.getByRole("cell", { name: volume, exact: true }) })
  .getByRole("button", { name: `Roll back ${snapshot}`, exact: true });
const view = drawer => drawer.getByRole("button", { name: "View operation" });
const close = drawer => drawer.getByRole("button", { name: "Close", exact: true });
const actions = page => page.evaluate(() => globalThis.s29Actions);

for (const width of [1440, 320]) {
  for (const theme of ["light", "dark"]) {
    test(`S29 follows the S6 rollback action at ${width}px in ${theme} theme`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      const requests = await mount(page);
      const entry = rollback(page, "dev-1-root", "before-upgrade");
      const drawer = panel(page);
      await expect(drawer).toHaveCount(0);
      await entry.focus();
      await page.keyboard.press("Enter");

      const headerClose = drawer.getByRole("button", { name: "Close rollback progress" });
      const details = drawer.getByRole("region", { name: "Rollback progress details" });
      await expect(drawer.getByRole("heading", { name: "Rollback progress" })).toBeFocused();
      await expect(drawer).toHaveAccessibleDescription("Operation summary");
      await expect(drawer.getByText("Restore dev-1-root", { exact: true })).toBeVisible();
      await expect(drawer.getByText("2 of 4")).toBeVisible();
      await expect(drawer.getByText(running.id)).toBeVisible();
      const steps = drawer.getByRole("listitem");
      await expect(steps).toHaveText([
        /Check the restore point\s*Done/, /Confirm the Orb is stopped\s*Done/,
        /Roll back the disk\s*Running/, /Check disk state\s*Waiting/,
      ]);
      await expect(steps.nth(2)).toHaveAttribute("aria-current", "step");
      await expect(drawer.getByText("You can close this panel")).toBeVisible();
      await expect(drawer.getByText("Changes made after the snapshot are discarded for this disk.")).toBeVisible();
      await expect(drawer).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
      expect(await drawer.boundingBox()).toEqual(width === 320
        ? { x: 0, y: 0, width: 320, height: 900 }
        : { x: 920, y: 48, width: 520, height: 852 });
      expect(await details.evaluate(region => region.scrollWidth <= region.clientWidth)).toBe(true);
      for (const control of [headerClose, close(drawer), view(drawer)]) {
        await expect(control).toBeVisible();
        if (width === 320) expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }

      await page.evaluate(() => globalThis.document.fonts.ready);
      if (width === 1440 && theme === "light") {
        const session = await page.context().newCDPSession(page);
        await session.send("DOM.enable");
        await session.send("CSS.enable");
        const { root } = await session.send("DOM.getDocument");
        for (const [selector, family] of [[".rollback-progress h2", /^Inter/], [".rollback-progress code", /^IBM Plex Mono$/]]) {
          const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
          const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
          expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(family)]));
        }
        await session.detach();
      }
      const screenshot = testInfo.outputPath(`S29-rollback-progress-${width}-${theme}.png`);
      await page.screenshot({ path: screenshot });
      await testInfo.attach("S29 rollback progress", { path: screenshot, contentType: "image/png" });

      for (const control of [headerClose, details, close(drawer), view(drawer)]) {
        await page.keyboard.press("Tab");
        await expect(control).toBeFocused();
      }
      await page.keyboard.press("Enter");
      expect(await actions(page)).toEqual([{ snapshot: "snapshot-upgrade-root" }, { operation: running.id }]);
      await page.keyboard.press("Escape");
      await expect(drawer).toHaveCount(0);
      await expect(entry).toBeFocused();
      await page.reload();
      await expect(entry).toBeEnabled();
      await expect(drawer).toHaveCount(0);
      expect(await actions(page)).toEqual([]);
      expect(requests).toEqual([]);
    });
  }
}

test("S29 resumes an observed failure for a viewer without dispatching rollback", async ({ page }) => {
  const requests = await mount(page, resumed);
  await expect(panel(page).getByText(failed.id)).toBeVisible();
  await page.reload();

  const drawer = panel(page);
  await expect(drawer.getByText("Restore train-data", { exact: true })).toBeVisible();
  await expect(drawer.getByText("0 of 2")).toBeVisible();
  const step = drawer.getByRole("listitem").first();
  await expect(step).toHaveAttribute("aria-current", "step");
  await expect(step).toContainText(failed.steps[0].error);
  await expect(drawer.getByRole("listitem").last()).toContainText("Skipped");
  const alert = drawer.getByRole("alert");
  await expect(alert).toContainText("Rollback failed");
  await expect(alert).toContainText(failed.error.detail);
  await expect(alert).toContainText(`Request ID ${failed.error.request_id}`);
  expect(await actions(page)).toEqual([]);
  await view(drawer).click();
  await close(drawer).click();
  await expect(drawer).toHaveCount(0);

  const entry = rollback(page, "train-data", "weekly-1209");
  await expect(entry).toBeDisabled();
  await entry.press("Enter");
  await expect(drawer).toHaveCount(0);
  expect(await actions(page)).toEqual([{ operation: failed.id }]);
  expect(requests).toEqual([]);
});

test("S29 withholds the operation when the owner denies read access", async ({ page }) => {
  const requests = await mount(page, { ...resumed, canViewOperation: false });
  const drawer = panel(page);
  await expect(drawer.getByText("You don’t have access to this operation.")).toBeVisible();
  await expect(drawer.getByText(failed.id)).toHaveCount(0);
  await expect(drawer.getByText("Restore train-data")).toHaveCount(0);
  await expect(view(drawer)).toBeDisabled();
  await view(drawer).press("Enter");
  expect(await actions(page)).toEqual([]);
  await drawer.getByRole("button", { name: "Close rollback progress" }).click();
  await expect(drawer).toHaveCount(0);
  expect(requests).toEqual([]);
});
