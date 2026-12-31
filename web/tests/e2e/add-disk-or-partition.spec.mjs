import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { archiveDisk, availablePartition, spareDisk } from "../fixtures/disk-picker-inventory.ts";

let assets;
test.beforeAll(async () => {
  const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const entry = fileURLToPath(new URL("../fixtures/add-disk-or-partition.tsx", import.meta.url));
  const browser = await build({
    entryPoints: [entry], bundle: true, jsx: "automatic", write: false,
    outdir: "a81", define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = new Map(browser.outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
  assets.set("", `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>Nodes</title>
    ${styles.join("")}<link rel="stylesheet" href="/a81-fixture/add-disk-or-partition.css">
    <script defer src="/a81-fixture/add-disk-or-partition.js"></script></head><body><div id="fixture"></div></body></html>`);
});

const entry = page => page.getByRole("button", { name: "Add node", exact: true });
const drawer = page => page.getByRole("dialog");
const addDevice = page => drawer(page).getByRole("button", { name: "Add disk or partition" });
const heading = page => drawer(page).getByRole("heading", { name: "Choose disks and partitions" });
const done = (page, count) => drawer(page).getByRole("button", { name: `Done (${count} selected)` });
const generate = page => drawer(page).getByRole("button", { name: "Generate join command" });

async function mount(page, query = "") {
  const actions = [];
  const requests = [];
  await page.exposeFunction("recordA81", event => { actions.push(event); });
  await page.route("**/api/**", route => {
    requests.push(route.request().method());
    return route.abort();
  });
  await page.route("**/a81-fixture/**", route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({
      contentType: name.endsWith(".js") ? "application/javascript" : name.endsWith(".css") ? "text/css" : "text/html",
      body: assets.get(name),
    });
  });
  await page.goto(`/a81-fixture/${query}`);
  await entry(page).press("Enter");
  return { actions, requests };
}

async function capture(page, testInfo, name) {
  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const path = env.A81_SCREENSHOTS ? join(env.A81_SCREENSHOTS, name + ".png") : testInfo.outputPath(name + ".png");
  await page.screenshot({ path, animations: "disabled" });
}

test("A81 keeps the picker open and returns inventory paths in pool order on Done", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const { actions, requests } = await mount(page);
  const name = drawer(page).getByRole("textbox", { name: "Name", exact: true });
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("boreas");
  await page.keyboard.press("Tab");
  await expect(addDevice(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(heading(page)).toBeFocused();
  await expect(drawer(page).getByText("Example inventory · 2 disks")).toBeVisible();
  const list = drawer(page).getByRole("list");
  await expect(list.getByRole("listitem")).toHaveCount(5);
  for (const [index, reason] of ["Partitioned", "Boot", "Mounted"].entries()) {
    const row = list.getByRole("listitem").nth(index);
    await expect(row.getByText(reason, { exact: true })).toBeVisible();
    await expect(row.getByRole("checkbox")).toHaveCount(0);
  }
  const partition = list.getByRole("checkbox", { name: /Partition 3.*400 GiB/ });
  const spare = list.getByRole("checkbox", { name: /WD Blue.*256 GiB/ });
  await expect(done(page, 0)).toBeVisible();
  await expect(generate(page)).toBeDisabled();
  expect(await drawer(page).boundingBox()).toEqual({ x: 924, y: 48, width: 520, height: 856 });
  const [fieldBox, listBox, doneBox] = await Promise.all([name.boundingBox(), list.boundingBox(), done(page, 0).boundingBox()]);
  expect(listBox.x).toBe(fieldBox.x);
  expect(listBox.width).toBe(fieldBox.width);
  expect(doneBox.y).toBeGreaterThan(listBox.y + listBox.height);
  await capture(page, testInfo, "A81-light");

  const devtools = await page.context().newCDPSession(page);
  await devtools.send("DOM.enable");
  await devtools.send("CSS.enable");
  const { root } = await devtools.send("DOM.getDocument");
  for (const [selector, familyName] of [[".node-picker-row code", "IBM Plex Mono"], [".node-picker-row strong", "Inter Variable"]]) {
    const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts.filter(font => font.glyphCount)).toEqual([expect.objectContaining({ familyName, isCustomFont: true })]);
  }
  await devtools.detach();

  const background = () => drawer(page).evaluate(element => globalThis.getComputedStyle(element).backgroundColor);
  const light = await background();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(background).not.toBe(light);
  await capture(page, testInfo, "A81-dark");
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(done(page, 0)).toBeInViewport({ ratio: 1 });
    await expect(generate(page)).toBeInViewport();
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    expect(await list.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(await list.evaluate(element => element.clientWidth));
  }
  await capture(page, testInfo, "A81-320-dark");
  await page.setViewportSize({ width: 1444, height: 904 });

  await page.keyboard.press("Tab");
  await expect(partition).toBeFocused();
  await spare.check();
  await partition.press("Space");
  await expect(partition).toBeFocused();
  await expect(done(page, 2)).toBeVisible();
  await partition.press("Space");
  await expect(done(page, 1)).toBeVisible();
  await partition.press("Space");
  await done(page, 2).press("Enter");
  await expect(addDevice(page)).toBeFocused();
  await expect(drawer(page).getByRole("heading", { name: "Selected devices" })).toBeVisible();
  await expect.poll(() => actions).toEqual([
    { action: "toggle", id: spareDisk, checked: true },
    { action: "toggle", id: availablePartition, checked: true },
    { action: "toggle", id: availablePartition, checked: false },
    { action: "toggle", id: availablePartition, checked: true },
    { action: "done", paths: [spareDisk, availablePartition] },
  ]);

  await name.fill("boreas-7");
  await generate(page).click();
  await expect(drawer(page).getByRole("heading", { name: "Selected devices" })).toBeFocused();
  await expect(drawer(page).getByText("Review the selected devices.")).toBeVisible();
  await expect(drawer(page).getByText("Request ID req-a81.")).toBeVisible();
  await addDevice(page).click();
  await expect(heading(page)).toBeFocused();
  await expect(partition).toBeChecked();
  await expect(spare).toBeChecked();
  await expect(name).toHaveValue("boreas-7");
  await expect.poll(() => actions.at(-1)).toEqual({
    action: "generate", draft: { node_name: "boreas-7", disk_device: spareDisk, additional_disk_devices: [availablePartition] },
  });
  await page.keyboard.press("Escape");
  await expect(entry(page)).toBeFocused();
  await entry(page).click();
  await addDevice(page).click();
  await page.reload();
  await expect(entry(page)).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);
  expect(actions).toHaveLength(6);
  expect(requests).toEqual([]);
});

test("A81 follows changed inventory, checked IDs and action permissions", async ({ page }) => {
  const { actions, requests } = await mount(page, "?restricted");
  await expect(drawer(page).getByRole("textbox", { name: "Name" })).toHaveValue("aspen-42");
  await expect(generate(page)).toBeDisabled();
  await addDevice(page).click();
  await expect(drawer(page).getByText("Example inventory · 1 disk")).toBeVisible();
  await expect(drawer(page).getByRole("checkbox", { name: /Cobalt Archive.*768 GiB/ })).toBeChecked();
  await expect(drawer(page).getByText(archiveDisk, { exact: true })).toBeVisible();
  await done(page, 1).click();
  await expect.poll(() => actions).toEqual([{ action: "done", paths: [archiveDisk] }]);
  await expect(generate(page)).toBeDisabled();
  expect(requests).toEqual([]);
});

test("A81 withholds the picker entry when selection is unavailable", async ({ page }) => {
  const { actions, requests } = await mount(page, "?read-only");
  await expect(addDevice(page)).toHaveCount(0);
  await expect(drawer(page).getByRole("checkbox")).toHaveCount(0);
  await drawer(page).getByRole("button", { name: "Cancel" }).click();
  await expect(entry(page)).toBeFocused();
  expect(actions).toEqual([]);
  expect(requests).toEqual([]);
});

test("A81 returns an empty selection when the inventory is empty", async ({ page }) => {
  const { actions, requests } = await mount(page, "?empty");
  await addDevice(page).click();
  await expect(drawer(page).getByText("No disks or partitions were reported.")).toBeVisible();
  await done(page, 0).click();
  await expect(addDevice(page)).toBeFocused();
  await expect.poll(() => actions).toEqual([{ action: "done", paths: [] }]);
  expect(requests).toEqual([]);
});
