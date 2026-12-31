// Exercises N24 from a rule row using the exported dashboard styles and a test-only owner.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const fixturePath = "/test-n24/";
let assets;

test.beforeAll(async () => {
  const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles, "the dashboard export links its compiled styles").toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/remove-rule.tsx", import.meta.url))],
    outdir: "test-n24", bundle: true, jsx: "automatic", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.route("**/test-n24/fixture.js", route => route.fulfill({
    contentType: "text/javascript", body: assets.js,
  }));
  await page.route("**/test-n24/fixture.css", route => route.fulfill({
    contentType: "text/css", body: assets.css,
  }));
  await page.route(url => url.pathname === fixturePath, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U21-N24 fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixturePath}fixture.css">
      <script defer src="${fixturePath}fixture.js"></script></head>
      <body><div id="fixture"></div></body></html>`,
  }));
});

const entry = (page, rule = "TCP 8080") => page.getByRole("button", { name: `Remove rule: ${rule}`, exact: true });
const dialog = page => page.getByRole("dialog");
const control = (page, name) => dialog(page).getByRole("button", { name, exact: true });

async function open(page, rule = "TCP 8080") {
  await entry(page, rule).press("Enter");
  await expect(dialog(page)).toHaveAccessibleName(`Remove the ${rule} rule?`);
  await expect(control(page, "Cancel")).toBeFocused();
}

test("U21-N24 opens from the selected row, exits by keyboard or controls and reloads without writes", async ({ page }) => {
  const writes = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) writes.push(request.url());
  });
  await page.exposeFunction("observeRemoveSecurityRule", intent => { writes.push(intent); });
  await page.goto(fixturePath);
  for (const [rule, exit] of [["TCP 443", "Escape"], ["TCP 8080", "Cancel"], ["TCP 8080", "Close"]]) {
    await open(page, rule);
    await expect(control(page, "Remove rule")).toBeEnabled();
    await expect(control(page, "Close")).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(control(page, "Remove rule")).toBeFocused();
    if (exit === "Escape") await page.keyboard.press("Escape");
    else await control(page, exit).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(entry(page, rule)).toBeFocused();
  }
  await open(page);
  await page.reload();
  await expect(entry(page)).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  expect(writes).toEqual([]);
});

const alternateIntent = { projectId: "project-lab", groupId: "sg-archive", ruleId: "rule-sync", ifMatch: '"revision-12"' };

test("U21-N24 submits the selected scope and retries only through the owner's refreshed intent", async ({ page }) => {
  const calls = [];
  let resolveFirst;
  const first = new Promise(resolve => { resolveFirst = resolve; });
  await page.exposeFunction("observeRemoveSecurityRule", (intent, action) => {
    calls.push({ intent, action });
    return calls.length === 1 ? first : {};
  });
  await page.goto(fixturePath + "?alternate");
  await open(page, "UDP 4000–4010");
  await expect(dialog(page)).toHaveAccessibleDescription(/Outbound traffic to backup-targets on ports 4000–4010/);
  await control(page, "Remove rule").press("Enter");
  const removing = control(page, "Removing…");
  await expect(removing).toHaveAttribute("aria-busy", "true");
  await removing.press("Enter");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeVisible();
  await expect.poll(() => calls).toEqual([{ intent: alternateIntent, action: "remove" }]);
  resolveFirst({
    failure: { message: "The group changed. Review the current rule before retrying.", requestId: "request-24", retryable: true },
    etag: '"revision-13"',
  });
  await expect(dialog(page).getByRole("alert")).toContainText("Request ID request-24");
  await expect(control(page, "Remove rule")).toBeDisabled();
  expect(calls).toHaveLength(1);

  await control(page, "Retry").press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Outbound rules (0)" })).toBeFocused();
  expect(calls).toEqual([
    { intent: alternateIntent, action: "remove" },
    { intent: { ...alternateIntent, ifMatch: '"revision-13"' }, action: "retry" },
  ]);
});

test("U21-N24 hides entry without permission and disables recovery when access is revoked", async ({ page }) => {
  const calls = [];
  await page.exposeFunction("observeRemoveSecurityRule", intent => {
    calls.push(intent);
    return { canRemove: false, failure: { message: "Your access changed.", requestId: "request-25", retryable: true } };
  });
  await page.goto(fixturePath + "?alternate&viewer");
  await expect(page.getByText("Archive sync", { exact: true })).toBeVisible();
  await expect(entry(page, "UDP 4000–4010")).toHaveCount(0);
  await page.goto(fixturePath + "?alternate");
  await open(page, "UDP 4000–4010");
  await control(page, "Remove rule").click();
  await expect(dialog(page).getByRole("alert")).toContainText("Your access changed.");
  await expect(control(page, "Retry")).toBeDisabled();
  await control(page, "Retry").press("Enter");
  await control(page, "Cancel").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(entry(page, "UDP 4000–4010")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Outbound rules (1)" })).toBeFocused();
  expect(calls).toEqual([alternateIntent]);
});

test("U21-N24 fits the centered reference layout in both themes and at 320px", async ({ page }, testInfo) => {
  const capture = name => page.screenshot({ path: join(process.env.N24_EVIDENCE_DIR ?? testInfo.outputDir, name) });
  await page.goto(fixturePath);
  await open(page);
  await page.evaluate(() => globalThis.document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  for (const [selector, familyName] of [
    [".remove-rule-dialog h2", "Inter Variable"], [".remove-rule-dialog code", "IBM Plex Mono"],
  ]) {
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts).toEqual([expect.objectContaining({ familyName, isCustomFont: true })]);
  }
  await cdp.detach();

  for (const scheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await expect(dialog(page)).toHaveCSS("background-color", scheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const box = await dialog(page).boundingBox();
    expect(box).toMatchObject({ x: 460, width: 520 });
    expect(box.y + box.height / 2).toBeCloseTo(450);
    expect(Math.abs(box.height - 184)).toBeLessThanOrEqual(12);
    expect(await control(page, "Remove rule").boundingBox()).toMatchObject({ width: 124, height: 32 });
    await capture(`N24-${scheme}.png`);
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await dialog(page).boundingBox()).toMatchObject({ x: 16, width: 288 });
  expect(await dialog(page).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(control(page, "Cancel")).toBeFocused();
  for (const name of ["Cancel", "Remove rule", "Close"]) {
    await expect(control(page, name)).toBeInViewport();
    await expect(control(page, name)).toHaveCSS("height", "44px");
  }
  await capture("N24-320.png");
});
