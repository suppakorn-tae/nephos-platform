import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

let assets;
test.beforeAll(async () => {
  const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/pool-in-use.tsx", import.meta.url))],
    outdir: "fixture", bundle: true, jsx: "automatic", write: false,
    define: { process: '{"env":{}}', "process.env.NODE_ENV": '"production"' },
  });
  assets = new Map(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
  assets.set("", `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>Network settings</title>
    ${styles.join("")}<link rel="stylesheet" href="pool-in-use.css">
    <script defer src="pool-in-use.js"></script></head><body><div id="fixture"></div></body></html>`);
});

async function mount(page, query = "") {
  const mutations = [];
  await page.exposeFunction("recordPoolMutation", () => { mutations.push("submit"); });
  await page.route("**/api/**", route => {
    mutations.push(route.request().method());
    return route.abort();
  });
  await page.route("**/a69-fixture/**", route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({
      contentType: name.endsWith(".js") ? "application/javascript" : name.endsWith(".css") ? "text/css" : "text/html",
      body: assets.get(name),
    });
  });
  await page.goto(`/a69-fixture/${query}`);
  return mutations;
}

const drawer = page => page.getByRole("dialog", { name: "Pool in use" });
const entry = (page, name) => page.getByRole("button", { name: `Delete pool ${name}`, exact: true });

test("A69 follows the reference drawer layout and supports keyboard dismissal and return", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const mutations = await mount(page);
  const remove = entry(page, "home-lan");
  await expect(remove).toBeVisible();
  await remove.focus();
  await page.keyboard.press("Enter");

  const dialog = drawer(page);
  const heading = dialog.getByRole("heading", { name: "Pool in use" });
  const dismiss = dialog.getByRole("button", { name: "Close pool in use" });
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  const back = dialog.getByRole("button", { name: "Back to IP pools" });
  const allocation = dialog.getByRole("region", { name: "Address allocation" });
  await expect(dialog).toHaveAccessibleDescription("Delete IP pool");
  await expect(heading).toBeFocused();
  await expect(dialog.getByRole("alert")).toContainText("choose another default");
  await expect(allocation).toContainText("Pool · home-lan");
  await expect(allocation).toContainText("10.10.40.121");
  await expect(allocation.getByText("Assigned to", { exact: true })).toBeVisible();
  await expect(allocation.getByText("dev-1", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button")).toHaveCount(3);
  for (const button of [dismiss, close, back]) {
    await expect(button).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(button).toBeFocused();
  }

  expect(await dialog.boundingBox()).toEqual({ x: 924, y: 48, width: 520, height: 856 });
  const [source, target] = await allocation.locator(".pool-allocation-path > div").all();
  const [left, right, closeBox, backBox] = await Promise.all([source, target, close, back].map(item => item.boundingBox()));
  expect(left.y).toBe(right.y);
  expect(left.x + left.width).toBeLessThan(right.x);
  expect(Math.abs(left.y - 433)).toBeLessThan(16);
  expect(Math.abs(backBox.y - 855)).toBeLessThan(8);
  expect(backBox.x - closeBox.x - closeBox.width).toBe(8);

  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("DOM.enable");
  await devtools.send("CSS.enable");
  const { root } = await devtools.send("DOM.getDocument");
  for (const [selector, family] of [[".pool-in-use h2", /^Inter(?: Variable)?$/],
    [".pool-allocation code", /^IBM Plex Mono$/]]) {
    const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts).toEqual(expect.arrayContaining([
      expect.objectContaining({ familyName: expect.stringMatching(family), isCustomFont: true }),
    ]));
  }
  await devtools.detach();
  await heading.focus();
  await page.screenshot({ path: testInfo.outputPath("A69-light.png") });
  const color = () => dialog.evaluate(node => globalThis.getComputedStyle(node).backgroundColor);
  const light = await color();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(color).not.toBe(light);
  await page.screenshot({ path: testInfo.outputPath("A69-dark.png") });

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(remove).toBeFocused();
  await page.keyboard.press("Enter");
  await back.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /Pseudo public IP pools/ })).toBeFocused();
  await remove.click();
  await close.click();
  await expect(remove).toBeFocused();
  await remove.click();
  await dismiss.click();
  await expect(remove).toBeFocused();
  await remove.click();
  await page.reload();
  await expect(remove).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(mutations).toEqual([]);
});

test("A69 follows revised allocation inputs and access, and stacks on a narrow screen", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 520 });
  await page.emulateMedia({ colorScheme: "dark" });
  const mutations = await mount(page, "?alternate");
  await entry(page, "research-annex").click();
  const dialog = drawer(page);
  await expect(dialog.locator("dl")).toContainText("research-annex");
  await expect(dialog.locator("dl")).toContainText("172.20.1.4");
  await expect(dialog.locator("dl")).toContainText("research-observability-workload-east");
  await expect(dialog.getByRole("alert")).toContainText("Release all addresses in the pool before deleting it.");
  const [source, target] = await dialog.locator(".pool-allocation-path > div").all();
  expect((await source.boundingBox()).y).toBeLessThan((await target.boundingBox()).y);
  expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 520 });
  expect(await dialog.evaluate(node => node.scrollWidth)).toBeLessThanOrEqual(320);
  await target.scrollIntoViewIfNeeded();
  await expect(target).toBeInViewport();
  await expect(dialog.getByRole("button", { name: "Back to IP pools" })).toBeInViewport();
  await page.setViewportSize({ width: 320, height: 640 });
  await page.screenshot({ path: testInfo.outputPath("A69-narrow-dark.png") });

  await page.goto("/a69-fixture/?alternate&denied");
  await expect(page.getByRole("alert")).toContainText("Only administrators can manage network settings.");
  await expect(entry(page, "research-annex")).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
  expect(mutations).toEqual([]);
});
