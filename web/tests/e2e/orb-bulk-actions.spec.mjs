// Checks C3 entry, keyboard exit, eligibility, review handoff and layout through the C1 list.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const ref = name => ({ id: name, name });
const nodes = ["forge-1", "forge-2", "hestia"].map(ref);
const row = (name, state, image, size, cpus, ram, node, date, privateIp, publicIp) => ({
  id: `0193e0a4-7c1e-7b2a-9f61-${date.replaceAll("-", "").padStart(12, "0")}`,
  name, state, image: ref(image), size: size && ref(size),
  millivcpu: 1000 * cpus, ram_mib: 1024 * ram, home_node: nodes[node], created_at: `${date}T12:00:00Z`,
  interface: privateIp ? { private_ip: `10.0.1.${privateIp}`, public_ip: publicIp && { address: `10.10.40.${publicIp}` } } : null,
});
const items = [
  row("dev-1", "running", "Ubuntu 24.04", "n1.medium", 2, 4, 0, "2026-12-02", 21, 121),
  row("train-3", "running", "Ubuntu 24.04", "n1.large", 4, 8, 0, "2026-11-28", 30, 130),
  row("db-1", "unknown", "Debian 13", "n1.medium", 2, 4, 1, "2026-11-20", 12),
  row("web-1", "running", "Rocky Linux 10", "n1.small", 1, 2, 2, "2026-11-18", 13, 113),
  row("scratch-2", "stopped", "Alpine 3.22", "n1.small", 1, 2, 2, "2026-11-14", 40),
  row("ci-runner", "failed", "Ubuntu 24.04", null, 6, 12, 0, "2026-11-10"),
];
const project = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const mixed = [items[1], items[4]];
const shared = ["takeOrbSnapshot", "setBackupPolicy", "deleteOrb"];
const reference = {
  request: { project, page_size: 25 },
  projectName: "ml",
  page: { items, total_size: items.length },
  nodes,
  allowedByOrb: {
    [items[0].id]: ["console", "stopOrb", "restartOrb"],
    [items[1].id]: ["console", "stopOrb", "restartOrb"],
    [items[2].id]: ["details"],
    [items[3].id]: ["console", "stopOrb", "restartOrb"],
    [items[4].id]: ["details", "startOrb"],
    [items[5].id]: ["details"],
  },
  permissions: {
    canManage: true,
    targets: {
      [items[1].id]: { state: "running", allowed: ["stopOrb", "restartOrb", ...shared] },
      [items[4].id]: { state: "stopped", allowed: ["startOrb", ...shared] },
    },
  },
};

const path = "/test-orb-bulk-actions/";
let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orb-bulk-actions.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c3-fixture",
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
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>C3 Orb bulk actions</title>
    ${styles}<link rel="stylesheet" href="${path}orb-bulk-actions.css">
    <div id="fixture"></div><script>globalThis.c3Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
    <script src="${path}orb-bulk-actions.js"></script>` }));
  await page.route(`**${path}orb-bulk-actions.*`, route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.goto(path);
  return requests;
}

const intents = page => page.evaluate(() => globalThis.c3Intents);
const select = (page, name) => page.getByRole("checkbox", { name: `Select ${name}`, exact: true }).press("Space");

for (const [mode, width, theme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320", 320, "light"]]) {
  test(`C3 ${mode} opens from Actions and returns keyboard focus`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    const trigger = page.getByRole("button", { name: "Actions", exact: true });
    const toolbar = page.getByRole("region", { name: "Selected Orbs" });
    const menu = page.getByRole("menu", { name: "Actions", exact: true });
    await expect(trigger).toBeDisabled();
    await expect(toolbar).toBeHidden();
    for (const { name } of mixed) await select(page, name);
    await expect(toolbar.getByRole("status")).toHaveText("2 selected");
    await expect(toolbar.getByText("1 running · 1 stopped.", { exact: false })).toBeVisible();
    await expect(toolbar).toHaveCSS("background-color", theme === "dark" ? "rgb(29, 42, 64)" : "rgb(237, 242, 255)");
    for (const name of ["Stop", "Restart", "Take snapshot", "Delete"]) {
      await expect(toolbar.getByRole("button", { name, exact: true })).toBeVisible();
    }
    expect(await intents(page)).toEqual([]);

    await trigger.focus();
    const triggerBox = await trigger.boundingBox();
    await page.keyboard.press("Enter");
    await expect(menu.getByRole("menuitem", { name: "Start (1 eligible)", exact: true })).toBeFocused();
    await expect(menu).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await expect(menu.getByText("2 selected")).toBeVisible();
    await expect(menu.getByRole("menuitem")).toHaveText([
      "Start (1 eligible)", "Stop (1 eligible)", "Restart (1 eligible)", "Take snapshot", "Turn on backups", "Delete",
    ]);
    const menuBox = await menu.boundingBox();
    const barBox = await page.locator(".orb-bulk-toolbar").boundingBox();
    const tableBox = await page.locator(".orbs-populated-table").boundingBox();
    expect(menuBox.x).toBeGreaterThanOrEqual(0);
    expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(width);
    expect(Math.abs(menuBox.y - triggerBox.y - triggerBox.height)).toBeLessThan(5);
    expect(Math.abs(barBox.y + barBox.height - tableBox.y)).toBeLessThan(1);
    if (width === 1440) {
      expect(barBox.x).toBeCloseTo(81, 0);
      expect(Math.abs(barBox.height - 48)).toBeLessThanOrEqual(2);
      expect(menuBox.x).toBeCloseTo(triggerBox.x, 0);
    }
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    await page.evaluate(() => globalThis.document.fonts.ready);
    if (mode === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".orb-bulk-menu-label", "Inter Variable"], [".orbs-populated code", "IBM Plex Mono"]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toContain(family);
      }
      await session.detach();
    }
    const filename = `U26-C3-${mode}.png`;
    await page.screenshot({ path: process.env.C3_SCREENSHOTS
      ? join(process.env.C3_SCREENSHOTS, filename) : testInfo.outputPath(filename) });

    const target = { project, orbIds: mixed.map(({ id }) => id) };
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(toolbar.getByRole("status")).toHaveText("2 selected");
    expect(await intents(page)).toEqual([["open", target]]);

    for (const [name, operation] of [["Start (1 eligible)", "startOrb"], ["Turn on backups", "setBackupPolicy"]]) {
      await trigger.press("Enter");
      await menu.getByRole("menuitem", { name, exact: true }).press("Enter");
      await expect(menu).toBeHidden();
      await expect(trigger).toBeFocused();
      expect((await intents(page)).at(-1)).toEqual(["review", { ...target, operation }]);
    }
    await trigger.press("Enter");
    await expect(menu).toBeVisible();
    await page.reload();
    await expect(trigger).toBeDisabled();
    await expect(menu).toBeHidden();
    await expect(toolbar).toBeHidden();
    expect(await intents(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C3 uses updated project, target states and permissions", async ({ page }) => {
  const scopedProject = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
  const target = row("recovery-7", "unknown", "Example Linux", "custom", 3, 6, 1, "2026-12-03", 90);
  const permissions = { canManage: true, targets: { [target.id]: { state: "unknown", allowed: shared } } };
  const requests = await mount(page, {
    ...reference, request: { project: scopedProject }, projectName: "Recovery",
    page: { items: [target], total_size: 1 }, allowedByOrb: undefined, permissions,
  });
  await select(page, target.name);
  const toolbar = page.getByRole("region", { name: "Selected Orbs" });
  const trigger = page.getByRole("button", { name: "Actions", exact: true });
  const menu = page.getByRole("menu", { name: "Actions", exact: true });
  await expect(toolbar.getByRole("status")).toHaveText("1 selected");
  await expect(toolbar.getByText("1 unknown.", { exact: false })).toBeVisible();
  await trigger.press("Enter");
  await expect(menu.getByText("No selected Orbs qualify.")).toBeVisible();
  for (const item of await menu.getByRole("menuitem").all()) await expect(item).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();

  const readable = { targets: { [target.id]: { state: "stopped", allowed: ["startOrb", "deleteOrb"] } } };
  await page.evaluate(next => globalThis.c3Permissions(next), { ...readable, canManage: false });
  await expect(toolbar.getByText("1 stopped. Requires a project member or owner.")).toBeVisible();
  const remove = toolbar.getByRole("button", { name: "Delete" });
  await expect(remove).toBeDisabled();
  await remove.press("Enter");
  await trigger.press("Enter");
  await expect(menu.getByText("Requires a project member or owner.")).toBeVisible();
  for (const item of await menu.getByRole("menuitem").all()) await expect(item).toBeDisabled();
  expect(await intents(page)).toEqual(Array.from({ length: 2 }, () => ["open", { project: scopedProject, orbIds: [target.id] }]));
  await page.keyboard.press("Escape");

  await page.evaluate(next => globalThis.c3Permissions(next), { ...readable, canManage: true });
  await expect(remove).toBeEnabled();
  await remove.press("Enter");
  expect((await intents(page)).at(-1)).toEqual(["review", {
    project: scopedProject, orbIds: [target.id], operation: "deleteOrb",
  }]);
  await select(page, target.name);
  await expect(toolbar).toBeHidden();
  await expect(trigger).toBeDisabled();
  expect(requests).toEqual([]);
});
