import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { chooseOption } from "../choose-option.mjs";

let assets;
test.beforeAll(async () => {
  const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/choose-serving-interface.tsx", import.meta.url))],
    outdir: "fixture", bundle: true, jsx: "automatic", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = new Map(bundle.outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
  assets.set("", `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>Network settings</title>
    ${styles.join("")}<link rel="stylesheet" href="/a73-fixture/choose-serving-interface.css">
    <script defer src="/a73-fixture/choose-serving-interface.js"></script></head><body><div id="fixture"></div></body></html>`);
});

async function mount(page, query = "", waitForRefresh) {
  const events = [];
  const requests = [];
  await page.exposeFunction("recordInterfaceEvent", async event => {
    events.push(event);
    if (event.action === "refresh") await waitForRefresh;
  });
  await page.route("**/api/**", route => {
    requests.push(route.request().method());
    return route.abort();
  });
  await page.route("**/a73-fixture/**", route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({
      contentType: name.endsWith(".js") ? "application/javascript" : name.endsWith(".css") ? "text/css" : "text/html",
      body: assets.get(name),
    });
  });
  await page.goto(`/a73-fixture/${query}`);
  return { events, requests };
}

const add = page => page.getByRole("button", { name: "+ Add pool", exact: true });
const editor = page => page.getByRole("dialog", { name: "Add IP pool" });
const drawer = page => page.getByRole("dialog", { name: "Choose serving interface" });
const entry = (page, node) => editor(page).getByRole("button", { name: `Choose serving interface for ${node}` });

async function open(page, node) {
  await add(page).click();
  await entry(page, node).focus();
  await page.keyboard.press("Enter");
  await expect(drawer(page)).toBeVisible();
}

async function capture(page, testInfo, name) {
  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const path = env.A73_SCREENSHOTS ? join(env.A73_SCREENSHOTS, name + ".png") : testInfo.outputPath(name + ".png");
  await page.screenshot({ path, animations: "disabled" });
}

test("A73 opens from A20, matches the reference drawer and restores focus on exit", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const { events, requests } = await mount(page);
  await open(page, "forge-1");
  const dialog = drawer(page);
  const picker = dialog.getByRole("combobox", { name: "Interface" });
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  const apply = dialog.getByRole("button", { name: "Apply selection" });
  const node = dialog.getByRole("textbox", { name: "Node" });

  await expect(picker).toBeFocused();
  await expect(node).toHaveValue("forge-1");
  await expect(picker).toHaveText("enp3s0.120 · VLAN 120");
  await expect(dialog.getByRole("textbox", { name: "Link" })).toHaveValue("Up");
  await expect(dialog.getByRole("textbox", { name: "Inventory" })).toHaveValue("Strata");
  await page.keyboard.press("Tab");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(apply).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(picker).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option", { name: "enp4s0" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(picker).toBeFocused();

  expect(await dialog.boundingBox()).toEqual({ x: 924, y: 48, width: 520, height: 856 });
  const nodeBox = await node.boundingBox();
  const pickerBox = await picker.boundingBox();
  expect(nodeBox.x).toBe(949);
  expect(pickerBox.x).toBe(nodeBox.x);
  expect(pickerBox.width).toBe(nodeBox.width);
  expect(pickerBox.y - nodeBox.y).toBeCloseTo(86, -1);
  const applyBox = await apply.boundingBox();
  const cancelBox = await cancel.boundingBox();
  expect(applyBox.x - cancelBox.x - cancelBox.width).toBe(8);
  expect(applyBox.y).toBe(857);

  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("DOM.enable");
  await devtools.send("CSS.enable");
  const { root } = await devtools.send("DOM.getDocument");
  const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".serving-interface-drawer h2" });
  const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts).toEqual(expect.arrayContaining([
    expect.objectContaining({ familyName: expect.stringMatching(/^Inter(?: Variable)?$/), isCustomFont: true }),
  ]));
  await devtools.detach();
  const background = () => dialog.evaluate(element => globalThis.getComputedStyle(element).backgroundColor);
  const light = await background();
  await capture(page, testInfo, "A73-light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(background).not.toBe(light);
  await capture(page, testInfo, "A73-dark");

  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 560 });
    const bounds = await dialog.boundingBox();
    expect(bounds.width).toBe(Math.min(width, 520));
    expect(bounds.x + bounds.width).toBe(width);
    await expect(apply).toBeInViewport();
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
  }
  await expect(dialog.getByText(/Confirm the interface reaches the pool LAN/)).toBeInViewport();
  await capture(page, testInfo, "A73-320-dark");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(entry(page, "forge-1")).toBeFocused();
  await expect(editor(page).getByRole("textbox", { name: "Name", exact: true })).toHaveValue("isolated-lan");
  await entry(page, "forge-1").click();
  await cancel.click();
  await expect(entry(page, "forge-1")).toBeFocused();
  await entry(page, "forge-1").click();
  await page.reload();
  await expect(add(page)).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(events.map(event => event.action)).toEqual(["open", "open", "open"]);
  expect(requests.filter(method => method !== "GET")).toEqual([]);
});

test("A73 reserves the field grid and announces loading once during inventory refresh", async ({ page }) => {
  const refresh = Promise.withResolvers();
  await mount(page, "?empty", refresh.promise);
  await open(page, "forge-1");
  const dialog = drawer(page);
  const inventory = dialog.getByRole("textbox", { name: "Inventory" });
  const apply = dialog.getByRole("button", { name: "Apply selection" });
  const initial = await inventory.boundingBox();
  const footer = await apply.boundingBox();
  await expect(dialog.getByRole("status")).toHaveText("Strata reported no interfaces for this node.");
  await dialog.getByRole("button", { name: "Refresh interfaces" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Loading serving interfaces…");
  await expect(dialog.getByRole("status")).toHaveCount(1);
  expect(await inventory.boundingBox()).toEqual(initial);
  expect(await apply.boundingBox()).toEqual(footer);
  refresh.resolve();
  await expect(dialog.getByRole("combobox", { name: "Interface" })).toBeEnabled();
  await expect(dialog.getByRole("status")).toHaveCount(0);
  expect(await inventory.boundingBox()).toEqual(initial);
  await expect(apply).toBeDisabled();
});

test("A73 reflects missing inventory and blocked removal, then applies the alternate binding explicitly", async ({ page }) => {
  const { events, requests } = await mount(page, "?alternate&missing");
  await open(page, "atlas");
  const dialog = drawer(page);
  const picker = dialog.getByRole("combobox", { name: "Interface" });
  const apply = dialog.getByRole("button", { name: "Apply selection" });
  await expect(dialog.getByRole("heading")).toBeFocused();
  await expect(dialog.getByRole("textbox", { name: "Node" })).toHaveValue("atlas");
  await expect(dialog.getByRole("alert")).toContainText("Serving interface unavailable");
  await expect(dialog.getByRole("alert")).toContainText("req-a73");
  await expect(dialog.getByRole("status")).toContainText("Removal blocked");
  await expect(apply).toBeDisabled();
  await dialog.getByRole("button", { name: "Refresh interfaces" }).click();
  await expect(picker).toHaveText("uplink-8");
  await expect(dialog.getByRole("textbox", { name: "Link" })).toHaveValue("Down");
  await chooseOption(picker, { label: "lan0.305 · VLAN 305" });
  await expect(dialog.getByRole("textbox", { name: "Link" })).toHaveValue("Up");
  expect(events.map(event => event.action)).toEqual(["open", "refresh", "select"]);
  await apply.click();
  await expect(dialog).toHaveCount(0);
  await expect(entry(page, "atlas")).toBeFocused();
  await expect(editor(page).getByText("lan0.305", { exact: true })).toBeVisible();
  const node = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b23";
  expect(events).toEqual([
    { action: "open", input: { node } },
    { action: "refresh", input: { node } },
    { action: "select", input: { node_id: node, interface: "lan0.305" } },
    { action: "apply", input: { node_id: node, interface: "lan0.305" } },
  ]);
  expect(requests.filter(method => method !== "GET")).toEqual([]);
});

test("A73 read-only mode suppresses unavailable actions", async ({ page }) => {
  const { events } = await mount(page, "?alternate&read-only&missing");
  await open(page, "atlas");
  await expect(drawer(page).getByRole("combobox", { name: "Interface" })).toBeDisabled();
  await expect(drawer(page).getByRole("button", { name: "Apply selection" })).toHaveCount(0);
  await expect(drawer(page).getByRole("button", { name: "Refresh interfaces" })).toHaveCount(0);
  await drawer(page).getByRole("button", { name: "Close" }).click();
  await expect(entry(page, "atlas")).toBeFocused();
  expect(events.map(event => event.action)).toEqual(["open"]);
});

test("A73 entry follows the owner's permissions", async ({ page }) => {
  const { events } = await mount(page, "?denied");
  await add(page).click();
  await expect(editor(page)).toBeVisible();
  await expect(entry(page, "forge-1")).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);
  expect(events).toEqual([]);
});
