// Run with start-progress.spec.mjs and restart-progress.spec.mjs for shared drawer regression coverage.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

test.use({ timezoneId: "UTC", serviceWorkers: "block" });

const orb = {
  id: "0193e0a4-813e-7e86-8cf9-50ae21855ad3", project_id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07",
  name: "ci-runner", state: "failed", etag: '"ci-v2"',
  state_message: "No node had 12 GiB of RAM free when Nephos placed it. Nothing was kept except the record.",
};
const operation = {
  id: "0193e0a4-1418-79a7-8fdb-24378d452b56",
  target: { type: "orb", id: orb.id, name: orb.name },
  state: "running",
  steps: [
    { seq: 3, name: "Prepare the root disk", state: "pending" },
    { seq: 1, name: "Recheck quota", state: "done" },
    { seq: 4, name: "Boot the VM", state: "pending" },
    { seq: 2, name: "Select an eligible node", state: "running" },
  ],
};
const reference = {
  projectName: "ml",
  orb,
  history: [
    { id: "headroom", at: "2026-11-10T03:12:01Z", step: "Placement",
      message: "Needed 6 vCPU, 12 GiB. Largest free: forge-2 with 9.25 vCPU, 9 GiB." },
    { id: "placement", at: "2026-11-10T03:12:01Z", step: "Placement",
      message: "No node fits. Nephos never queues an Orb, so it stopped here." },
  ],
  operation,
};
const smallerSizeNotice = "The previous placement failed. This attempt uses the smaller size.";
const path = "/test-retry-progress/";
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/retry-progress.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c48-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

const forbidden = new WeakMap();

test.afterEach(async ({ page }) => {
  expect(forbidden.get(page)).toEqual([]);
});

async function mount(page, data) {
  const requests = [];
  forbidden.set(page, requests);
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname === "/api" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>C48 Retry progress</title>
      ${styles}<link rel="stylesheet" href="${path}retry-progress.css"></head><body>
      <div id="fixture"></div><script>globalThis.c48Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}retry-progress.js"></script></body></html>` });
    if (pathname.startsWith(path)) {
      const file = pathname.slice(path.length);
      if (assets[file]) return route.fulfill({
        contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file],
      });
    }
    return route.continue();
  });
  await page.goto(path);
}

const panel = page => page.getByRole("dialog", { name: "Retry progress" });
const view = dialog => dialog.getByRole("button", { name: "View operation" });
const views = page => page.evaluate(() => globalThis.c48Views);

for (const [width, colorScheme] of [[1440, "light"], [1440, "dark"], [320, "light"], [320, "dark"]]) {
  test(`C48 renders running progress at ${width}px in ${colorScheme} theme`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await mount(page, reference);

    const narrow = width === 320;
    const dialog = panel(page);
    const opener = page.getByRole("button", { name: "Retry with a smaller size" });
    await expect(dialog).toHaveCount(0);
    await opener.press("Enter");
    await expect(dialog).toHaveAccessibleDescription("Operation summary");
    await expect(dialog.getByRole("heading", { name: "Retry progress" })).toBeFocused();
    await expect(dialog.getByText("Retry ci-runner", { exact: true })).toBeVisible();
    await expect(dialog.locator(".operation-summary").getByText("Running")).toBeVisible();
    await expect(dialog.getByText("1 of 4")).toBeVisible();
    await expect(dialog.getByText(operation.id)).toBeVisible();
    await expect(dialog.getByRole("listitem")).toHaveText([
      /Recheck quota\s*Done/, /Select an eligible node\s*Running/,
      /Prepare the root disk\s*Waiting/, /Boot the VM\s*Waiting/,
    ]);
    await expect(dialog.getByRole("listitem").nth(1)).toHaveAttribute("aria-current", "step");
    await expect(dialog.getByText("You can close this panel")).toBeVisible();
    await expect(dialog.getByText(smallerSizeNotice)).toBeVisible();
    await expect(dialog).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await dialog.boundingBox()).toEqual(narrow
      ? { x: 0, y: 0, width: 320, height: 900 }
      : { x: 920, y: 48, width: 520, height: 852 });
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    const close = dialog.getByRole("button", { name: "Close", exact: true });
    const headerClose = dialog.getByRole("button", { name: "Close retry progress" });
    const details = dialog.getByRole("region", { name: "Retry progress details" });
    if (narrow) {
      expect(await details.evaluate(element => element.scrollWidth)).toBe(await details.evaluate(element => element.clientWidth));
      for (const control of [headerClose, close, view(dialog)]) {
        const bounds = await control.boundingBox();
        expect(bounds.height).toBeGreaterThanOrEqual(44);
        expect(bounds.width).toBeGreaterThanOrEqual(44);
      }
      expect((await close.boundingBox()).y).toBeLessThan((await view(dialog).boundingBox()).y);
    }

    await page.evaluate(() => globalThis.document.fonts.ready);
    if (!narrow && colorScheme === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".retry-progress h2", /Inter/], [".retry-progress .operation-summary code", /^IBM Plex Mono$/]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(family)]));
      }
      await session.detach();
    }
    const screenshot = await page.screenshot({ path: env.C48_EVIDENCE_DIR
      ? join(env.C48_EVIDENCE_DIR, `C48-${colorScheme}-${width}.png`) : undefined });
    await testInfo.attach("C48 progress", { body: screenshot, contentType: "image/png" });

    for (const control of [headerClose, details, close, view(dialog)]) {
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
    }
    await page.keyboard.press("Enter");
    expect(await views(page)).toEqual([{ operation: operation.id }]);

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    await opener.press("Enter");
    await close.press("Enter");
    await expect(opener).toBeFocused();
    await opener.press("Enter");
    await headerClose.press("Enter");
    await expect(opener).toBeFocused();
    await page.reload();
    await expect(opener).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect(await views(page)).toEqual([]);
  });
}

test("C48 renders alternate failure details and opens the accepted operation record", async ({ page }) => {
  const worker = { ...orb, id: "73612438-1cf4-4d27-a193-5519ed537efa", name: "render-worker" };
  const failed = {
    id: "73612438-1cf4-4d27-a193-5519ed537efb",
    target: { type: "orb", id: worker.id, name: worker.name },
    state: "failed",
    steps: [
      { seq: 1, name: "Check quota", state: "done" },
      { seq: 2, name: "Clone the image", state: "failed", error: "The image clone timed out." },
      { seq: 3, name: "Start guest", state: "skipped" },
    ],
    error: {
      type: "about:blank", title: "Storage unavailable", status: 503, code: "STORAGE_UNAVAILABLE",
      detail: "The node lost access to the storage pool.", request_id: "73612438-1cf4-4d27-a193-5519ed537efc",
    },
  };
  await mount(page, { projectName: "art", orb: worker, operation: failed, resume: "current-size" });
  const dialog = panel(page);
  await expect(dialog.getByText("Retry render-worker")).toBeVisible();
  await expect(dialog.getByText("1 of 3")).toBeVisible();
  await expect(dialog.getByText(failed.id)).toBeVisible();
  await expect(dialog.getByText("The image clone timed out.")).toBeVisible();
  await expect(dialog.getByRole("alert")).toContainText(failed.error.detail);
  await expect(dialog.getByRole("alert")).toContainText(`Request ID ${failed.error.request_id}`);
  await expect(dialog.getByRole("listitem").last()).toContainText("Skipped");
  await expect(dialog.getByText("You can close this panel")).toHaveCount(0);
  await view(dialog).click();
  expect(await views(page)).toEqual([{ operation: failed.id }]);
});

test("C48 keeps step progress unknown for queued retries on the current size", async ({ page }) => {
  await mount(page, { ...reference, resume: "current-size", operation: { ...operation, state: "queued", steps: undefined } });
  const dialog = panel(page);
  await expect(dialog.getByText("Queued")).toBeVisible();
  await expect(dialog.getByText("Unknown", { exact: true })).toBeVisible();
  await expect(dialog.getByText("No operation steps have been recorded.")).toBeVisible();
  await expect(dialog.getByText("This retry continues in the background.")).toBeVisible();
  await expect(dialog.getByText(smallerSizeNotice)).toHaveCount(0);
});

for (const [state, label] of [["succeeded", "Succeeded"], ["cancelled", "Cancelled"]]) {
  test(`C48 clears running guidance when the retry is ${state}`, async ({ page }) => {
    const steps = operation.steps.map(step => ({
      ...step, state: state === "succeeded" || step.state === "done" ? "done" : "skipped",
    }));
    await mount(page, { ...reference, resume: "smaller-size", operation: { ...operation, state, steps } });
    const dialog = panel(page);
    await expect(dialog.getByText(label)).toBeVisible();
    await expect(dialog.getByText(state === "succeeded" ? "4 of 4" : "1 of 4")).toBeVisible();
    await expect(dialog.getByText("You can close this panel")).toHaveCount(0);
  });
}

test("C48 hides details when access is lost and keeps Close available", async ({ page }) => {
  await mount(page, { ...reference, resume: "smaller-size", operation: undefined });
  const dialog = panel(page);
  await expect(dialog.getByText("You don’t have access to this operation.")).toBeVisible();
  await expect(dialog.getByText(operation.id)).toHaveCount(0);
  await expect(dialog.getByText("Retry ci-runner", { exact: true })).toHaveCount(0);
  await expect(view(dialog)).toBeDisabled();
  await view(dialog).press("Enter");
  expect(await views(page)).toEqual([]);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
});
