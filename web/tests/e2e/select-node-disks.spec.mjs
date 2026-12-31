import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { lsblkReport, partition, spare } from "../fixtures/node-disk-inventory.ts";

let assets;
test.beforeAll(async () => {
  const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const entry = fileURLToPath(new URL("../fixtures/select-node-disks.tsx", import.meta.url));
  const browser = await build({
    entryPoints: [entry], bundle: true, jsx: "automatic", write: false,
    outdir: "a80", define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = new Map(browser.outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
  assets.set("", `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>Nodes</title>
    ${styles.join("")}<link rel="stylesheet" href="/a80-fixture/select-node-disks.css">
    <script defer src="/a80-fixture/select-node-disks.js"></script></head><body><div id="fixture"></div></body></html>`);
});

async function mount(page, query = "", respond = () => true) {
  const actions = [];
  const requests = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.exposeFunction("recordA80", async event => {
    actions.push(event);
    return respond(event);
  });
  await page.route("**/api/**", route => {
    requests.push(route.request().method());
    return route.abort();
  });
  await page.route("**/a80-fixture/**", route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({
      contentType: name.endsWith(".js") ? "application/javascript" : name.endsWith(".css") ? "text/css" : "text/html",
      body: assets.get(name),
    });
  });
  await page.goto(`/a80-fixture/${query}`);
  expect(errors).toEqual([]);
  await expect(entry(page)).toBeVisible();
  return { actions, requests };
}

const entry = page => page.getByRole("button", { name: "Add node", exact: true });
const drawer = page => page.getByRole("dialog");
const nameField = page => drawer(page).getByRole("textbox", { name: "Name", exact: true });
const generate = page => drawer(page).getByRole("button", { name: "Generate join command" });

async function capture(page, testInfo, name) {
  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const path = env.A80_SCREENSHOTS ? join(env.A80_SCREENSHOTS, name + ".png") : testInfo.outputPath(name + ".png");
  await page.screenshot({ path, animations: "disabled" });
}

test("A80 opens from Nodes, defaults to discovery and exits or reloads without generating", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const { actions, requests } = await mount(page);
  await entry(page).press("Enter");
  await expect(nameField(page)).toBeFocused();
  await expect(nameField(page)).toHaveValue("boreas");
  const addDisk = drawer(page).getByRole("button", { name: "Add disk or partition" });
  const disclosure = drawer(page).getByRole("button", { name: "Import device inventory for automation" });
  await expect(drawer(page).getByRole("heading", { name: "Detect on the new node" })).toBeVisible();
  await expect(disclosure).toHaveAttribute("aria-expanded", "false");
  await expect(drawer(page).getByRole("checkbox")).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(addDisk).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(disclosure).toBeFocused();

  expect(await drawer(page).boundingBox()).toEqual({ x: 924, y: 48, width: 520, height: 856 });
  const [field, add, footer] = await Promise.all([nameField(page).boundingBox(), addDisk.boundingBox(), generate(page).boundingBox()]);
  expect(field.x).toBe(949);
  expect(add.x + add.width).toBe(field.x + field.width);
  expect(footer.x + footer.width).toBe(field.x + field.width);
  expect(footer.y).toBeGreaterThan(840);
  await capture(page, testInfo, "A80-light");

  const background = () => drawer(page).evaluate(element => globalThis.getComputedStyle(element).backgroundColor);
  const light = await background();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(background).not.toBe(light);
  await capture(page, testInfo, "A80-dark");
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await drawer(page).boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 640 });
  await expect(generate(page)).toBeInViewport();
  await expect(disclosure).toBeInViewport();
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(320);
  await capture(page, testInfo, "A80-320-dark");

  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toBeFocused();
  await page.getByRole("textbox", { name: "Filter nodes" }).fill("ced");
  await entry(page).click();
  await drawer(page).getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("textbox", { name: "Filter nodes" })).toHaveValue("ced");
  await entry(page).click();
  await page.reload();
  await expect(entry(page)).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);
  expect(actions).toEqual([]);
  expect(requests).toEqual([]);

  await entry(page).click();
  await generate(page).click();
  await expect(drawer(page).getByRole("heading", { name: "Join command ready" })).toBeFocused();
  expect(actions).toEqual([{ action: "generate", draft: { node_name: "boreas" } }]);
  expect(requests).toEqual([]);
});

test("A80 imports a report for automation and keeps the owner draft through validation and rejection", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  const importing = Promise.withResolvers();
  const generating = Promise.withResolvers();
  const { actions, requests } = await mount(page, "", event => {
    if (event.action === "import") return event.report === lsblkReport ? importing.promise : false;
    if (event.action === "generate") return generating.promise;
    return true;
  });
  await entry(page).click();
  await nameField(page).fill("Invalid name");
  await expect(generate(page)).toBeDisabled();
  await generate(page).press("Enter");
  expect(actions).toEqual([]);
  await nameField(page).fill("raven-71");
  await nameField(page).press("Enter");
  expect(actions).toEqual([]);

  const add = drawer(page).getByRole("button", { name: "Add disk or partition" });
  const report = drawer(page).getByRole("textbox", { name: "Paste JSON output" });
  const load = drawer(page).getByRole("button", { name: "Load inventory" });
  await add.click();
  await expect(report).toBeFocused();
  await expect(drawer(page).getByText(/lsblk --json --bytes --output/)).toBeVisible();
  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("DOM.enable");
  await devtools.send("CSS.enable");
  const { root } = await devtools.send("DOM.getDocument");
  const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".node-disk-import code" });
  const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.filter(font => font.glyphCount)).toEqual([
    expect.objectContaining({ familyName: "IBM Plex Mono", isCustomFont: true }),
  ]);
  await devtools.detach();
  await page.setViewportSize({ width: 320, height: 640 });
  const commandBox = await drawer(page).locator(".node-disk-import pre").boundingBox();
  expect(commandBox.x + commandBox.width).toBeLessThanOrEqual(320);
  await expect(generate(page)).toBeInViewport();
  await page.setViewportSize({ width: 1444, height: 904 });
  await expect(load).toBeDisabled();
  await report.fill("invalid report");
  await load.click();
  await expect(report).toBeFocused();
  await expect(report).toHaveValue("invalid report");
  await expect(report).toHaveAccessibleDescription("Paste the JSON output from the new node.");
  await report.fill(lsblkReport);
  await load.click();
  await expect(drawer(page).getByRole("button", { name: "Loading inventory…" })).toHaveAttribute("aria-busy", "true");
  await expect(generate(page)).toBeDisabled();
  await expect(report).not.toBeEditable();
  await expect(add).toBeDisabled();
  importing.resolve(true);
  await expect(load).toBeEnabled();

  await add.click();
  await expect(drawer(page).getByRole("heading", { name: "Choose disks and partitions" })).toBeFocused();
  await expect(drawer(page).getByRole("checkbox", { name: /Iron Peak · 512 GiB · Whole disk/ })).toBeDisabled();
  await expect(drawer(page).getByRole("checkbox", { name: /Iron Peak · 1 GiB · Partition 1.*Mounted/ })).toBeDisabled();
  const part = drawer(page).getByRole("checkbox", { name: /Iron Peak · 400 GiB · Partition 3/ });
  const disk = drawer(page).getByRole("checkbox", { name: /Mesa · 256 GiB · Whole disk/ });
  await expect(part).not.toBeChecked();
  await page.keyboard.press("Tab");
  await expect(part).toBeFocused();
  await page.keyboard.press("Space");
  await disk.check();
  await capture(page, testInfo, "A80-automation");
  await drawer(page).getByRole("button", { name: "Done (2 selected)" }).click();
  await expect(add).toBeFocused();
  await expect(drawer(page).getByRole("heading", { name: "Selected devices" })).toBeVisible();

  await add.click();
  await generate(page).press("Enter");
  await expect(drawer(page).getByRole("button", { name: "Generating…" })).toHaveAttribute("aria-busy", "true");
  await expect(part).toBeDisabled();
  await expect(disk).toBeDisabled();
  await expect(nameField(page)).not.toBeEditable();
  await expect(drawer(page).getByRole("button", { name: "Cancel" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toBeVisible();
  const generatingButton = drawer(page).getByRole("button", { name: "Generating…" });
  await generatingButton.press("Enter");
  generating.resolve(false);
  await expect(nameField(page)).toBeFocused();
  await expect(nameField(page)).toHaveValue("raven-71");
  await expect(nameField(page)).toHaveAccessibleDescription("This node name is already in use.");
  await expect(part).toBeChecked();
  await expect(disk).toBeChecked();
  await expect(drawer(page).getByText("Request ID req-a80.")).toBeVisible();
  await expect(generate(page)).toBeDisabled();
  expect(actions).toEqual([
    { action: "import", report: "invalid report" },
    { action: "import", report: lsblkReport },
    { action: "select", path: partition, checked: true },
    { action: "select", path: spare, checked: true },
    { action: "generate", draft: { node_name: "raven-71", disk_device: partition, additional_disk_devices: [spare] } },
  ]);
  expect(requests).toEqual([]);
});

test("A80 follows alternate data and action availability", async ({ page }) => {
  const { actions, requests } = await mount(page, "?read-only");
  await entry(page).click();
  await expect(nameField(page)).toHaveValue("aspen-42");
  await expect(nameField(page)).not.toBeEditable();
  await expect(drawer(page).getByText("Cobalt Archive · 768 GiB · Whole disk")).toBeVisible();
  await expect(drawer(page).getByText("/dev/sdz")).toBeVisible();
  await expect(drawer(page).getByRole("button", { name: /Add disk|Import device inventory/ })).toHaveCount(0);
  await expect(generate(page)).toBeDisabled();
  await drawer(page).getByRole("button", { name: "Cancel" }).click();
  await expect(entry(page)).toBeFocused();
  expect(actions).toEqual([]);
  expect(requests).toEqual([]);
});
