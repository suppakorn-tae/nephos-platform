// Exercises Flow 7 from the Nodes action through selection, rejection and discovery.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { archiveDisk, availablePartition } from "../fixtures/disk-picker-inventory.ts";

let assets;
test.beforeAll(async () => {
  const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const browser = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/selected-devices.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "a82",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = new Map(browser.outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
  assets.set("", `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>Nodes</title>
    ${styles.join("")}<link rel="stylesheet" href="/a82-fixture/selected-devices.css">
    <script defer src="/a82-fixture/selected-devices.js"></script></head><body><div id="fixture"></div></body></html>`);
});

const entry = page => page.getByRole("button", { name: "Add node", exact: true });
const drawer = page => page.getByRole("dialog", { name: "Add node" });
const addDevice = page => drawer(page).getByRole("button", { name: "Add disk or partition" });
const heading = page => drawer(page).getByRole("heading", { name: "Choose disks and partitions" });
const done = (page, count) => drawer(page).getByRole("button", { name: `Done (${count} selected)` });
const generate = page => drawer(page).getByRole("button", { name: "Generate join command" });
const nameInput = page => drawer(page).getByRole("textbox", { name: "Name" });
const button = (page, name) => drawer(page).getByRole("button", { name });

async function mount(page, query = "") {
  const actions = [];
  const requests = [];
  await page.exposeFunction("recordA82", event => { actions.push(event); });
  await page.route("**/api/**", route => {
    requests.push(route.request().method());
    return route.abort();
  });
  await page.route("**/a82-fixture/**", route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({
      contentType: name.endsWith(".js") ? "application/javascript" : name.endsWith(".css") ? "text/css" : "text/html",
      body: assets.get(name),
    });
  });
  await page.goto(`/a82-fixture/${query}`);
  await entry(page).press("Enter");
  await expect(nameInput(page)).toBeFocused();
  return { actions, requests };
}

async function capture(page, testInfo, name) {
  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const path = env.A82_SCREENSHOTS ? join(env.A82_SCREENSHOTS, name) : testInfo.outputPath(name);
  await page.screenshot({ path, animations: "disabled" });
}

test("A82 enters with a checked row and preserves the draft through rejection and clearing", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const { actions, requests } = await mount(page);
  await page.keyboard.press("Tab");
  await expect(addDevice(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(heading(page)).toBeFocused();
  await expect(done(page, 0)).toBeVisible();
  await expect(drawer(page).getByText("Optional storage selection for unattended joins.")).toBeVisible();

  const list = drawer(page).getByRole("list");
  const partition = list.getByRole("checkbox", { name: /Partition 3.*400 GiB/ });
  const spare = list.getByRole("checkbox", { name: /WD Blue.*256 GiB/ });
  await page.keyboard.press("Tab");
  await expect(partition).toBeFocused();
  await page.keyboard.press("Space");
  await expect(partition).toBeFocused();
  await expect(partition).toBeChecked();
  await expect(spare).not.toBeChecked();
  await expect(done(page, 1)).toBeVisible();
  await expect(generate(page)).toBeDisabled();
  await expect(button(page, "Cancel")).toBeVisible();
  await expect(button(page, "Close")).toBeVisible();
  await expect(list.getByRole("listitem")).toHaveCount(5);
  for (const reason of ["Partitioned", "Boot", "Mounted"]) {
    const row = list.getByRole("listitem").filter({ hasText: reason });
    await expect(row.getByText(reason, { exact: true })).toBeVisible();
    await expect(row.getByRole("checkbox")).toHaveCount(0);
  }
  expect(await drawer(page).boundingBox()).toEqual({ x: 924, y: 48, width: 520, height: 856 });
  const [fieldBox, listBox, doneBox] = await Promise.all([
    nameInput(page).boundingBox(), list.boundingBox(), done(page, 1).boundingBox(),
  ]);
  expect(listBox.x).toBe(fieldBox.x);
  expect(listBox.width).toBe(fieldBox.width);
  expect(doneBox.y).toBeGreaterThan(listBox.y + listBox.height);
  await capture(page, testInfo, "A82-light.png");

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
  await expect(partition).toBeChecked();
  await capture(page, testInfo, "A82-dark.png");
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(done(page, 1)).toBeInViewport({ ratio: 1 });
    await expect(generate(page)).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    expect(await list.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
  }
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(background).toBe(light);
  await capture(page, testInfo, "A82-320.png");

  await nameInput(page).fill("boreas-9");
  await generate(page).press("Enter");
  await expect(done(page, 1)).toBeVisible();
  await done(page, 1).press("Enter");
  await expect(addDevice(page)).toBeFocused();
  await expect(drawer(page).getByRole("heading", { name: "Selected devices" })).toBeVisible();
  await expect.poll(() => actions).toEqual([
    { action: "toggle", id: availablePartition, checked: true },
    { action: "done", paths: [availablePartition] },
  ]);

  await generate(page).press("Enter");
  await expect(drawer(page).getByRole("heading", { name: "Selected devices" })).toBeFocused();
  await expect(drawer(page).getByText("Review the selected devices.")).toBeVisible();
  await expect(drawer(page).getByText("Request ID req-a82.")).toBeVisible();
  await addDevice(page).press("Enter");
  await expect(nameInput(page)).toHaveValue("boreas-9");
  await expect(partition).toBeChecked();
  await partition.press("Space");
  await expect(partition).toBeFocused();
  await expect(partition).not.toBeChecked();
  await expect(spare).not.toBeChecked();
  await done(page, 0).press("Enter");
  await expect(addDevice(page)).toBeFocused();
  await expect(drawer(page).getByRole("heading", { name: "Detect on the new node" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Join command ready" })).toHaveCount(0);

  await generate(page).press("Enter");
  const ready = page.getByRole("dialog", { name: "Join command ready" });
  await expect(ready.getByRole("heading", { name: "Join command ready" })).toBeFocused();
  await expect(ready.getByText(/Choose and confirm it in the terminal/)).toBeVisible();
  await expect(ready.locator("pre").getByText(/--token FIXTURE_DISCOVERY_ONLY/)).toBeVisible();
  await expect(ready.locator("pre")).not.toContainText("--disk");
  await page.keyboard.press("Escape");
  await expect(entry(page)).toBeFocused();

  await entry(page).press("Enter");
  await addDevice(page).press("Enter");
  await partition.press("Space");
  await expect(done(page, 1)).toBeVisible();
  await page.reload();
  await expect(entry(page)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(actions).toEqual([
    { action: "toggle", id: availablePartition, checked: true },
    { action: "done", paths: [availablePartition] },
    { action: "generate", draft: { node_name: "boreas-9", disk_device: availablePartition, ttl_s: 1800 } },
    { action: "toggle", id: availablePartition, checked: false },
    { action: "done", paths: [] },
    { action: "generate", draft: { node_name: "boreas-9", ttl_s: 1800 } },
    { action: "toggle", id: availablePartition, checked: true },
  ]);
  expect(requests).toEqual([]);
});

test("A82 shows changed eligibility and keeps unavailable checked devices removable", async ({ page }) => {
  const { actions, requests } = await mount(page, "?changed");
  await expect(nameInput(page)).toHaveValue("aspen-42");
  await addDevice(page).press("Enter");
  const archive = drawer(page).getByRole("checkbox", { name: /Cobalt Archive.*768 GiB/ });
  await expect(archive).toBeChecked();
  await expect(archive).toBeEnabled();
  await expect(done(page, 1)).toBeDisabled();
  await expect(done(page, 1)).toHaveAccessibleDescription("Uncheck unavailable devices to apply this selection.");
  await done(page, 1).press("Enter");
  for (const reason of ["Read-only", "Overlaps Cobalt Archive"]) {
    const row = drawer(page).getByRole("listitem").filter({ hasText: reason });
    await expect(row.getByText(reason, { exact: true })).toBeVisible();
    await expect(row.getByRole("checkbox")).toHaveCount(0);
  }
  await archive.press("Space");
  await expect(heading(page)).toBeFocused();
  const formatted = drawer(page).getByRole("listitem").filter({ hasText: "Formatted" });
  await expect(formatted.getByRole("checkbox")).toHaveCount(0);
  await expect(formatted.getByText(archiveDisk, { exact: true })).toBeVisible();
  await expect(done(page, 0)).toBeEnabled();
  await expect(drawer(page).getByRole("checkbox", { name: /Tundra.*128 GiB/ })).toBeEnabled();
  await done(page, 0).press("Enter");
  await expect(addDevice(page)).toBeFocused();
  await expect(generate(page)).toBeDisabled();
  await generate(page).press("Enter");
  await expect.poll(() => actions).toEqual([
    { action: "toggle", id: archiveDisk, checked: false },
    { action: "done", paths: [] },
  ]);
  expect(requests).toEqual([]);
});

test("A82 honors read-only owner inputs and allows dismissal", async ({ page }) => {
  const { actions, requests } = await mount(page, "?changed&read-only");
  await expect(nameInput(page)).toHaveValue("aspen-42");
  await expect(nameInput(page)).toHaveAttribute("readonly", "");
  await expect(drawer(page).getByText(archiveDisk, { exact: false })).toBeVisible();
  await expect(addDevice(page)).toHaveCount(0);
  await expect(generate(page)).toBeDisabled();
  await button(page, "Cancel").press("Enter");
  await expect(entry(page)).toBeFocused();
  expect(actions).toEqual([]);
  expect(requests).toEqual([]);
});
