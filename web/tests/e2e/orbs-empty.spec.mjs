// Exercises the T8 transition in the exported shell and captures its layout.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const reference = {
  request: { project: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", page_size: 6 },
  projectName: "scratch",
  canCreate: true,
  response: { items: [], total_size: 0, next_page_token: null },
};
const viewer = {
  ...reference,
  request: { project: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", page_size: 12, order_by: "name" },
  projectName: "Research recovery",
  canCreate: false,
};

let styles;
let scripts;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orbs-empty.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-t8-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  scripts = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data, phone) {
  const requests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  await page.route("**/test-orbs-empty/", route => route.fulfill({ contentType: "text/html", body: `
    <!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>T8 Empty · first Orb</title>
    ${styles}<link rel="stylesheet" href="/test-orbs-empty/orbs-empty.css">
    <div id="fixture"></div><script>globalThis.t8Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
    <script src="/test-orbs-empty/orbs-empty.js"></script>` }));
  await page.route("**/test-orbs-empty/orbs-empty.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: scripts[file] });
  });
  await page.goto("/test-orbs-empty/");
  const entry = phone ? page.getByRole("button", { name: "Open Orbs" }) : page.getByRole("link", { name: "Orbs", exact: true });
  await entry.press("Enter");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Orbs" })).toBeFocused();
  await expect(main.getByRole("status")).toHaveText("Loading Orbs…");
  await page.evaluate(() => globalThis.t8ResolveList());
  await expect(main.getByRole("heading", { name: "Orbs" })).toBeFocused();
  await expect(main.getByRole("status")).toHaveText("An Orb is a virtual machine. Pick an image and a size to create one.");
  return { entry, main, requests };
}

const actions = page => page.evaluate(() => globalThis.t8Actions);

for (const [name, width, colorScheme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320", 320, "light"]]) {
  test(`T8 ${name} shows the first action and returns focus to the Orbs entry`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { entry, main, requests } = await mount(page, reference, width === 320);
    const panel = main.getByRole("region", { name: "Orb results" });
    const guide = panel.getByRole("button", { name: "Read the guide" });
    const create = panel.getByRole("button", { name: "Create Orb" });
    const back = main.getByRole("button", { name: reference.projectName });
    await expect(main.getByText("Virtual machines in this project. Each Orb runs on one node.")).toBeVisible();
    await expect(panel.getByText(`No Orbs in ${reference.projectName} yet`)).toBeVisible();
    await expect(guide).toBeVisible();
    await expect(main.getByRole("button", { name: "Create Orb" })).toHaveCount(1);
    await expect(create).toBeEnabled();
    await expect(create).toHaveAttribute("data-variant", "primary");
    await expect(main.getByRole("searchbox")).toHaveCount(0);
    await expect(main.getByRole("table")).toHaveCount(0);
    await expect(panel).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await actions(page)).toEqual([["listOrbs", reference.request]]);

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
    const guideBox = await guide.boundingBox();
    const createBox = await create.boundingBox();
    if (width === 1440) {
      expect(frame.x).toBeCloseTo(80, 0);
      expect(Math.abs(frame.y - 153)).toBeLessThanOrEqual(8);
      expect(Math.abs(frame.height - 520)).toBeLessThanOrEqual(8);
      expect(guideBox.y).toBeCloseTo(createBox.y, 0);
      const actionCenter = (guideBox.x + createBox.x + createBox.width) / 2;
      expect(Math.abs(actionCenter - (frame.x + frame.width / 2))).toBeLessThanOrEqual(1);
    } else {
      expect(guideBox.height).toBeGreaterThanOrEqual(44);
      expect(createBox.height).toBeGreaterThanOrEqual(44);
      expect(createBox.y).toBeGreaterThan(guideBox.y + guideBox.height);
    }
    const capture = `U11-T8-${name}.png`;
    await page.screenshot({ path: process.env.T8_SCREENSHOTS
      ? join(process.env.T8_SCREENSHOTS, capture) : testInfo.outputPath(capture) });

    await page.keyboard.press("Tab");
    await expect(guide).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(create).toBeFocused();
    await page.keyboard.press("Enter");
    await back.press("Enter");
    await expect(entry).toBeFocused();
    expect(await actions(page)).toEqual([
      ["listOrbs", reference.request], ["guide", reference.request.project],
      ["open-create", reference.request.project], ["project", reference.request.project],
    ]);
    await entry.press("Enter");
    await expect(main.getByRole("status")).toHaveText("Loading Orbs…");
    await page.evaluate(() => globalThis.t8ResolveList());
    await expect(guide).toBeVisible();
    await page.reload();
    await expect(entry).toBeVisible();
    expect(await actions(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("T8 uses the selected project and withholds creation for a viewer", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { entry, main, requests } = await mount(page, viewer, false);
  await expect(main.getByText(`No Orbs in ${viewer.projectName} yet`)).toBeVisible();
  await expect(main.getByText("No Orbs in scratch yet")).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Create Orb" })).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(main.getByRole("button", { name: "Read the guide" })).toBeFocused();
  await page.keyboard.press("Enter");
  await main.getByRole("button", { name: viewer.projectName }).press("Enter");
  await expect(entry).toBeFocused();
  expect(await actions(page)).toEqual([
    ["listOrbs", viewer.request], ["guide", viewer.request.project], ["project", viewer.request.project],
  ]);
  expect(requests).toEqual([]);
});
