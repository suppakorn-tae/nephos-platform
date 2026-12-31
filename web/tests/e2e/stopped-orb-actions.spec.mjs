// Exercises C51 from the stopped row's ellipsis in the populated Orbs frame.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const ref = name => ({ id: name, name });
const rows = [
  ["dev-1", "running", "Ubuntu 24.04", "n1.medium", 2, 4, "forge-1", "12-02", 21, 121],
  ["train-3", "running", "Ubuntu 24.04", "n1.large", 4, 8, "forge-1", "11-28", 30, 130],
  ["db-1", "unknown", "Debian 13", "n1.large", 4, 8, "forge-2", "11-20", 12],
  ["web-1", "running", "Rocky Linux 10", "n1.small", 1, 1, "hestia", "11-18", 13, 113],
  ["scratch-2", "stopped", "Alpine 3.22", "n1.small", 1, 1, "hestia", "11-14", 40],
  ["ci-runner", "failed", "Ubuntu 24.04", null, 6, 12, "forge-1", "11-10"],
].map(([name, state, image, size, cpu, ram, node, date, privateIp, publicIp]) => ({
  id: name, name, state, image: ref(image), size: size ? ref(size) : null, millivcpu: cpu * 1000,
  ram_mib: ram * 1024, home_node: ref(node), created_at: `2026-${date}T12:00:00Z`,
  interface: privateIp ? {
    private_ip: `10.0.1.${privateIp}`, public_ip: publicIp ? { address: `10.10.40.${publicIp}` } : null,
  } : null,
}));
const stopped = rows[4];
const commands = [
  ["Move to node", "moveOrb"],
  ["Take snapshot", "takeOrbSnapshot"],
  ["Delete Orb", "deleteOrb"],
];
const reference = {
  projectName: "ml", member: true,
  request: { project: "project-ml", page_size: 25 },
  page: { items: rows, total_size: rows.length },
  nodes: ["forge-1", "forge-2", "hestia"].map(ref),
  allowedByOrb: {
    "dev-1": ["console", "stopOrb", "restartOrb"], "train-3": ["console", "stopOrb", "restartOrb"],
    "db-1": ["details"], "web-1": ["console", "stopOrb", "restartOrb"],
    "scratch-2": ["startOrb"], "ci-runner": ["details"],
  },
  stoppedActionsByOrb: { [stopped.id]: commands.map(([, operation]) => operation) },
};

const path = "/test-c51/";
const fixture = "orbs-populated";
let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL(`../fixtures/${fixture}.tsx`, import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c51-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  await page.route(`**${path}`, route => route.fulfill({ contentType: "text/html", body: `
    <!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>C51 Stopped Orb actions</title>
    ${styles}<link rel="stylesheet" href="${path}${fixture}.css">
    <div id="fixture"></div><script>globalThis.c1Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
    <script src="${path}${fixture}.js"></script>` }));
  await page.route(`**${path}${fixture}.*`, route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.goto(path);
  await enterOrbs(page);
  return requests;
}

async function enterOrbs(page) {
  const entry = page.viewportSize().width < 768
    ? page.getByRole("button", { name: "Open Orbs" })
    : page.getByRole("link", { name: "Orbs", exact: true });
  await entry.press("Enter");
}

const intents = page => page.evaluate(() => globalThis.c1Intents.filter(([kind]) => kind.startsWith("stopped-")));

for (const [name, width, colorScheme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320", 320, "light"]]) {
  test(`C51 opens and exits the ${name} row menu`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    const row = page.getByRole("row").filter({ hasText: stopped.name });
    const trigger = row.getByRole("button", { name: `Actions for ${stopped.name}` });
    const menu = page.getByRole("menu", { name: `Actions for ${stopped.name}` });
    const items = menu.getByRole("menuitem");
    const narrow = width === 320;
    await expect(row.getByText("Stopped", { exact: true })).toBeVisible();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(menu).toHaveCount(0);
    expect(await intents(page)).toEqual([]);

    await trigger.scrollIntoViewIfNeeded();
    const anchor = await trigger.boundingBox();
    await trigger.press("ArrowDown");
    await expect(items).toHaveText([...(narrow ? ["Start"] : []), ...commands.map(([label]) => label)]);
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(items.nth(1)).toBeFocused();
    await expect(items.last()).toHaveCSS("color", colorScheme === "dark" ? "rgb(242, 139, 130)" : "rgb(201, 48, 44)");
    await expect(menu).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");

    await page.evaluate(() => globalThis.document.fonts.ready);
    const box = await menu.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(12);
    expect(box.x + box.width).toBeLessThanOrEqual(width - 12);
    expect(Math.abs(box.x + box.width - (anchor.x + anchor.width))).toBeLessThan(9);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    if (narrow) {
      expect(anchor.height).toBeGreaterThanOrEqual(44);
      for (const item of await items.all()) expect((await item.boundingBox()).height).toBeGreaterThanOrEqual(44);
    } else {
      expect(box.width).toBeCloseTo(220, 0);
      expect(Math.abs(box.height - 118)).toBeLessThanOrEqual(10);
      expect(Math.abs(box.y - anchor.y - anchor.height - 4)).toBeLessThanOrEqual(1);
    }
    if (name === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [
        [".stopped-orb-action", "Inter Variable"],
        [".orbs-column-privateIp code", "IBM Plex Mono"],
      ]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toContain(family);
      }
      await session.detach();
    }

    const capture = `U27-C51-${name}.png`;
    await page.screenshot({ path: process.env.C51_SCREENSHOTS
      ? join(process.env.C51_SCREENSHOTS, capture) : testInfo.outputPath(capture) });
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();
    const target = { project: reference.request.project, orb: stopped.id };
    expect(await intents(page)).toEqual([
      ["stopped-menu", { open: true, ...target }],
      ["stopped-menu", { open: false, ...target }],
    ]);
    await page.reload();
    await enterOrbs(page);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(menu).toHaveCount(0);
    expect(await intents(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C51 hands each command to the owner with the current Orb and project IDs", async ({ page }) => {
  const requests = await mount(page, reference);
  const trigger = page.getByRole("button", { name: `Actions for ${stopped.name}` });
  for (const [label] of commands) {
    await trigger.click();
    await page.getByRole("menuitem", { name: label }).click();
    await expect(trigger).toBeFocused();
  }
  expect((await intents(page)).filter(([kind]) => kind === "stopped-action")).toEqual(commands.map(([, operation]) =>
    ["stopped-action", { operation, project: reference.request.project, orb: stopped.id }]));
  expect(requests).toEqual([]);
});

test("C51 keeps the menu within the viewport at the intervening layout breakpoints", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mount(page, reference);
  for (const width of [390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    const trigger = page.getByRole("button", { name: `Actions for ${stopped.name}` });
    await trigger.press("ArrowDown");
    const menu = page.getByRole("menu", { name: `Actions for ${stopped.name}` });
    await expect(menu.getByRole("menuitem", { name: "Move to node" })).toBeVisible();
    const box = await menu.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(12);
    expect(box.x + box.width).toBeLessThanOrEqual(width - 12);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  }
});

test("C51 uses changed permissions and renders commands only on confirmed stopped rows", async ({ page }) => {
  const archive = { ...stopped, id: "orb-recovery", name: "cold-archive", home_node: ref("atlas") };
  const denied = { ...archive, id: "orb-denied", name: "denied-archive" };
  const running = { ...archive, id: "orb-running", name: "active-worker", state: "running" };
  const project = "project-recovery";
  const requests = await mount(page, {
    projectName: "Recovery", member: true, request: { project },
    page: { items: [archive, denied, running], total_size: 3 },
    nodes: [archive.home_node],
    allowedByOrb: { [denied.id]: ["takeOrbSnapshot"] },
    stoppedActionsByOrb: { [archive.id]: ["detachDevice"], [denied.id]: [], [running.id]: ["deleteOrb"] },
  });
  await expect(page.getByRole("row").filter({ hasText: archive.name })).toContainText("atlas");
  await expect(page.getByRole("button", { name: `Actions for ${denied.name}` })).toHaveCount(0);
  await expect(page.getByRole("button", { name: `Actions for ${running.name}` })).toHaveCount(0);
  const trigger = page.getByRole("button", { name: `Actions for ${archive.name}` });
  await trigger.press("ArrowDown");
  const items = page.getByRole("menuitem");
  await expect(items).toHaveText(["Detach device"]);
  await expect(items.first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(trigger).toBeFocused();
  expect((await intents(page)).at(-1)).toEqual(["stopped-action", { operation: "detachDevice", project, orb: archive.id }]);
  expect(requests).toEqual([]);
});
