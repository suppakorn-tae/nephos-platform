// Exercises the C14 entry, focus, placement and command dispatch in the browser.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const actions = [
  ["Resize", "resize"], ["Move to node", "move"], ["Take snapshot", "take-snapshot"],
  ["Turn on backups", "turn-on-backups"], ["Edit labels", "edit-labels"], ["Rename", "rename"],
  ["Copy ID", "copy-id"], ["Delete", "delete"],
];
const reference = {
  project: "ml", orb: { id: "orb-1", name: "dev-1" }, state: "Running",
  allowedActions: actions.map(([, id]) => id), image: "Ubuntu 24.04", node: "forge-1", host: "ubuntu@192.0.2.10",
};
const viewer = {
  project: "Research", orb: { id: "orb-42", name: "archive-worker" }, state: "Stopped",
  allowedActions: ["copy-id"], image: "Debian 13", node: "atlas", host: "admin@198.51.100.23",
};

let styles;
let scripts;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orb-more-menu.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c14-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  scripts = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  await page.route("**/test-c14/", route => route.fulfill({ contentType: "text/html", body: `
    <!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>C14 More menu</title>
    ${styles}<link rel="stylesheet" href="/test-c14/orb-more-menu.css">
    <div id="fixture"></div><script>globalThis.c14Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
    <script src="/test-c14/orb-more-menu.js"></script>` }));
  await page.route("**/test-c14/orb-more-menu.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: scripts[file] });
  });
  await page.goto("/test-c14/");
  return requests;
}

const events = page => page.evaluate(() => globalThis.c14Events);

for (const [name, width, colorScheme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320", 320, "light"]]) {
  test(`C14 opens and dismisses the ${name} menu with focus returned`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    const trigger = page.getByRole("button", { name: "More actions for dev-1" });
    const menu = page.getByRole("menu", { name: "More actions for dev-1" });
    const items = menu.getByRole("menuitem");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(menu).toHaveCount(0);
    expect(await events(page)).toEqual([]);

    const anchor = await trigger.boundingBox();
    await trigger.click();
    await page.mouse.move(0, 0);
    await expect(menu).toBeVisible();
    await expect(items).toHaveText(actions.map(([label]) => label));
    await expect(menu.getByRole("separator")).toBeVisible();
    await expect(items.last()).toHaveCSS("color", colorScheme === "dark" ? "rgb(242, 139, 130)" : "rgb(201, 48, 44)");
    await expect(menu).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await events(page)).toEqual([["open", true]]);

    await page.evaluate(() => globalThis.document.fonts.ready);
    const box = await menu.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(8);
    expect(box.x + box.width).toBeLessThanOrEqual(width - 8);
    expect(Math.abs(box.x + box.width - (anchor.x + anchor.width))).toBeLessThan(2);
    expect(Math.abs(box.y - (anchor.y + anchor.height) - 4)).toBeLessThan(2);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    if (width === 1440) {
      expect(Math.abs(box.width - 220)).toBeLessThan(2);
      expect(Math.abs(box.height - 274)).toBeLessThan(6);
      expect(Math.abs(box.y - 119)).toBeLessThan(6);
    } else {
      expect(anchor.height).toBeGreaterThanOrEqual(44);
      for (const item of await items.all()) {
        expect((await item.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
    }

    if (name === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [
        [".orb-more-menu [role=menuitem]", "Inter Variable"],
        [".c14-panels code", "IBM Plex Mono"],
      ]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toContain(family);
      }
      await session.detach();
    }

    const capture = `U29-C14-${name}.png`;
    await page.screenshot({ path: process.env.C14_SCREENSHOTS ? join(process.env.C14_SCREENSHOTS, capture) : testInfo.outputPath(capture) });

    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await trigger.press("ArrowDown");
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    expect(await events(page)).toEqual([["open", true], ["open", false], ["open", true], ["open", false]]);
    await page.reload();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(menu).toHaveCount(0);
    expect(await events(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C14 reports each permitted action with the selected Orb ID", async ({ page }) => {
  const requests = await mount(page, reference);
  const trigger = page.getByRole("button", { name: "More actions for dev-1" });
  for (const [name, id] of actions) {
    await trigger.click();
    await page.getByRole("menuitem", { name, exact: true }).click();
    await expect(trigger).toBeFocused();
    expect((await events(page)).slice(-3)).toEqual([["open", true], ["action", id, reference.orb.id], ["open", false]]);
  }
  expect(requests).toEqual([]);
});

test("C14 follows viewer permissions and a different Orb selection", async ({ page }) => {
  const requests = await mount(page, viewer);
  await expect(page.getByRole("heading", { name: viewer.orb.name })).toBeVisible();
  await expect(page.getByText(viewer.state, { exact: true })).toBeVisible();
  const trigger = page.getByRole("button", { name: "More actions for archive-worker" });
  await trigger.press("ArrowDown");
  const copy = page.getByRole("menuitem", { name: "Copy ID" });
  await expect(copy).toBeFocused();
  for (const [name, id] of actions) {
    const item = page.getByRole("menuitem", { name, exact: true });
    if (viewer.allowedActions.includes(id)) await expect(item).toBeEnabled();
    else await expect(item).toBeDisabled();
  }
  await page.keyboard.press("Enter");
  await expect(trigger).toBeFocused();
  expect(await events(page)).toEqual([["open", true], ["action", "copy-id", viewer.orb.id], ["open", false]]);
  expect(requests).toEqual([]);
});
