import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-private-key-once/";
const reference = {
  orbName: "orb-20260731-1950",
  project: "ml",
  operationId: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01",
  idempotencyKey: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02",
  sshMode: "generate",
  passwordSet: false,
  privateKey: "-----BEGIN OPENSSH PRIVATE KEY-----\n"
    + "SYNTHETIC-FIXTURE-ONLY-NOT-A-PRIVATE-KEY\n"
    + "........................................\n"
    + "-----END OPENSSH PRIVATE KEY-----\n",
  canCreate: true,
  canExport: true,
};

let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/private-key-once.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c10-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>C10</title>
      ${styles}<link rel="stylesheet" href="${path}private-key-once.css">
      <div id="fixture"></div><script>globalThis.c10Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}private-key-once.js"></script>` });
    const asset = pathname.slice(path.length);
    if (pathname.startsWith(path) && assets[asset]) return route.fulfill({
      contentType: asset.endsWith(".css") ? "text/css" : "text/javascript", body: assets[asset],
    });
    return route.continue();
  });
  await page.goto(path);
  return { requests, entry: page.getByRole("button", { name: "Create Orb", exact: true }) };
}

const actions = page => page.evaluate(() => globalThis.c10Actions);
const summaryValue = (page, term) => page.locator(".create-orb-summary-lines > div")
  .filter({ has: page.locator("dt").filter({ hasText: new RegExp(`^${term}$`) }) }).locator("dd");

for (const [name, width, colorScheme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320", 320, "light"]]) {
  test(`C10 shows the key once and continues by operation ID (${name})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { entry, requests } = await mount(page, reference);
    const dialog = page.getByRole("dialog", { name: "Save your private key" });
    await expect(dialog).toHaveCount(0);
    await expect(summaryValue(page, "SSH keys")).toHaveText("Generate a key");
    await expect(summaryValue(page, "SSH password")).toHaveText("Not set");
    await expect.poll(() => actions(page)).toEqual([]);
    await entry.press("Enter");
    await expect(summaryValue(page, "SSH keys")).toHaveText("New key, made here");
    const heading = dialog.getByRole("heading", { name: "Save your private key" });
    await expect(heading).toBeFocused();
    await expect(dialog).toHaveAccessibleDescription(new RegExp(reference.orbName));
    await expect(dialog).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const close = dialog.getByRole("button", { name: "Close" });
    const copy = dialog.getByRole("button", { name: "Copy private key" });
    const download = dialog.getByRole("button", { name: `Download ${reference.orbName}.pem` });
    const saved = dialog.getByRole("checkbox", { name: "I saved the key somewhere safe" });
    const next = dialog.getByRole("button", { name: "I’ve saved it" });
    await expect(dialog.locator("pre")).toHaveText(reference.privateKey);
    for (const control of [close, copy, download, saved, next]) await expect(control).toBeVisible();
    await expect(saved).not.toBeChecked();
    await expect(next).toBeDisabled();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(copy).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(saved).toBeFocused();
    await page.keyboard.press("Space");
    await expect(saved).toBeChecked();
    await page.keyboard.press("Tab");
    await expect(download).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(next).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();

    const box = await dialog.boundingBox();
    expect(box.width).toBe(width === 320 ? 288 : 560);
    expect(box.x + box.width).toBeLessThan(width);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    expect(await dialog.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(box.width);

    const evidence = process.env.C10_EVIDENCE;
    if (evidence) {
      await mkdir(evidence, { recursive: true });
      await page.evaluate(() => globalThis.document.fonts.ready);
      const devtools = await page.context().newCDPSession(page);
      await devtools.send("DOM.enable");
      await devtools.send("CSS.enable");
      const { root } = await devtools.send("DOM.getDocument");
      for (const [selector, family] of [[".orb-private-key-preview pre", "IBM Plex Mono"], [".orb-private-key h2", "Inter"]]) {
        const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
      }
      await page.screenshot({ path: join(evidence, `U25-C10-${name}.png`) });
    }

    await next.press("Enter");
    await expect(page.getByRole("heading", { name: `Creating ${reference.orbName}` })).toBeFocused();
    await expect(page.getByText("SYNTHETIC-FIXTURE-ONLY-NOT-A-PRIVATE-KEY")).toHaveCount(0);
    expect(await actions(page)).toEqual([
      ["createOrb", reference.project, reference.idempotencyKey], ["copy", true],
      ["download", true, `${reference.orbName}.pem`], ["continue", reference.operationId],
    ]);
    await page.reload();
    await expect(entry).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => actions(page)).toEqual([]);
    if (width === 320) {
      await entry.press("Enter");
      await expect(dialog).toBeVisible();
      await page.reload();
      await expect(entry).toBeVisible();
      await expect(dialog).toHaveCount(0);
      await expect.poll(() => actions(page)).toEqual([]);
    }
    expect(requests).toEqual([]);
  });
}

test("changed response and export permissions drive C10, and Escape leaves for progress", async ({ page }) => {
  const data = { ...reference, orbName: "compute-canary", project: "qa", operationId: "test-operation-2",
    privateKey: "different synthetic key", canExport: false };
  const { entry, requests } = await mount(page, data);
  await entry.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleDescription(/compute-canary/);
  await expect(dialog.locator("pre")).toHaveText(data.privateKey);
  await expect(dialog.getByRole("button", { name: /copy|download/i })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Creating compute-canary" })).toBeFocused();
  await expect(dialog).toHaveCount(0);
  expect(await actions(page)).toEqual([["createOrb", "qa", data.idempotencyKey], ["continue", "test-operation-2"]]);
  expect(requests).toEqual([]);
});

for (const [name, overrides] of [
  ["password only", { sshMode: null, passwordSet: true, privateKey: null }],
  ["saved key", { sshMode: "saved", privateKey: null }],
  ["generate request with no key in the response", { privateKey: null }],
]) {
  test(`C10 stays closed for ${name}`, async ({ page }) => {
    const data = { ...reference, ...overrides };
    const { entry, requests } = await mount(page, data);
    await expect(summaryValue(page, "SSH password")).toHaveText(data.passwordSet ? "Set" : "Not set");
    if (data.sshMode === null) await expect(summaryValue(page, "SSH keys")).toHaveCount(0);
    await entry.click();
    await expect(page.getByRole("heading", { name: `Creating ${reference.orbName}` })).toBeFocused();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await actions(page)).toEqual([["createOrb", reference.project, reference.idempotencyKey]]);
    expect(requests).toEqual([]);
  });
}

test("replaying the idempotency key after a lost response goes to the same operation without C10", async ({ page }) => {
  const { entry, requests } = await mount(page, { ...reference, loseFirstResponse: true });
  await entry.click();
  await expect(page.getByRole("alert")).toContainText("The create response was lost");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Retry create" }).click();
  await expect(page.getByRole("heading", { name: `Creating ${reference.orbName}` })).toBeFocused();
  await expect(page.getByText(reference.operationId, { exact: true })).toBeVisible();
  await expect(page.getByText(/private key was only available in the first response/)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(/SYNTHETIC-FIXTURE-ONLY/)).toHaveCount(0);
  expect(await actions(page)).toEqual([
    ["createOrb", reference.project, reference.idempotencyKey],
    ["createOrb", reference.project, reference.idempotencyKey],
  ]);
  expect(requests).toEqual([]);
});

test("a viewer cannot enter the create flow", async ({ page }) => {
  const { entry, requests } = await mount(page, { ...reference, canCreate: false });
  await expect(entry).toBeDisabled();
  await entry.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
});
