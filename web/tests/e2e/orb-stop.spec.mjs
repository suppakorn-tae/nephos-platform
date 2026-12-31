// Exercises C25 through the Orb Details action using the production dashboard styles.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-c25/";
const reference = {
  orb: { project: "project-ml", id: "orb-dev-1", name: "dev-1" },
  projectName: "ml",
  details: {
    Image: "Ubuntu 24.04", Size: "n1.medium · 2 vCPU · 4 GiB", Node: "forge-1",
    "Private IP": "10.0.1.21", "Pseudo public IP": "10.10.40.121", "VPC / subnet": "default / default-a",
    "Security groups": "default · ssh", "Root disk": "20 GiB · linked clone", "Data volumes": "dev-1-data · 100 GiB",
    Recipes: "Docker 27.3, Python 3.13", Created: "2 Dec 2026 by Tae",
  },
  ifMatch: '"orb-v1"',
  idempotencyKey: "stop-dev-1",
  timeoutSeconds: 120,
  canStop: true,
};
const alternate = {
  ...reference,
  orb: { project: "project-ops", id: "orb-batch", name: "batch-worker" },
  projectName: "ops",
  details: { Image: "Debian 13", Node: "atlas" },
  ifMatch: '"orb-v5"',
  idempotencyKey: "stop-batch",
  timeoutSeconds: 45,
};

let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orb-stop.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c25",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const apiRequests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      apiRequests.push(request.url());
    }
  });
  await page.route("**/test-c25/orb-stop.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.route(url => url.pathname === path, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">${styles}
      <link rel="stylesheet" href="${path}orb-stop.css"></head>
      <body><div id="fixture"></div>
      <script>globalThis.c25Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}orb-stop.js"></script></body></html>`,
  }));
  await page.goto(path);
  return apiRequests;
}

const events = page => page.evaluate(() => globalThis.c25Events);
const intent = data => ({ operation: "stopOrb", project: data.orb.project, orb: data.orb.id });
const entry = page => page.getByRole("button", { name: "Stop", exact: true });
const dialog = page => page.getByRole("alertdialog");
const confirm = page => dialog(page).getByRole("button", { name: "Stop", exact: true });
const forceOff = page => dialog(page).getByRole("checkbox", { name: "Force off now" });

for (const [capture, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`C25 ${capture} opens by keyboard, keeps focus in the dialog and returns to Details`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    await expect(dialog(page)).toHaveCount(0);
    await entry(page).press("Enter");

    const review = dialog(page);
    const cancel = review.getByRole("button", { name: "Cancel" });
    const close = review.getByRole("button", { name: "Close" });
    await expect(review).toHaveAccessibleName("Stop dev-1?");
    await expect(review).toHaveAccessibleDescription(/shut down.*2 minutes/);
    await expect(forceOff(page)).toHaveAccessibleDescription("Like pulling the plug. Unsaved data is lost.");
    await expect(forceOff(page)).not.toBeChecked();
    await expect(cancel).toBeFocused();
    await expect(close).toBeVisible();
    await expect(confirm(page)).toBeVisible();
    await expect(review).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");

    const box = await review.boundingBox();
    expect(box.width).toBe(width === 320 ? 288 : 480);
    expect(box.x + box.width / 2).toBeCloseTo(width / 2);
    expect(box.y + box.height / 2).toBeCloseTo(450);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    if (env.C25_EVIDENCE_DIR) {
      await page.evaluate(() => globalThis.document.fonts.ready);
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      const { nodeId } = await session.send("DOM.querySelector", {
        nodeId: root.nodeId, selector: ".orb-stop-dialog .confirm-dialog-title",
      });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts).toEqual(expect.arrayContaining([expect.objectContaining({ postScriptName: "InterVariable", isCustomFont: true })]));
      await session.detach();
      await page.screenshot({ path: join(env.C25_EVIDENCE_DIR, `C25-stop-${capture}.png`) });
    }

    await page.keyboard.press("Shift+Tab");
    await expect(forceOff(page)).toBeFocused();
    await page.keyboard.press("Space");
    await expect(forceOff(page)).toBeChecked();
    for (const control of [cancel, confirm(page), close]) {
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
    }
    await page.keyboard.press("Escape");
    await expect(review).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
    expect(await events(page)).toEqual([["review", intent(reference)], ["dismiss", intent(reference)]]);
    await entry(page).press("Enter");
    await expect(forceOff(page)).not.toBeChecked();
    await cancel.press("Enter");
    await expect(entry(page)).toBeFocused();
    await entry(page).press("Enter");
    await expect(review).toBeVisible();
    await page.reload();
    await expect(entry(page)).toBeVisible();
    await expect(review).toHaveCount(0);
    expect(await events(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C25 submits the reviewed Orb and graceful options to the progress owner", async ({ page }) => {
  const requests = await mount(page, reference);
  await entry(page).click();
  await confirm(page).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await events(page)).toEqual([
    ["review", intent(reference)],
    ["stop", {
      intent: intent(reference), ifMatch: reference.ifMatch, idempotencyKey: reference.idempotencyKey,
      body: { force: false, timeout_s: 120 },
    }],
    ["progress", "operation-stop"],
  ]);
  expect(requests).toEqual([]);
});

test("C25 preserves a forced-stop review on a stale response", async ({ page }) => {
  const requests = await mount(page, { ...alternate, stale: true });
  await entry(page).click();
  await expect(dialog(page)).toHaveAccessibleName("Stop batch-worker?");
  await expect(dialog(page)).toHaveAccessibleDescription(/45 seconds/);
  await dialog(page).getByText("Force off now", { exact: true }).click();
  await confirm(page).click();
  await expect(dialog(page).getByRole("alert")).toHaveText("The Orb changed. Refresh it before stopping.");
  await expect(forceOff(page)).toBeChecked();
  await expect(confirm(page)).toBeDisabled();
  expect(await events(page)).toEqual([
    ["review", intent(alternate)],
    ["stop", {
      intent: intent(alternate), ifMatch: alternate.ifMatch, idempotencyKey: alternate.idempotencyKey,
      body: { force: true, timeout_s: 45 },
    }],
  ]);
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expect(entry(page)).toBeFocused();
  expect(requests).toEqual([]);
});

test("C25 hides the entry when the Orb cannot be stopped", async ({ page }) => {
  const requests = await mount(page, { ...alternate, canStop: false });
  await expect(page.getByRole("heading", { name: /batch-worker/ })).toBeVisible();
  await expect(entry(page)).toHaveCount(0);
  await expect(dialog(page)).toHaveCount(0);
  expect(await events(page)).toEqual([]);
  expect(requests).toEqual([]);
});
