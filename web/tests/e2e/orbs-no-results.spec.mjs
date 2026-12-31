import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const miss = { items: [], total_size: 0, next_page_token: null };
const orb = {
  id: "orb-1", name: "worker", state: "failed", millivcpu: 1000, ram_mib: 2048,
  home_node: { id: "node-1", name: "worker-node" }, created_at: "2026-12-01T10:00:00Z",
};
const reference = {
  projectName: "ml", canCreate: true,
  request: { project: "project-ml", state: ["failed"], page_size: 6, order_by: "created_at desc" },
  ready: { ...miss, items: [orb], total_size: 1 }, miss,
};
const viewer = {
  projectName: "Research recovery", canCreate: false,
  request: { project: "project-research", state: ["stopped"], page_size: 12, order_by: "name" },
  ready: { ...miss, items: [{ ...orb, id: "orb-2", name: "archive", state: "stopped" }], total_size: 1 },
  miss,
};

let styles;
let scripts;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orbs-no-results.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-t9-fixture",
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
  await page.route("**/test-orbs-no-results/", route => route.fulfill({ contentType: "text/html", body: `
    <!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>T9 No results</title>
    ${styles}<link rel="stylesheet" href="/test-orbs-no-results/orbs-no-results.css">
    <div id="fixture"></div><script>globalThis.t9Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
    <script src="/test-orbs-no-results/orbs-no-results.js"></script>` }));
  await page.route("**/test-orbs-no-results/orbs-no-results.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: scripts[file] });
  });
  await page.goto("/test-orbs-no-results/");
  return requests;
}

const actions = page => page.evaluate(() => globalThis.t9Actions);

for (const [name, width, colorScheme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320", 320, "light"]]) {
  test(`T9 ${name} enters from a filter and clears it with the keyboard`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    const main = page.getByRole("main");
    const panel = main.getByRole("region", { name: "Orb results" });
    const search = panel.getByRole("searchbox", { name: "Filter by name, IP or label" });
    const chip = panel.getByRole("button", { name: "Remove filter: Status: Failed" });
    const refresh = panel.getByRole("button", { name: "Refresh Orbs" });
    const create = panel.getByRole("button", { name: "Create Orb" });
    const clear = panel.getByRole("button", { name: "Clear filters", exact: true });
    const [toolbarClear, inlineClear] = [clear.first(), clear.last()];
    const result = panel.getByRole("status");

    await expect(main.getByRole("cell", { name: orb.name, exact: true })).toBeVisible();
    expect(await actions(page)).toEqual([]);
    await search.fill("gpu");
    await expect(search).toBeFocused();
    await expect(search).toHaveValue("gpu");
    await expect(main.getByRole("heading", { name: "Orbs (0)" })).toBeVisible();
    await expect(panel.getByText("No Orbs match these filters")).toBeVisible();
    await expect(result).toHaveText("Nothing named “gpu” has the status Failed.");
    await expect(panel.getByRole("table", { name: "Orbs" })).toBeAttached();
    await expect(panel.getByRole("columnheader")).toHaveCount(8);
    await expect(panel.getByRole("cell")).toHaveCount(0);
    await expect(refresh).toBeVisible();
    await expect(create).toBeEnabled();
    await expect(clear).toHaveCount(2);
    await expect(main.getByText("Read the guide")).toHaveCount(0);
    await expect(panel).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await actions(page)).toEqual([["listOrbs", { ...reference.request, q: "gpu" }]]);

    await page.evaluate(() => globalThis.document.fonts.ready);
    if (name === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".read-state-title" });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.map(font => font.familyName)).toContain("Inter Variable");
      await session.detach();
    }
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    const frame = await panel.boundingBox();
    const clearBox = await inlineClear.boundingBox();
    expect(Math.abs(frame.x + frame.width / 2 - (clearBox.x + clearBox.width / 2))).toBeLessThan(2);
    if (width === 1440) {
      expect(frame.x).toBeCloseTo(80, 0);
      expect(Math.abs(frame.y - 153)).toBeLessThanOrEqual(8);
      expect(Math.abs(frame.height - 397)).toBeLessThanOrEqual(8);
    } else {
      for (const control of [search, chip, toolbarClear, inlineClear, refresh, create]) {
        expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
    }

    await search.blur();
    const capture = `U11-T9-${name}.png`;
    await page.screenshot({ path: process.env.T9_SCREENSHOTS ? join(process.env.T9_SCREENSHOTS, capture) : testInfo.outputPath(capture) });

    await search.focus();
    for (const control of [chip, toolbarClear, inlineClear]) {
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
    }
    await expect(inlineClear).toHaveCSS("outline-style", "solid");
    await page.keyboard.press("Enter");
    await expect(search).toBeFocused();
    await expect(search).toHaveValue("");
    await expect(main.getByRole("cell", { name: orb.name, exact: true })).toBeVisible();
    await expect(clear).toHaveCount(0);
    await expect(panel.getByText("No Orbs match these filters")).toHaveCount(0);
    const { project, page_size, order_by } = reference.request;
    expect(await actions(page)).toEqual([
      ["listOrbs", { ...reference.request, q: "gpu" }],
      ["listOrbs", { project, page_size, order_by }],
    ]);
    await page.reload();
    await expect(main.getByRole("cell", { name: orb.name, exact: true })).toBeVisible();
    expect(await actions(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("T9 uses a different project, state and permissions and lets a viewer clear filters", async ({ page }) => {
  const requests = await mount(page, viewer);
  const main = page.getByRole("main");
  const panel = main.getByRole("region", { name: "Orb results" });
  const search = panel.getByRole("searchbox");
  await expect(main.getByRole("cell", { name: "archive" })).toBeVisible();
  await search.fill("render-farm");
  await expect(main.getByRole("button", { name: viewer.projectName })).toBeVisible();
  await expect(panel.getByRole("status")).toHaveText("Nothing named “render-farm” has the status Stopped.");
  const create = panel.getByRole("button", { name: "Create Orb" });
  await expect(create).toBeDisabled();
  await create.press("Enter");
  expect(await actions(page)).toEqual([["listOrbs", { ...viewer.request, q: "render-farm" }]]);
  await panel.getByRole("button", { name: "Remove filter: Status: Stopped" }).press("Enter");
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("render-farm");
  await expect(panel.getByRole("button", { name: "Remove filter: Status: Stopped" })).toHaveCount(0);
  await panel.getByRole("button", { name: "Clear filters", exact: true }).first().press("Enter");
  await expect(main.getByRole("cell", { name: "archive" })).toBeVisible();
  const { project, page_size, order_by } = viewer.request;
  expect(await actions(page)).toEqual([
    ["listOrbs", { ...viewer.request, q: "render-farm" }],
    ["listOrbs", { project, page_size, order_by, q: "render-farm" }],
    ["listOrbs", { project, page_size, order_by }],
  ]);
  expect(requests).toEqual([]);
});
