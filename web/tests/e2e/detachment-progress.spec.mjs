// Exercises S25 after synthetic detachment acceptance and on an authorized read-back.
import { readFile } from "node:fs/promises";
import { URL, fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const volume = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", name: "train-data" };
const operation = {
  id: "0193e0a4-9882-7cc2-8c67-2fd4a9432079",
  target: { type: "volume", ...volume },
  state: "running",
  steps: [
    { seq: 2, name: "Remove the guest device", state: "running" },
    { seq: 3, name: "Mark volume available", state: "pending" },
    { seq: 1, name: "Check attachment", state: "done" },
  ],
};
const reference = {
  project: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", projectName: "ml", volume,
  attachedTo: { id: "orb-train-3", name: "train-3" },
  node: { id: "node-forge-1", name: "forge-1" }, poolName: "nvme-thin", operation,
};
const path = "/test-detachment-progress/";
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/detachment-progress.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s25",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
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
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>S25 Detachment progress</title>
      ${styles}<link rel="stylesheet" href="${path}detachment-progress.css"></head><body>
      <div id="fixture"></div><script>globalThis.s25Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}detachment-progress.js"></script></body></html>` });
    const file = pathname.slice(path.length);
    if (pathname.startsWith(path) && assets[file]) return route.fulfill({
      contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file],
    });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const panel = page => page.getByRole("dialog", { name: "Detachment progress" });
const view = dialog => dialog.getByRole("button", { name: "View operation" });
const close = dialog => dialog.getByRole("button", { name: "Close", exact: true });

for (const width of [1440, 320]) {
  for (const colorScheme of ["light", "dark"]) {
    test(`S25 renders running detachment at ${width}px in ${colorScheme} theme`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      const narrow = width === 320;
      const requests = await mount(page, { ...reference, resume: narrow });
      const dialog = panel(page);
      const opener = page.getByRole("button", { name: "Detach", exact: true });
      if (!narrow) {
        await opener.press("Enter");
        const confirm = page.getByRole("alertdialog", { name: "Detach train-data from train-3?" });
        await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
        await confirm.getByRole("button", { name: "Detach" }).press("Enter");
        expect(await page.evaluate(() => globalThis.s25Detaches)).toEqual([{
          target: { project: reference.project, volume: volume.id },
          ifMatch: '"volume-v1"', idempotencyKey: "s25-test-key",
        }]);
      }
      const heading = dialog.getByRole("heading", { name: "Detachment progress" });
      const details = dialog.getByRole("region", { name: "Detachment progress details" });
      await expect(dialog).toHaveAccessibleDescription("Operation summary");
      await expect(heading).toBeFocused();
      await expect(dialog.getByText("Detach train-data")).toBeVisible();
      await expect(dialog.locator(".operation-summary").getByText("Running")).toBeVisible();
      await expect(dialog.getByText("1 of 3")).toBeVisible();
      await expect(dialog.getByText(operation.id)).toBeVisible();
      await expect(dialog.getByRole("listitem")).toHaveText([
        /Check attachment\s*Done/, /Remove the guest device\s*Running/, /Mark volume available\s*Waiting/,
      ]);
      await expect(dialog.locator('[aria-current="step"]')).toContainText("Remove the guest device");
      await expect(dialog.getByText("You can close this panel")).toBeVisible();
      await expect(dialog.getByText("The disk stays on forge-1 for later use.")).toBeVisible();
      await expect(dialog).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
      expect(await dialog.boundingBox()).toEqual(narrow
        ? { x: 0, y: 0, width: 320, height: 900 }
        : { x: 920, y: 48, width: 520, height: 852 });
      expect(await details.evaluate(element => element.scrollWidth)).toBe(await details.evaluate(element => element.clientWidth));

      const headerClose = dialog.getByRole("button", { name: "Close detachment progress" });
      const controls = [headerClose, close(dialog), view(dialog)];
      if (narrow) {
        for (const control of controls) expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
      await page.evaluate(() => globalThis.document.fonts.ready);
      if (!narrow && colorScheme === "light") {
        const session = await page.context().newCDPSession(page);
        await session.send("DOM.enable");
        await session.send("CSS.enable");
        const { root } = await session.send("DOM.getDocument");
        for (const [selector, family] of [[".attachment-progress h2", /Inter/], [".operation-summary code", /^IBM Plex Mono$/]]) {
          const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
          const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
          expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(family)]));
        }
        await session.detach();
      }
      await testInfo.attach("S25 detachment progress", { body: await page.screenshot(), contentType: "image/png" });

      for (const control of [headerClose, details, close(dialog), view(dialog)]) {
        await page.keyboard.press("Tab");
        await expect(control).toBeFocused();
      }
      await page.keyboard.press("Enter");
      expect(await page.evaluate(() => globalThis.s25Views)).toEqual([{ operation: operation.id }]);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(opener).toBeFocused();
      await page.reload();
      if (narrow) await expect(dialog).toBeVisible();
      else await expect(opener).toBeVisible();
      expect(await page.evaluate(() => globalThis.s25Detaches)).toEqual([]);
      expect(requests).toEqual([]);
    });
  }
}

test("S25 shows failed observed steps and keeps the request ID separate", async ({ page }) => {
  const alternate = { id: "73612438-1cf4-4d27-a193-5519ed537efb", name: "archive-data" };
  const failed = {
    id: "b0b57cd7-e423-4d28-9573-df62d1b9cc30", target: { type: "volume", ...alternate }, state: "failed",
    steps: [
      { seq: 1, name: "Check attachment", state: "done" },
      { seq: 2, name: "Remove the device", state: "failed", error: "The host did not confirm detachment." },
      { seq: 3, name: "Mark volume available", state: "skipped" },
    ],
    error: { detail: "Lost contact with recovery-2.", request_id: "334249de-1a72-4318-b998-d5363a6cef89" },
  };
  const requests = await mount(page, { ...reference, volume: alternate, operation: failed, resume: true });
  const dialog = panel(page);
  await expect(dialog.getByText("Detach archive-data")).toBeVisible();
  await expect(dialog.getByText("The host did not confirm detachment.")).toBeVisible();
  await expect(dialog.getByText("Skipped")).toBeVisible();
  await expect(dialog.getByText("1 of 3")).toBeVisible();
  await expect(dialog.getByText(failed.id)).toBeVisible();
  const failure = dialog.getByRole("alert");
  await expect(failure).toContainText("Detachment failed");
  await expect(failure).toContainText("Lost contact with recovery-2.");
  await expect(failure).toContainText(`Request ID ${failed.error.request_id}`);
  await expect(dialog.getByText("You can close this panel")).toHaveCount(0);
  await view(dialog).click();
  expect(await page.evaluate(() => globalThis.s25Views)).toEqual([{ operation: failed.id }]);
  await close(dialog).click();
  await expect(dialog).toHaveCount(0);
  expect(requests).toEqual([]);
});

for (const [state, label, completed] of [
  ["queued", "Queued", "Unknown"], ["succeeded", "Succeeded", "3 of 3"], ["cancelled", "Cancelled", "1 of 3"],
]) {
  test(`S25 reports ${state} from the observed operation`, async ({ page }) => {
    const steps = state === "queued" ? [] : operation.steps.map(step => ({
      ...step, state: state === "succeeded" ? "done" : step.state === "done" ? "done" : "skipped",
    }));
    const node = { id: "other-node", name: "recovery-2" };
    const requests = await mount(page, { ...reference, node, resume: true, operation: { ...operation, state, steps } });
    const dialog = panel(page);
    await expect(dialog.getByText(label, { exact: true })).toBeVisible();
    await expect(dialog.getByText(completed, { exact: true })).toBeVisible();
    if (state === "queued") {
      await expect(dialog.getByText("No operation steps have been recorded.")).toBeVisible();
      await expect(dialog.getByText("The disk stays on recovery-2 for later use.")).toBeVisible();
    } else {
      await expect(dialog.getByText("You can close this panel")).toHaveCount(0);
    }
    expect(requests).toEqual([]);
  });
}

test("S25 with lost operation access allows dismissal without exposing details", async ({ page }) => {
  const requests = await mount(page, { ...reference, operation: undefined, resume: true });
  const dialog = panel(page);
  await expect(dialog.getByText("You don’t have access to this operation.")).toBeVisible();
  await expect(dialog.getByText(operation.id)).toHaveCount(0);
  await expect(view(dialog)).toBeDisabled();
  await view(dialog).press("Enter");
  expect(await page.evaluate(() => globalThis.s25Views)).toEqual([]);
  await dialog.getByRole("button", { name: "Close detachment progress" }).click();
  await expect(dialog).toHaveCount(0);
  expect(requests).toEqual([]);
});
