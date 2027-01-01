// Exercises the O23 entry, layout, keyboard exit and owner-driven preview states.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-o23/";
const referenceResult = {
  kind: "ready", target: "train-3", latestValue: 84,
  evaluation: { kind: "continuous", elapsedSeconds: 540 },
};
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/preview-alert-condition.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-o23",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = { styles, ...Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text])) };
});

async function mount(page, search = "", respond = () => referenceResult) {
  const intents = [];
  const requests = [];
  await page.exposeFunction("observeConditionPreview", intent => {
    intents.push(intent);
    return respond(intents.length);
  });
  await page.route("**/*", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push(request.url());
      return route.abort();
    }
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>U39-O23</title>
      ${assets.styles}<link rel="stylesheet" href="${path}preview-alert-condition.css">
      <script defer src="${path}preview-alert-condition.js"></script></head><body><div id="o23-root"></div></body></html>` });
    const asset = pathname.slice(path.length);
    if (pathname.startsWith(path) && assets[asset]) return route.fulfill({
      contentType: asset.endsWith(".js") ? "text/javascript" : "text/css", body: assets[asset],
    });
    return route.continue();
  });
  await page.goto(path + search);
  return { intents, requests };
}

const drawer = page => page.getByRole("dialog", { name: "Preview condition" });
const button = (scope, name) => scope.getByRole("button", { name, exact: true });

for (const [capture, width, colorScheme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320", 320, "light"]]) {
  test(`O23 opens from Preview and restores keyboard focus (${capture})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { intents, requests } = await mount(page);
    const entry = button(page, "Preview High CPU");
    const filter = page.getByRole("searchbox", { name: "Filter policies" });
    await expect(button(page, "Edit High CPU")).toHaveCount(0);
    await entry.press("Enter");

    const dialog = drawer(page);
    const headerClose = button(dialog, "Close preview condition");
    const footerClose = button(dialog, "Close");
    await expect(headerClose).toBeFocused();
    await expect(footerClose).toBeInViewport();
    for (const label of ["Project ml", "High CPU", "train-3", "Above 80% for 15 minutes", "84%",
      "9 minutes", "9 min above 80%", "6 min more needed", "Next step"]) {
      await expect(dialog.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(dialog).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await dialog.boundingBox()).toEqual(width === 320
      ? { x: 0, y: 0, width: 320, height: 900 }
      : { x: 920, y: 48, width: 520, height: 852 });
    expect(await dialog.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    await page.evaluate(() => globalThis.document.fonts.ready);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument");
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".alert-preview-details dt" });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts).toContainEqual(expect.objectContaining({ familyName: "Inter Variable", isCustomFont: true }));
    await cdp.detach();
    await page.screenshot({ path: testInfo.outputPath(`U39-O23-${capture}.png`) });

    await page.keyboard.press("Tab");
    await expect(footerClose).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(headerClose).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(entry).toBeFocused();

    await filter.fill("High");
    await entry.press("Enter");
    await footerClose.press("Enter");
    await expect(entry).toBeFocused();
    await expect(filter).toHaveValue("High");
    await entry.press("Enter");
    await expect(dialog.getByText("9 minutes", { exact: true })).toBeVisible();
    await page.reload();
    await expect(entry).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect(intents).toHaveLength(3);
    expect(intents[0]).toEqual({
      command: "previewAlertPolicy", projectId: "project-ml", policyId: "policy-high-cpu",
      condition: { metric: "orb.cpu", comparison: "above", threshold: 80, duration_s: 900 },
    });
    expect(requests).toEqual([]);
  });
}

test("O23 keeps the draft after rejection and suppresses unverified duration and denied data", async ({ page }) => {
  let rejectPreview;
  const pending = new Promise(resolve => { rejectPreview = resolve; });
  const { intents, requests } = await mount(page, "?alternate", count => count === 1 ? pending : {
    kind: "ready", target: "build-1", latestValue: 32, evaluation: { kind: "gap" },
  });
  const dialog = drawer(page);
  const entry = button(page, "Preview Memory reserve");
  await entry.press("Enter");
  await expect(dialog.getByRole("status")).toHaveText("Loading condition preview…");
  rejectPreview({ kind: "failed", instruction: "Try again later.", requestId: "preview-403" });
  await expect(dialog.getByRole("alert")).toContainText("preview-403");
  await expect(dialog).toContainText("Below 35% for 30 minutes");
  await button(dialog, "Close preview condition").click();
  await expect(entry).toBeFocused();

  await entry.press("Enter");
  await expect(dialog).toContainText("Project Build engineering");
  await expect(dialog).toContainText("build-1");
  await expect(dialog).toContainText("32%");
  await expect(dialog).toContainText("Elapsed time is unavailable because evaluations have gaps.");
  await expect(dialog.getByText("Time below limit")).toHaveCount(0);
  expect(intents).toEqual(Array(2).fill({
    command: "previewAlertPolicy", projectId: "project-build", policyId: "memory-policy",
    condition: { metric: "orb.memory", comparison: "below", threshold: 35, duration_s: 1800 },
  }));

  await page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event("revoke-alert-preview")));
  await expect(dialog.getByRole("status")).toHaveText("You need permission to preview this policy.");
  await expect(dialog.getByText("build-1")).toHaveCount(0);
  await button(dialog, "Close").click();
  await expect(entry).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("O23 entry is hidden without preview permission", async ({ page }) => {
  const { intents } = await mount(page, "?denied");
  await expect(page.getByRole("rowheader", { name: "High CPU" })).toBeVisible();
  await expect(button(page, "Preview High CPU")).toHaveCount(0);
  expect(intents).toEqual([]);
});
