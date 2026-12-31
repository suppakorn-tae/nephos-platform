import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

let assets;
test.beforeAll(async () => {
  const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/interface-unavailable.tsx", import.meta.url))],
    outdir: "fixture", bundle: true, jsx: "automatic", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = new Map(bundle.outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
  assets.set("", `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>Network settings</title>
    ${styles.join("")}<link rel="stylesheet" href="/a74-fixture/interface-unavailable.css">
    <script defer src="/a74-fixture/interface-unavailable.js"></script></head><body><div id="fixture"></div></body></html>`);
});

async function mount(page, query = "") {
  const events = [];
  const requests = [];
  await page.exposeFunction("recordA74Event", event => events.push(event));
  await page.route("**/api/**", route => {
    requests.push(route.request().method());
    return route.abort();
  });
  await page.route("**/a74-fixture/**", route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({
      contentType: name.endsWith(".js") ? "application/javascript" : name.endsWith(".css") ? "text/css" : "text/html",
      body: assets.get(name),
    });
  });
  await page.goto(`/a74-fixture/${query}`);
  return { events, requests };
}

const add = page => page.getByRole("button", { name: "+ Add pool", exact: true });
const editor = page => page.getByRole("dialog", { name: "Add IP pool" });
const picker = page => page.getByRole("dialog", { name: "Choose serving interface" });
const unavailable = page => page.getByRole("dialog", { name: "Interface unavailable" });
const entry = (page, node) => editor(page).getByRole("button", { name: `Choose serving interface for ${node}` });
const close = page => unavailable(page).locator("footer").getByRole("button", { name: "Close", exact: true });
const chooseAnother = page => unavailable(page).getByRole("button", { name: "Choose another interface" });

async function open(page, node) {
  await add(page).focus();
  await page.keyboard.press("Enter");
  await entry(page, node).focus();
  await page.keyboard.press("Enter");
  await expect(picker(page).getByRole("combobox", { name: "Interface" })).toBeFocused();
  const bounds = await picker(page).boundingBox();
  await picker(page).getByRole("button", { name: "Apply selection" }).focus();
  await page.keyboard.press("Enter");
  await expect(unavailable(page).getByRole("heading")).toBeFocused();
  expect(await unavailable(page).boundingBox()).toEqual(bounds);
}

async function capture(page, testInfo, name) {
  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const path = env.A74_SCREENSHOTS ? join(env.A74_SCREENSHOTS, name + ".png") : testInfo.outputPath(name + ".png");
  await page.screenshot({ path, animations: "disabled" });
}

async function renderedFonts(page, selector) {
  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const session = await page.context().newCDPSession(page);
  await session.send("DOM.enable");
  await session.send("CSS.enable");
  const { root } = await session.send("DOM.getDocument");
  const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
  const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
  await session.detach();
  return fonts.map(font => font.familyName);
}

test("A74 enters from Apply and recovers into the scoped A73 picker without another write", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const { events, requests } = await mount(page);
  await open(page, "forge-1");
  const dialog = unavailable(page);
  const node = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b21";
  await expect(dialog.locator("dd")).toHaveText(["lab-net", "forge-1", "enp3s0.120", "Missing from Strata inventory"]);
  await expect(dialog.getByRole("alert")).toHaveCount(1);
  await expect(dialog.getByRole("alert")).toContainText("select an interface from forge-1");
  await expect(dialog.getByRole("button", { name: "Apply selection" })).toHaveCount(0);
  const bounds = await dialog.boundingBox();
  expect(bounds?.width).toBeGreaterThanOrEqual(515);
  expect(bounds?.width).toBeLessThanOrEqual(525);
  expect(bounds?.y).toBeGreaterThanOrEqual(48);
  expect(bounds?.y).toBeLessThanOrEqual(52);
  expect(bounds.y + bounds.height).toBe(904);
  expect(await renderedFonts(page, "[data-interface-unavailable] h2")).toEqual(["Inter Variable"]);
  await capture(page, testInfo, "light");

  await page.keyboard.press("Tab");
  await expect(dialog.locator("header").getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(chooseAnother(page)).toBeFocused();
  await page.keyboard.press("Enter");
  const choices = picker(page).getByRole("combobox", { name: "Interface" });
  await expect(choices).toBeFocused();
  await expect(choices).toHaveText("Choose an interface");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option", { name: "enp4s0" })).toBeVisible();
  await expect(page.getByRole("option", { name: /enp3s0/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(entry(page, "forge-1")).toBeFocused();
  await expect(editor(page).getByRole("textbox", { name: "Name", exact: true })).toHaveValue("lab-net");
  expect(events).toEqual([
    { action: "open", input: { node } },
    { action: "apply", input: { ip_pool: "lab", etag: '"pool-version"', bindings: [{ node_id: node, interface: "enp3s0.120" }] } },
    { action: "refresh", input: { node } },
  ]);

  expect(requests).toEqual([]);
});

test("A74 renders themed and narrow layouts and retains Close when recovery is denied", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  const { events, requests } = await mount(page);
  await open(page, "forge-1");
  await expect(unavailable(page)).toHaveCSS("background-color", "rgb(28, 30, 33)");
  await capture(page, testInfo, "dark");
  for (const width of [1024, 768, 390]) {
    await page.setViewportSize({ width, height: 700 });
    await expect(close(page)).toBeInViewport();
    await expect(chooseAnother(page)).toBeInViewport();
  }
  await page.setViewportSize({ width: 320, height: 700 });
  await expect(close(page)).toBeInViewport();
  await expect(chooseAnother(page)).toBeInViewport();
  await expect(unavailable(page)).toHaveCSS("width", "320px");
  const closeBounds = await close(page).boundingBox();
  const chooseBounds = await chooseAnother(page).boundingBox();
  expect(closeBounds.height).toBeGreaterThanOrEqual(44);
  expect(chooseBounds.height).toBeGreaterThanOrEqual(44);
  expect(chooseBounds.y).toBeGreaterThanOrEqual(closeBounds.y + closeBounds.height);
  expect(await unavailable(page).evaluate(dialog => dialog.scrollWidth)).toBeLessThanOrEqual(320);
  await capture(page, testInfo, "320");

  await page.goto("/a74-fixture/?alternate&denied");
  await open(page, "atlas");
  const dialog = unavailable(page);
  await expect(dialog.locator("dd")).toHaveText(["storage-lan", "atlas", "uplink-8", "Missing from Strata inventory"]);
  await expect(dialog.getByRole("alert")).toContainText("Request ID req-a74");
  await expect(chooseAnother(page)).toHaveCount(0);
  await close(page).focus();
  await page.keyboard.press("Enter");
  await expect(entry(page, "atlas")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(add(page)).toBeFocused();

  await open(page, "atlas");
  await expect.poll(() => events.map(event => event.action)).toEqual([
    "open", "apply", "open", "apply", "open", "apply",
  ]);
  await page.reload();
  await expect(add(page)).toBeVisible();
  await expect(unavailable(page)).toHaveCount(0);
  expect(events).toHaveLength(6);
  expect(requests).toEqual([]);
});

test("A74 recovery leaves a failed inventory read in A73 without repeating Apply", async ({ page }) => {
  const { events, requests } = await mount(page, "?refresh-fails");
  await open(page, "forge-1");
  await chooseAnother(page).click();
  await expect(picker(page).getByRole("alert")).toHaveText(/Couldn’t load interfaces.*Retry the inventory read.*req-refresh/);
  await expect(picker(page).getByRole("heading")).toBeFocused();
  await expect(picker(page).getByRole("button", { name: "Apply selection" })).toBeDisabled();
  expect(events.map(event => event.action)).toEqual(["open", "apply", "refresh"]);
  expect(requests).toEqual([]);
});
