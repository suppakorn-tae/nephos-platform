// Verifies C2 through the Orb row controls with synthetic data and permissions.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const rows = [
  ["dev-1", "running", "Ubuntu 24.04", "n1.medium", 2000, 4096, "21", "forge-1", "12-02"],
  ["train-3", "running", "Ubuntu 24.04", "n1.large", 4000, 8192, "30", "forge-1", "11-28"],
  ["db-1", "unknown", "Debian 13", "n1.large", 4000, 8192, "12", "forge-2", "11-20"],
  ["web-1", "running", "Rocky Linux 10", "n1.small", 1000, 1024, "13", "hestia", "11-18"],
  ["scratch-2", "stopped", "Alpine 3.22", "n1.small", 1000, 1024, "40", "hestia", "11-14"],
  ["ci-runner", "failed", "Ubuntu 24.04", "custom", 6000, 12288, null, "forge-1", "11-10"],
].map(([name, state, image, size, millivcpu, ram_mib, ip, node, date], index) => ({
  id: `orb-${index}`, name, state, image: { id: image, name: image }, size: { id: size, name: size },
  millivcpu, ram_mib, home_node: { id: node, name: node }, created_at: `2026-${date}T10:00:00Z`,
  interface: ip && {
    private_ip: `10.0.1.${ip}`, public_ip: state === "running" ? { address: `10.10.40.1${ip}` } : null,
  },
}));
const reference = {
  project: "project-ml",
  projectName: "ml",
  page: { items: rows, total_size: rows.length },
  allowedByOrb: {
    "orb-0": ["stopOrb", "restartOrb", "takeOrbSnapshot"],
    "orb-4": ["startOrb"],
  },
};
const archive = {
  ...rows[4], id: "orb-backup", name: "archive", state: "stopped", home_node: { id: "node-north", name: "north" },
};
const other = {
  project: "project-recovery", projectName: "Recovery", page: { items: [archive], total_size: 1 },
};

let styles;
let scripts;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orb-row-menu.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c2-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  scripts = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const writes = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      writes.push([request.method(), request.url()]);
    }
  });
  await page.route("**/test-orb-row-menu/", route => route.fulfill({ contentType: "text/html", body: `
    <!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>C2 Orb row menu</title>
    ${styles}<link rel="stylesheet" href="/test-orb-row-menu/orb-row-menu.css">
    <div id="fixture"></div><script>globalThis.orbRowMenuData = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
    <script src="/test-orb-row-menu/orb-row-menu.js"></script>` }));
  await page.route("**/test-orb-row-menu/orb-row-menu.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: scripts[file] });
  });
  await page.goto("/test-orb-row-menu/");
  return writes;
}

const actions = page => page.evaluate(() => globalThis.orbRowMenuActions);
const action = (operation, project = reference.project, orb = rows[0].id) => ({ operation, project, orb });

async function renderedFonts(page, selectors) {
  const session = await page.context().newCDPSession(page);
  await session.send("DOM.enable");
  await session.send("CSS.enable");
  const { root } = await session.send("DOM.getDocument");
  const fontsFor = [];
  for (const selector of selectors) {
    const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
    fontsFor.push(fonts.map(font => font.familyName));
  }
  await session.detach();
  return fontsFor;
}

for (const [mode, width, theme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320", 320, "light"]]) {
  test(`C2 ${mode} opens from the Orb row, restores focus and emits the snapshot intent`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const writes = await mount(page, reference);
    const desktop = width === 1440;
    const label = "Actions for dev-1";
    const trigger = page.getByRole("button", { name: label });
    const menu = page.getByRole("menu", { name: label });
    const snapshot = menu.getByRole("menuitem", { name: "Take snapshot" });
    const stop = page.getByRole("button", { name: "Stop dev-1" });
    const restart = page.getByRole("button", { name: "Restart dev-1" });
    await expect(trigger).toBeVisible();
    await expect(stop)[desktop ? "toBeVisible" : "toBeHidden"]();
    await expect(restart)[desktop ? "toBeVisible" : "toBeHidden"]();
    await expect(menu).toBeHidden();
    expect(await actions(page)).toEqual([]);
    const triggerBox = await trigger.boundingBox();
    const panel = await page.getByRole("region", { name: "Orb results" }).boundingBox();

    await trigger.click();
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem")).toHaveText(desktop ? ["Take snapshot"] : ["Stop", "Restart", "Take snapshot"]);
    await expect(menu).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await page.evaluate(() => globalThis.document.fonts.ready);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    const menuBox = await menu.boundingBox();
    expect(menuBox.x).toBeGreaterThanOrEqual(12);
    expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(width - 12);
    expect(menuBox.y).toBeGreaterThanOrEqual(triggerBox.y + triggerBox.height);
    expect(menuBox.x + menuBox.width).toBeCloseTo(triggerBox.x + triggerBox.width, 0);
    expect(menuBox.width).toBeCloseTo(220, 0);
    if (desktop) {
      expect(panel.x).toBeCloseTo(80, 0);
      expect(triggerBox.x).toBeGreaterThan(1360);
    } else {
      expect(triggerBox.height).toBeGreaterThanOrEqual(44);
      expect((await snapshot.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    if (mode === "light") {
      const [menuFonts, addressFonts] = await renderedFonts(page, [".orbs-row-menu [role=menuitem]:last-child", ".orbs-list tbody code"]);
      expect(menuFonts).toContain("Inter Variable");
      expect(addressFonts).toContain("IBM Plex Mono");
    }
    const capture = `U26-C2-${mode}.png`;
    await page.screenshot({ path: process.env.C2_SCREENSHOTS ? join(process.env.C2_SCREENSHOTS, capture) : testInfo.outputPath(capture) });

    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(await actions(page)).toEqual([]);

    await page.keyboard.press("ArrowDown");
    await expect(desktop ? snapshot : menu.getByRole("menuitem", { name: "Stop" })).toBeFocused();
    if (!desktop) {
      await page.keyboard.press("ArrowDown");
      await expect(menu.getByRole("menuitem", { name: "Restart" })).toBeFocused();
      await page.keyboard.press("ArrowDown");
    }
    await expect(snapshot).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(await actions(page)).toEqual([action("takeOrbSnapshot")]);

    await page.reload();
    await expect(trigger).toBeVisible();
    await expect(menu).toBeHidden();
    expect(await actions(page)).toEqual([]);
    expect(writes).toEqual([]);
  });
}

test("C2 delegates the permitted power intents for their own row and project", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const writes = await mount(page, reference);
  for (const [label, intent] of [
    ["Stop dev-1", action("stopOrb")],
    ["Restart dev-1", action("restartOrb")],
    ["Start scratch-2", action("startOrb", reference.project, rows[4].id)],
  ]) {
    const control = page.getByRole("button", { name: label });
    await control.press("Enter");
    expect((await actions(page)).at(-1)).toEqual(intent);
  }
  await expect(page.getByRole("button", { name: "Actions for scratch-2" })).toBeHidden();
  for (const name of ["train-3", "db-1", "ci-runner"]) {
    const row = page.getByRole("row").filter({ has: page.getByRole("cell", { name, exact: true }) });
    await expect(row.getByRole("button")).toHaveCount(0);
  }
  expect(await actions(page)).toHaveLength(3);
  expect(writes).toEqual([]);
});

test("C2 follows changed resource data and permissions", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const writes = await mount(page, {
    ...other, allowedByOrb: { [archive.id]: ["startOrb"] },
  });
  const trigger = page.getByRole("button", { name: "Actions for archive" });
  await expect(page.getByRole("cell", { name: "north" })).toBeVisible();
  await trigger.press("Enter");
  const menu = page.getByRole("menu", { name: "Actions for archive" });
  const start = menu.getByRole("menuitem", { name: "Start" });
  await expect(menu.getByRole("menuitem")).toHaveText(["Start"]);
  await expect(start).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await actions(page)).toEqual([action("startOrb", other.project, archive.id)]);
  expect(writes).toEqual([]);
});

test("C2 keeps the menu inside the viewport across layout breakpoints", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const writes = await mount(page, reference);
  const trigger = page.getByRole("button", { name: "Actions for dev-1" });
  const menu = page.getByRole("menu", { name: "Actions for dev-1" });
  for (const width of [390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await trigger.press("Enter");
    await expect(menu).toBeVisible();
    const box = await menu.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(12);
    expect(box.x + box.width).toBeLessThanOrEqual(width - 12);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  }
  expect(await actions(page)).toEqual([]);
  expect(writes).toEqual([]);
});

test("C2 adds no action DOM for a viewer or an existing caller without row actions", async ({ page }) => {
  for (const data of [{ ...other, allowedByOrb: {} }, other]) {
    const writes = await mount(page, data);
    const table = page.getByRole("table", { name: "Orbs" });
    await expect(table.getByRole("cell", { name: "archive", exact: true })).toBeVisible();
    await expect(table.getByRole("columnheader")).toHaveCount(8);
    await expect(table.getByRole("cell")).toHaveCount(8);
    await expect(table.getByRole("button", { includeHidden: true })).toHaveCount(0);
    expect(await actions(page)).toEqual([]);
    expect(writes).toEqual([]);
    await page.unrouteAll();
  }
});
