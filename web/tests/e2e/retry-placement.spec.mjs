// Checks the C31 to C38 transition, the retry draft, permission and pending states, keyboard use and reference layouts.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { chooseOption } from "../choose-option.mjs";

const sizes = [
  { id: "size-small", series: "n1", name: "small", full_name: "n1.small", millivcpu: 1000, ram_mib: 1024 },
  { id: "size-fractional", series: "n1", name: "fractional", full_name: "n1.fractional", millivcpu: 1500, ram_mib: 2048 },
  { id: "size-medium", series: "n1", name: "medium", full_name: "n1.medium", millivcpu: 2000, ram_mib: 4096 },
  { id: "size-large", series: "n1", name: "large", full_name: "n1.large", millivcpu: 4000, ram_mib: 8192 },
];
const orb = {
  id: "orb-ci", project_id: "project-ml", name: "ci-runner", state: "failed", etag: '"ci-v2"',
  state_message: "No node had 12 GiB of RAM free when Nephos placed it. Nothing was kept except the record.",
};
const history = [
  { id: "headroom", at: "2026-11-10T03:12:01Z", step: "Placement",
    message: "Needed 6 vCPU, 12 GiB. Largest free: forge-2 with 9.25 vCPU, 9 GiB." },
  { id: "placement", at: "2026-11-10T03:12:01Z", step: "Placement",
    message: "No node fits. Nephos never queues an Orb, so it stopped here." },
];
const reference = {
  projectName: "ml", orb, history, sizes, previous: { millivcpu: 6000, ram_mib: 12288 },
  ifMatch: '"ci-v2"', idempotencyKey: "retry-ci-runner", initialSizeId: "size-medium", canRetry: true,
};
const alternate = {
  projectName: "Operations",
  orb: { ...orb, id: "orb-cache", project_id: "project-ops", name: "edge-cache", etag: '"cache-v7"' },
  history: [{ id: "quota", at: "2026-12-20T06:30:00Z", step: "Placement", message: "Needed 9 vCPU, 24 GiB." }],
  sizes: [
    { id: "alt-small", series: "c1", name: "small", full_name: "c1.small", millivcpu: 2000, ram_mib: 4096 },
    { id: "alt-large", series: "c1", name: "large", full_name: "c1.large", millivcpu: 8000, ram_mib: 16384 },
  ],
  previous: { millivcpu: 9000, ram_mib: 24576 },
  ifMatch: '"cache-v7"', idempotencyKey: "retry-edge-cache", initialSizeId: "alt-large", canRetry: true,
  reject: "412 Precondition failed. The Orb record changed; review the size before retrying.",
};

const path = "/test-c38/";
let assets;
let appCss;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  // Serve the app stylesheet from disk so theme tokens never race the static server.
  const href = styles.match(/\bhref="([^"]+\.css)"/)?.[1];
  expect(href).toBeTruthy();
  appCss = new Map([[href, await readFile(new URL("../../out" + href, import.meta.url), "utf8")]]);
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/retry-placement.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c38",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = { styles, css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text };
});

async function mount(page, data, query = "") {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path + "fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === path + "fixture.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (appCss.has(pathname)) return route.fulfill({ contentType: "text/css", body: appCss.get(pathname) });
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>C38 Retry placement</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"></head><body><div id="fixture"></div>
      <script>globalThis.c38Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script defer src="${path}fixture.js"></script></body></html>` });
    return route.continue();
  });
  await page.goto(path + query);
  return requests;
}

const actions = page => page.evaluate(() => globalThis.c38Actions);
const dialog = page => page.getByRole("dialog", { name: "Retry placement" });
const screen = page => page.getByRole("region", { name: "ci-runner" });

for (const [capture, colorScheme, width] of [["light", "light", 1444], ["dark", "dark", 1444], ["320", "light", 320]]) {
  test(`C38 renders the retry draft from the C31 entry in the ${capture} layout`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    const entry = page.getByRole("button", { name: "Retry with a smaller size" });
    await entry.press("Enter");
    const drawer = dialog(page);
    const orbField = drawer.getByRole("textbox", { name: "Orb" });
    const sizeField = drawer.getByRole("combobox", { name: "Size · whole vCPUs only" });
    const nodeField = drawer.getByRole("combobox", { name: "Node", exact: true });
    const cancel = drawer.getByRole("button", { name: "Cancel" });
    const retry = drawer.getByRole("button", { name: "Retry", exact: true });
    const close = drawer.getByRole("button", { name: "Close retry placement" });

    await expect(drawer).toHaveAccessibleDescription("Orbs / Retry");
    await expect(sizeField).toBeFocused();
    await expect(orbField).toHaveValue("ci-runner");
    await orbField.press("x");
    await expect(orbField).toHaveValue("ci-runner");
    await expect(sizeField).toContainText("n1.medium · 2 vCPU · 4 GiB");
    await expect(nodeField).toBeDisabled();
    await expect(nodeField).toContainText("Automatic");
    await expect(drawer.getByText(
      "The last request needed 12 GiB of RAM. Nephos checks capacity again when you retry.",
    )).toBeVisible();
    await expect(retry).toBeEnabled();
    await expect(drawer).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");

    // Only whole-vCPU catalog sizes are offered (OrbSizeChoice).
    await sizeField.click();
    const list = page.getByRole("listbox");
    await expect(list.getByRole("option")).toHaveText([
      "n1.small · 1 vCPU · 1 GiB", "n1.medium · 2 vCPU · 4 GiB", "n1.large · 4 vCPU · 8 GiB",
    ]);
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(sizeField).toBeFocused();

    if (width === 320) {
      const box = await drawer.boundingBox();
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      const closeBox = await close.boundingBox();
      expect(closeBox.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    }
    await page.evaluate(() => globalThis.document.fonts.ready);
    if (capture === "light") {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".retry-placement-header h2" });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(/Inter/)]));
      await cdp.detach();
    }
    const evidence = process.env.C38_EVIDENCE_DIR ?? testInfo.outputDir;
    await mkdir(evidence, { recursive: true });
    const screenshot = await page.screenshot({ path: join(evidence, `C38-${capture}.png`), animations: "disabled" });
    await testInfo.attach(`C38-${capture}`, { body: screenshot, contentType: "image/png" });

    // Keyboard exit restores the C31 entry; Cancel emits no request.
    await page.keyboard.press("Tab");
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(retry).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(entry).toBeFocused();
    await screen(page).getByRole("button", { name: "Retry", exact: true }).press("Enter");
    await expect(drawer).toBeVisible();
    await expect(sizeField).toContainText("n1.medium · 2 vCPU · 4 GiB");
    await cancel.press("Enter");
    await expect(drawer).toHaveCount(0);
    await expect(screen(page).getByRole("button", { name: "Retry", exact: true })).toBeFocused();

    // Accepting a smaller size emits one retryOrb request with the typed body.
    await entry.press("Enter");
    await expect(drawer).toBeVisible();
    await chooseOption(sizeField, "size-small");
    await expect(sizeField).toContainText("n1.small · 1 vCPU · 1 GiB");
    await retry.press("Enter");
    await expect(drawer).toHaveCount(0);
    expect(await actions(page)).toEqual([
      ["open", { project: "project-ml", orb: "orb-ci", ifMatch: '"ci-v2"', mode: "smaller-size" }],
      ["cancel", { project: "project-ml", orb: "orb-ci" }],
      ["open", { project: "project-ml", orb: "orb-ci", ifMatch: '"ci-v2"', mode: "current-size" }],
      ["cancel", { project: "project-ml", orb: "orb-ci" }],
      ["open", { project: "project-ml", orb: "orb-ci", ifMatch: '"ci-v2"', mode: "smaller-size" }],
      ["retryOrb", { target: { project: "project-ml", orb: "orb-ci" }, ifMatch: '"ci-v2"',
        idempotencyKey: "retry-ci-runner", body: { size: { size_id: "size-small" } } }],
    ]);

    await page.reload();
    await expect(dialog(page)).toHaveCount(0);
    expect(await actions(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C38 follows alternate inputs and keeps the draft on rejection", async ({ page }) => {
  const requests = await mount(page, alternate);
  await page.getByRole("button", { name: "Retry with a smaller size" }).press("Enter");
  const drawer = dialog(page);
  await expect(drawer.getByRole("textbox", { name: "Orb" })).toHaveValue("edge-cache");
  await expect(drawer.getByText(
    "The last request needed 24 GiB of RAM. Nephos checks capacity again when you retry.",
  )).toBeVisible();
  const sizeField = drawer.getByRole("combobox", { name: "Size · whole vCPUs only" });
  await expect(sizeField).toContainText("c1.large · 8 vCPU · 16 GiB");
  const retry = drawer.getByRole("button", { name: "Retry", exact: true });
  await chooseOption(sizeField, "alt-small");
  await retry.press("Enter");
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("alert")).toContainText("412 Precondition failed.");
  await expect(sizeField).toContainText("c1.small · 2 vCPU · 4 GiB");
  await retry.press("Enter");
  expect((await actions(page)).filter(([action]) => action === "retryOrb")).toHaveLength(2);
  expect(requests).toEqual([]);
});

test("C38 withholds the retry when the role cannot write", async ({ page }) => {
  const requests = await mount(page, { ...reference, canRetry: false }, "?direct&denied");
  const opener = page.getByRole("button", { name: "Open retry placement" });
  await opener.press("Enter");
  const drawer = dialog(page);
  await expect(drawer.getByRole("status")).toContainText("Retry is unavailable.");
  await expect(drawer.getByRole("combobox", { name: "Size · whole vCPUs only" })).toBeDisabled();
  const retry = drawer.getByRole("button", { name: "Retry", exact: true });
  await expect(retry).toBeDisabled();
  await retry.press("Enter");
  await expect(drawer).toBeVisible();
  expect(await actions(page)).toEqual([["open", { project: "project-ml", orb: "orb-ci" }]]);
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(opener).toBeFocused();
  expect(requests).toEqual([]);
});

test("C38 guards the draft and dismissal while a retry is pending", async ({ page }) => {
  const requests = await mount(page, reference, "?direct&pending");
  await page.getByRole("button", { name: "Open retry placement" }).press("Enter");
  const drawer = dialog(page);
  const retry = drawer.getByRole("button", { name: "Retrying…" });
  const cancel = drawer.getByRole("button", { name: "Cancel" });
  await expect(retry).toBeDisabled();
  await expect(drawer.getByRole("button", { name: "Close retry placement" })).toBeDisabled();
  await retry.press("Enter");
  await cancel.press("Enter");
  await drawer.getByRole("button", { name: "Close retry placement" }).press("Enter");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeVisible();
  expect(await actions(page)).toEqual([["open", { project: "project-ml", orb: "orb-ci" }]]);
  await page.reload();
  await expect(dialog(page)).toHaveCount(0);
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
});
