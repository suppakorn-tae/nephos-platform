// Opens U18-A68 from the A19 row action and exercises the drawer with a callback-only owner.
import { chooseOption } from "../choose-option.mjs";
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

let html;
let assets;
test.beforeAll(async () => {
  const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/edit-ip-pool.tsx", import.meta.url))],
    outdir: "fixture", bundle: true, jsx: "automatic", write: false, minify: true,
    define: { process: '{"env":{}}', "process.env.NODE_ENV": '"production"' },
  });
  assets = new Map(bundle.outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
  html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>Network settings</title>
    ${styles.join("")}<link rel="stylesheet" href="/a68-fixture/edit-ip-pool.css">
    <script defer src="/a68-fixture/edit-ip-pool.js"></script></head><body><div id="fixture"></div></body></html>`;
});

async function mount(page, query = "", submit = async () => true) {
  const writes = [];
  const requests = [];
  await page.exposeFunction("submitPool", draft => {
    writes.push(draft);
    return submit(draft);
  });
  await page.route("**/api/**", route => {
    requests.push(route.request().method());
    return route.abort();
  });
  await page.route("**/a68-fixture/**", route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({
      contentType: name.endsWith(".js") ? "application/javascript" : name.endsWith(".css") ? "text/css" : "text/html",
      body: assets.get(name) ?? html,
    });
  });
  await page.goto(`/a68-fixture/${query}`);
  return { writes, requests };
}

const drawer = page => page.getByRole("dialog", { name: "Edit IP pool" });
const entry = (page, name) => page.getByRole("button", { name: `Edit pool ${name}`, exact: true });
const nameField = dialog => dialog.getByRole("textbox", { name: "Name", exact: true });

test("U18-A68 matches the A68 drawer grid in both themes and restores focus on dismissal", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const { writes, requests } = await mount(page);
  const edit = entry(page, "home-lan");
  await edit.focus();
  await page.keyboard.press("Enter");
  const dialog = drawer(page);
  const name = nameField(dialog);
  const start = dialog.getByRole("textbox", { name: "First address" });
  const end = dialog.getByRole("textbox", { name: "Last address" });
  const forge = dialog.getByRole("combobox", { name: "forge-1" });
  const hestia = dialog.getByRole("combobox", { name: "hestia" });
  const defaultPool = dialog.getByRole("combobox", { name: "Default pool" });
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  const save = dialog.getByRole("button", { name: "Save pool" });

  await expect(name).toBeFocused();
  await expect(name).toHaveValue("home-lan");
  await expect(start).toHaveValue("10.10.40.100");
  await expect(end).toHaveValue("10.10.40.199");
  await expect(forge).toHaveAttribute("data-value", "enp3s0");
  await expect(hestia).toHaveAttribute("data-value", "enp2s0");
  await expect(defaultPool).toHaveAttribute("data-value", "yes");
  await expect(dialog.getByText(/Keep allocated addresses inside the range/)).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(start).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(name).toBeFocused();

  expect(await dialog.boundingBox()).toEqual({ x: 924, y: 48, width: 520, height: 856 });
  for (const [field, y] of [[name, 174], [start, 260], [end, 346], [forge, 433], [hestia, 519], [defaultPool, 605]]) {
    expect(await field.boundingBox()).toEqual({ x: 949, y, width: 471, height: 34 });
  }
  const saveBox = await save.boundingBox();
  const cancelBox = await cancel.boundingBox();
  expect(saveBox.y).toBe(857);
  expect(saveBox.height).toBe(34);
  expect(saveBox.x + saveBox.width).toBe(1420);
  expect(saveBox.x - cancelBox.x - cancelBox.width).toBe(8);

  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("DOM.enable");
  await devtools.send("CSS.enable");
  const { root } = await devtools.send("DOM.getDocument");
  for (const [selector, family] of [[".edit-ip-pool h2", /^Inter(?: Variable)?$/], [".edit-ip-pool input[data-address]", /^IBM Plex Mono$/]]) {
    const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts).toEqual(expect.arrayContaining([expect.objectContaining({ familyName: expect.stringMatching(family), isCustomFont: true })]));
  }
  await devtools.detach();
  await page.screenshot({ path: testInfo.outputPath("A68-light.png") });
  const background = () => dialog.evaluate(node => globalThis.getComputedStyle(node).backgroundColor);
  const light = await background();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(background).not.toBe(light);
  await page.screenshot({ path: testInfo.outputPath("A68-dark.png") });

  for (const width of [768, 390, 320]) {
    await page.setViewportSize({ width, height: 520 });
    expect(await dialog.boundingBox()).toEqual({ x: Math.max(0, width - 520), y: 0, width: Math.min(width, 520), height: 520 });
    await expect(save).toBeInViewport();
    expect(await dialog.evaluate(node => node.scrollWidth)).toBe(Math.min(width, 520) - 1);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
  }
  await page.screenshot({ path: testInfo.outputPath("A68-narrow-dark.png") });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(edit).toBeFocused();
  await edit.click();
  await cancel.click();
  await expect(edit).toBeFocused();
  await edit.click();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(edit).toBeFocused();
  await edit.click();
  await page.reload();
  await expect(edit).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(writes).toEqual([]);
  expect(requests).toEqual([]);
});

test("U18-A68 emits an edited draft once per explicit save and keeps rejected input", async ({ page }) => {
  let accept = false;
  const { writes, requests } = await mount(page, "?alternate", () => accept);
  const edit = entry(page, "lab-net");
  await edit.click();
  const dialog = drawer(page);
  const name = nameField(dialog);
  const end = dialog.getByRole("textbox", { name: "Last address" });
  const node = dialog.getByRole("combobox", { name: "atlas" });
  const defaultPool = dialog.getByRole("combobox", { name: "Default pool" });
  await expect(name).toHaveValue("lab-net");
  await expect(end).toHaveValue("172.20.1.10");
  await expect(node).toHaveAttribute("data-value", "eth2");
  await expect(defaultPool).toHaveAttribute("data-value", "no");
  await expect(dialog.getByRole("combobox", { name: "hestia" })).toHaveCount(0);
  await name.fill("research-annex");
  await end.fill("172.20.1.8");
  await chooseOption(node, "eth3");
  await chooseOption(defaultPool, "yes");
  await dialog.getByRole("button", { name: "Save pool" }).click();
  const alert = dialog.getByRole("alert").filter({ hasText: "An allocated address would fall outside this range." });
  await expect(alert).toBeVisible();
  await expect(dialog.locator(":focus")).toContainText("An allocated address would fall outside this range.");
  await expect(name).toHaveValue("research-annex");
  await expect(end).toHaveValue("172.20.1.8");
  await expect(node).toHaveAttribute("data-value", "eth3");
  await expect(defaultPool).toHaveAttribute("data-value", "yes");
  expect(writes).toEqual([{
    name: "research-annex", range_end: "172.20.1.8",
    bindings: [{ node_id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b23", interface: "eth3" }], is_default: true,
  }]);

  accept = true;
  await end.fill("172.20.1.9");
  expect(writes).toHaveLength(1);
  await dialog.getByRole("button", { name: "Save pool" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(edit).toBeFocused();
  expect(writes).toEqual([writes[0], { ...writes[0], range_end: "172.20.1.9" }]);
  expect(requests).toEqual([]);
});

test("U18-A68 respects owner permissions for editing and submitting", async ({ page }) => {
  const { writes, requests } = await mount(page, "?alternate&read-only");
  await entry(page, "lab-net").click();
  const dialog = drawer(page);
  await expect(nameField(dialog)).not.toBeEditable();
  await expect(dialog.getByRole("combobox", { name: "atlas" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Save pool" })).toBeDisabled();
  await nameField(dialog).press("Enter");
  expect(writes).toEqual([]);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(entry(page, "lab-net")).toBeFocused();
  await page.goto("/a68-fixture/?denied");
  await expect(page.getByRole("alert").filter({ hasText: "Only administrators can manage network settings." })).toBeVisible();
  await expect(entry(page, "home-lan")).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);
  expect(writes).toEqual([]);
  expect(requests).toEqual([]);
});
