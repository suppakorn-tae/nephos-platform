// Checks S26’s render-only operation states and responsive drawer over S3.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const volume = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", name: "train-data" };
const running = {
  id: "0193e0a4-a0e6-7cd0-81fb-2fdc37d2643b",
  target: { type: "volume", ...volume },
  state: "running",
  steps: [
    { seq: 3, name: "Notify the VM of the new size", state: "running" },
    { seq: 1, name: "Check quota", state: "done" },
    { seq: 4, name: "Verify disk capacity", state: "pending" },
    { seq: 2, name: "Extend the thin volume", state: "done" },
  ],
};
const reference = { volume, operation: running, requestedSizeGiB: 600, canGrow: true, canViewOperation: true };
const archive = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", name: "archive-data" };
const failed = {
  id: "73612438-1cf4-4d27-a193-5519ed537efb",
  target: { type: "volume", ...archive },
  state: "failed",
  steps: [
    { seq: 1, name: "Check pool capacity", state: "done" },
    { seq: 2, name: "Resize archive disk", state: "failed", error: "The pool could not allocate space." },
    { seq: 3, name: "Check the guest device", state: "skipped" },
  ],
  error: {
    type: "about:blank", status: 503, title: "Storage unavailable", code: "STORAGE_UNAVAILABLE",
    detail: "Lost contact with the storage node.", request_id: "0e8a172b-da6c-4a36-9e9a-dc54124d7e40",
  },
};

const path = "/test-growth-progress/";
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/growth-progress.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s26-fixture",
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
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>S26 Growth progress</title>
      ${styles}<link rel="stylesheet" href="${path}growth-progress.css"></head><body>
      <div id="fixture"></div><script>globalThis.s26Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}growth-progress.js"></script></body></html>` });
    const filename = pathname.startsWith(path) && pathname.slice(path.length);
    if (Object.hasOwn(assets, filename)) return route.fulfill({
      contentType: filename.endsWith(".js") ? "text/javascript" : "text/css", body: assets[filename],
    });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const panel = page => page.getByRole("dialog", { name: "Growth progress" });
const grow = page => page.getByRole("button", { name: "Grow", exact: true });
const view = dialog => dialog.getByRole("button", { name: "View operation" });
const views = page => page.evaluate(() => globalThis.s26Views);

for (const width of [1440, 320]) {
  for (const theme of ["light", "dark"]) {
    test(`S26 renders running growth at ${width}px in ${theme} theme`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      const requests = await mount(page);
      const dialog = panel(page);
      const heading = dialog.getByRole("heading", { name: "Growth progress" });
      const close = dialog.getByRole("button", { name: "Close", exact: true });
      const headerClose = dialog.getByRole("button", { name: "Close growth progress" });
      const details = dialog.getByRole("region", { name: "Growth progress details" });
      await expect(dialog).toHaveCount(0);
      await grow(page).press("Enter");
      await expect(dialog).toHaveAccessibleDescription("Operation summary");
      await expect(heading).toBeFocused();
      await expect(dialog.getByText("Grow train-data to 600 GiB")).toBeVisible();
      await expect(dialog.locator(".status-badge")).toHaveText("Running");
      await expect(dialog.getByText("2 of 4")).toBeVisible();
      await expect(dialog.getByText(running.id)).toBeVisible();
      const steps = dialog.getByRole("listitem");
      await expect(steps).toHaveText([
        /Check quota\s*Done/, /Extend the thin volume\s*Done/,
        /Notify the VM of the new size\s*Running/, /Verify disk capacity\s*Waiting/,
      ]);
      await expect(steps.nth(2)).toHaveAttribute("aria-current", "step");
      await expect(dialog.getByText("You can close this panel")).toBeVisible();
      await expect(dialog.getByText("The guest may still need a partition and filesystem resize.")).toBeVisible();
      await expect(dialog).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
      expect(await dialog.boundingBox()).toEqual(width === 320
        ? { x: 0, y: 0, width: 320, height: 900 }
        : { x: 920, y: 48, width: 520, height: 852 });
      expect(await details.evaluate(region => region.scrollWidth)).toBe(await details.evaluate(region => region.clientWidth));
      if (width === 320) {
        for (const control of [headerClose, close, view(dialog)]) {
          expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
        }
      }
      await page.evaluate(() => globalThis.document.fonts.ready);
      if (width === 1440 && theme === "light") {
        const session = await page.context().newCDPSession(page);
        await session.send("DOM.enable");
        await session.send("CSS.enable");
        const { root } = await session.send("DOM.getDocument");
        for (const [selector, family] of [[".growth-progress h2", /Inter/], [".growth-progress code", /^IBM Plex Mono$/]]) {
          const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
          const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
          expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(family)]));
        }
        await session.detach();
      }
      await testInfo.attach(`S26 ${width}px ${theme}`, { body: await page.screenshot(), contentType: "image/png" });
      for (const control of [headerClose, details, close, view(dialog)]) {
        await page.keyboard.press("Tab");
        await expect(control).toBeFocused();
      }
      await page.keyboard.press("Enter");
      expect(await views(page)).toEqual([{ operation: running.id }]);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(grow(page)).toBeFocused();
      for (const control of [close, headerClose]) {
        await grow(page).press("Enter");
        await control.press("Enter");
        await expect(dialog).toHaveCount(0);
        await expect(grow(page)).toBeFocused();
      }
      await page.reload();
      await expect(grow(page)).toBeVisible();
      await expect(dialog).toHaveCount(0);
      expect(await views(page)).toEqual([]);
      expect(requests).toEqual([]);
    });
  }
}

test("S26 resumes a failed growth with the observed step and support request ID", async ({ page }) => {
  const requests = await mount(page, { ...reference, volume: archive, operation: failed, requestedSizeGiB: 1536, resume: true, canGrow: false });
  const dialog = panel(page);
  await expect(dialog.getByText("Grow archive-data to 1536 GiB")).toBeVisible();
  await expect(dialog.getByText("1 of 3")).toBeVisible();
  await expect(dialog.getByText(failed.id)).toBeVisible();
  const step = dialog.getByRole("listitem").filter({ hasText: "Resize archive disk" });
  await expect(step).toHaveAttribute("aria-current", "step");
  await expect(step).toContainText(failed.steps[1].error);
  await expect(dialog.getByRole("listitem").last()).toContainText("Skipped");
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText("Growth failed");
  await expect(alert).toContainText(failed.error.detail);
  await expect(alert).toContainText(`Request ID ${failed.error.request_id}`);
  await expect(dialog.getByText("You can close this panel")).toHaveCount(0);
  await page.reload();
  await expect(dialog.getByText(failed.id)).toBeVisible();
  expect(await views(page)).toEqual([]);
  await view(dialog).click();
  expect(await views(page)).toEqual([{ operation: failed.id }]);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(grow(page)).toBeDisabled();
  expect(requests).toEqual([]);
});

for (const [state, label, completed] of [["queued", "Queued", "Unknown"], ["succeeded", "Succeeded", "4 of 4"], ["cancelled", "Cancelled", "2 of 4"]]) {
  test(`S26 renders an authorized ${state} read without an available requested size`, async ({ page }) => {
    const steps = state === "queued" ? [] : running.steps.map(step => ({
      ...step, state: state === "succeeded" ? "done" : step.state === "done" ? "done" : "skipped",
    }));
    const requests = await mount(page, { ...reference, requestedSizeGiB: undefined, resume: true, operation: { ...running, state, steps } });
    const dialog = panel(page);
    await expect(dialog.getByText("Grow train-data", { exact: true })).toBeVisible();
    await expect(dialog.locator(".status-badge")).toHaveText(label);
    await expect(dialog.getByText(completed, { exact: true })).toBeVisible();
    await expect(dialog.getByText("You can close this panel")).toHaveCount(state === "queued" ? 1 : 0);
    await expect(dialog.getByText("No operation steps have been recorded.")).toHaveCount(state === "queued" ? 1 : 0);
    expect(requests).toEqual([]);
  });
}

test("S26 hides operation data after access is lost and stays dismissible", async ({ page }) => {
  const requests = await mount(page, { ...reference, resume: true, canGrow: false, canViewOperation: false });
  const dialog = panel(page);
  await expect(dialog.getByText("You don’t have access to this operation.")).toBeVisible();
  await expect(dialog.getByText(running.id)).toHaveCount(0);
  await expect(dialog.getByText("Grow train-data to 600 GiB")).toHaveCount(0);
  await expect(view(dialog)).toBeDisabled();
  await view(dialog).press("Enter");
  expect(await views(page)).toEqual([]);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(grow(page)).toBeDisabled();
  expect(requests).toEqual([]);
});
