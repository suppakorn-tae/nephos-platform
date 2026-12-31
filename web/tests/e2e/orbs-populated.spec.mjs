// Checks C1 entry, scoped intents and rendered layout against the light and dark boards.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { chooseOption } from "../choose-option.mjs";

const ref = (name, id = name) => ({ id, name });
const forge = ref("forge-1");
const secondary = ref("forge-2");
const hestia = ref("hestia");
const createRow = (name, state, image, size, millivcpu, ram_mib, home_node, date, private_ip, address) => ({
  id: name, name, state, image: ref(image), size: size ? ref(size) : null, millivcpu, ram_mib, home_node,
  created_at: date + "T12:00:00Z",
  interface: private_ip ? { private_ip, public_ip: address ? { address } : null } : null,
});
const items = [
  createRow("dev-1", "running", "Ubuntu 24.04", "n1.medium", 2000, 4096, forge, "2026-12-02", "10.0.1.21", "10.10.40.121"),
  createRow("train-3", "running", "Ubuntu 24.04", "n1.large", 4000, 8192, forge, "2026-11-28", "10.0.1.30", "10.10.40.130"),
  createRow("db-1", "unknown", "Debian 13", "n1.large", 4000, 8192, secondary, "2026-11-20", "10.0.1.12"),
  createRow("web-1", "running", "Rocky Linux 10", "n1.small", 1000, 1024, hestia, "2026-11-18", "10.0.1.13", "10.10.40.113"),
  createRow("scratch-2", "stopped", "Alpine 3.22", "n1.small", 1000, 1024, hestia, "2026-11-14", "10.0.1.40"),
  createRow("ci-runner", "failed", "Ubuntu 24.04", null, 6000, 12288, forge, "2026-11-10"),
];
const reference = {
  projectName: "ml",
  request: { project: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", page_size: 25 },
  page: { items, total_size: items.length },
  nodes: [forge, secondary, hestia],
  member: true,
  allowedByOrb: {
    "dev-1": ["console", "stopOrb", "restartOrb"],
    "train-3": ["console", "stopOrb", "restartOrb"],
    "db-1": ["details"],
    "web-1": ["console", "stopOrb", "restartOrb"],
    "scratch-2": ["details", "startOrb"],
    "ci-runner": ["details"],
  },
};

const path = "/test-orbs-populated/";
let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orbs-populated.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c1-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data, narrow = false) {
  const requests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  await page.route(`**${path}`, route => route.fulfill({ contentType: "text/html", body: `
    <!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>C1 Orbs</title>
    ${styles}<link rel="stylesheet" href="${path}orbs-populated.css">
    <div id="fixture"></div><script>globalThis.c1Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
    <script src="${path}orbs-populated.js"></script>` }));
  await page.route(`**${path}orbs-populated.*`, route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.goto(path);
  const entry = narrow ? page.getByRole("button", { name: "Open Orbs" }) : page.getByRole("link", { name: "Orbs", exact: true });
  await entry.press("Enter");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: `Orbs (${data.page.total_size})` })).toBeFocused();
  return { entry, main, requests };
}

const intents = page => page.evaluate(() => globalThis.c1Intents);

for (const [name, width, colorScheme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320", 320, "light"]]) {
  test(`C1 ${name} mounts from the Orbs entry and returns keyboard focus`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { entry, main, requests } = await mount(page, reference, width === 320);
    const results = main.getByRole("region", { name: "Orb results" });
    const refresh = results.getByRole("button", { name: "Refresh Orbs" });
    const create = results.getByRole("button", { name: "Create Orb" });
    const actions = results.getByRole("button", { name: "Actions", exact: true });
    const search = results.getByRole("searchbox", { name: "Filter by name, IP or label" });
    for (const control of [refresh, create, actions, search, results.getByRole("button", { name: "Filter by status" }),
      results.getByRole("combobox", { name: "Filter by node" }), results.getByRole("button", { name: "Columns" }),
      results.getByRole("button", { name: "Sort by creation date" }), results.getByRole("combobox", { name: "Rows per page" })]) {
      await expect(control).toBeVisible();
    }
    await expect(results.getByText("1–6 of 6")).toBeVisible();
    await expect(results.getByRole("button", { name: "Next page" })).toBeDisabled();
    await expect(results.getByRole("button", { name: "Previous page" })).toBeDisabled();
    await expect(results.getByRole("row")).toHaveCount(7);
    await expect(results.getByText("Unknown", { exact: true })).toBeVisible();
    await expect(results.getByText("Failed", { exact: true })).toBeVisible();
    await expect(results).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    await page.evaluate(() => globalThis.document.fonts.ready);
    const capture = `U25-C1-${name}.png`;
    const heading = main.getByRole("heading", { name: "Orbs (6)" });
    await heading.blur();
    await page.screenshot({ fullPage: true, path: process.env.C1_SCREENSHOTS
      ? join(process.env.C1_SCREENSHOTS, capture) : testInfo.outputPath(capture) });
    await heading.focus();
    const panel = await results.boundingBox();
    const actionBox = await create.boundingBox();
    const searchBox = await search.boundingBox();
    expect(actionBox.y).toBeLessThan(searchBox.y);
    if (width === 1440) {
      expect(panel.x).toBeCloseTo(80, 0);
      expect(Math.abs(panel.y - 151)).toBeLessThanOrEqual(12);
      expect(Math.abs(panel.height - 420)).toBeLessThanOrEqual(24);
      expect(searchBox.width).toBeCloseTo(420, 0);
    } else {
      expect(actionBox.height).toBeGreaterThanOrEqual(44);
      expect(searchBox.x + searchBox.width).toBeLessThanOrEqual(width);
      const firstRow = results.getByRole("row").nth(1);
      const nameCell = await firstRow.getByRole("cell").filter({ hasText: "dev-1" }).boundingBox();
      const createdCell = await firstRow.getByRole("cell").filter({ hasText: "2 Dec 2026" }).boundingBox();
      expect(nameCell.width).toBeGreaterThan(100);
      expect(createdCell.width).toBeCloseTo(nameCell.width, 0);
      expect((await firstRow.boundingBox()).height).toBeLessThan(380);
    }

    if (name === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".orbs-populated h1", "Inter Variable"], [".orbs-populated code", "IBM Plex Mono"]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toContain(family);
      }
      await session.detach();
    }

    await page.keyboard.press("Tab");
    await expect(refresh).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(actions).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(create).toBeFocused();
    await page.keyboard.press("Enter");
    await results.getByRole("button", { name: "dev-1", exact: true }).press("Enter");
    await results.getByRole("checkbox", { name: "Select dev-1" }).press("Space");
    await expect(results.getByRole("checkbox", { name: "Select Orbs on this page" })).toHaveAttribute("aria-checked", "mixed");
    await actions.press("Enter");
    const table = results.getByRole("table", { name: "Orbs" });
    await expect(table.getByRole("columnheader", { name: "Actions", exact: true })).toHaveCount(1);
    const menuTrigger = table.getByRole("button", { name: "Actions for dev-1" });
    await menuTrigger.press("Enter");
    const menu = page.getByRole("menu", { name: "Actions for dev-1" });
    await expect(menu.getByRole("menuitem")).toHaveText(width === 320 ? ["Stop", "Restart", "Console"] : ["Console"]);
    await menu.getByRole("menuitem", { name: "Console" }).press("Enter");
    await expect(menuTrigger).toBeFocused();
    await table.getByRole("button", { name: "Actions for db-1" }).press("Enter");
    await page.getByRole("menuitem", { name: "View details" }).press("Enter");

    const { project } = reference.request;
    expect(await intents(page)).toEqual([
      ["listOrbs", reference.request], ["streamEvents", { project }], ["open-create", project],
      ["open-orb", { project, orbId: "dev-1" }], ["open-actions", { project, orbIds: ["dev-1"] }],
      ["row-action", { project, orb: "dev-1", operation: "console" }],
      ["row-action", { project, orb: "db-1", operation: "details" }],
    ]);
    await main.getByRole("button", { name: reference.projectName }).press("Enter");
    await expect(entry).toBeFocused();
    expect((await intents(page)).at(-1)).toEqual(["back", project]);
    await entry.press("Enter");
    await expect(refresh).toBeVisible();
    await page.reload();
    await expect(entry).toBeVisible();
    expect(await intents(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C1 renders the owner's changed data and permissions and delegates scoped reads", async ({ page }) => {
  const node = ref("Render lab", "node-render");
  const orb = createRow("batch-9", "stopped", "Example Linux", null, 3000, 3584, node, "2025-09-06", "192.0.2.9");
  const project = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
  const request = { project, page_size: 50, q: "batch", order_by: "created_at asc", page_token: "page-two" };
  const { main, requests } = await mount(page, {
    request, page: { items: [orb], total_size: 70, next_page_token: "page-three" }, pageNumber: 2, offset: 50,
    projectName: "Studio", member: false, nodes: [node],
  });
  const table = main.getByRole("table", { name: "Orbs" });
  await expect(table.getByText("Example Linux")).toBeVisible();
  await expect(table.getByText("Custom · 3 vCPU · 3,584 MiB")).toBeVisible();
  await expect(table.getByText("192.0.2.9")).toBeVisible();
  await expect(table.getByText("6 Sept 2025")).toBeVisible();
  await expect(main.getByText("51–51 of 70")).toBeVisible();
  await expect(main.getByRole("button", { name: "Create Orb" })).toBeDisabled();
  await expect(main.getByRole("button", { name: "Actions", exact: true })).toBeDisabled();
  await expect(table.getByRole("checkbox")).toHaveCount(0);
  await expect(table.getByRole("columnheader", { name: "Actions", exact: true })).toHaveCount(0);
  await expect(table.getByRole("button", { name: "Stop batch-9", includeHidden: true })).toHaveCount(0);
  await expect(table.getByRole("button", { name: "Actions for batch-9", includeHidden: true })).toHaveCount(0);
  await expect(table.getByRole("columnheader", { name: "Sort by creation date" })).toHaveAttribute("aria-sort", "ascending");
  await main.getByRole("button", { name: "Create Orb" }).press("Enter");

  const change = { type: "resource.changed", at: "2026-12-03T00:00:00Z", project_id: reference.request.project,
    data: { resource_type: "orb", id: orb.id, change: "updated" } };
  await page.evaluate(event => globalThis.c1SetEvent(event), change);
  await expect(main.getByRole("status")).toHaveCount(0);
  await page.evaluate(event => globalThis.c1SetEvent(event), { ...change, project_id: project });
  await expect(main.getByRole("status")).toHaveText("Refresh Orbs to check for changes.");
  await main.getByRole("button", { name: "Refresh Orbs" }).press("Enter");
  await expect(main.getByRole("status")).toHaveCount(0);
  await main.getByRole("button", { name: "Next page" }).press("Enter");
  await main.getByRole("button", { name: "Previous page" }).press("Enter");
  await main.getByRole("button", { name: "Filter by status" }).press("Enter");
  await page.getByRole("menuitemcheckbox", { name: "Stopped" }).press("Enter");
  await chooseOption(main.getByRole("combobox", { name: "Filter by node" }), node.id);
  await main.getByRole("button", { name: "Columns" }).press("Enter");
  await page.getByRole("menuitemcheckbox", { name: "Image" }).press("Enter");
  await expect(table.getByText("Example Linux")).toHaveCount(0);
  expect(await intents(page)).toEqual([
    ["listOrbs", request], ["streamEvents", { project }], ["listOrbs", request],
    ["listOrbs", { ...request, page_token: "page-three" }],
    ["listOrbs", { project, page_size: 50, q: "batch", order_by: "created_at asc" }],
    ["listOrbs", { project, page_size: 50, q: "batch", order_by: "created_at asc", state: ["stopped"] }],
    ["listOrbs", { project, page_size: 50, q: "batch", order_by: "created_at asc", state: ["stopped"], node: node.id }],
  ]);
  await main.getByRole("searchbox").fill("compute");
  await main.getByRole("button", { name: "Sort by creation date" }).press("Enter");
  await chooseOption(main.getByRole("combobox", { name: "Rows per page" }), 100);
  expect((await intents(page)).at(-1)).toEqual(["listOrbs", {
    project, page_size: 100, q: "compute", order_by: "created_at desc", state: ["stopped"], node: node.id,
  }]);
  expect(requests).toEqual([]);
});
