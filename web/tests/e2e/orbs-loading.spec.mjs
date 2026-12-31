import { readFile } from "node:fs/promises";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const project = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const reference = {
  request: { project, page_size: 6 },
  projectName: "ml",
  role: "member",
  rowSlots: 6,
  response: { items: [{
    id: "orb-training", name: "training-worker", state: "running",
    image: { id: "image", name: "Debian" }, size: { id: "size", name: "2 vCPU · 8 GiB" },
    millivcpu: 2000, ram_mib: 8192, home_node: { id: "node", name: "forge-7" },
    interface: { private_ip: "10.20.0.10", public_ip: null }, created_at: "2026-12-04T10:15:00Z",
  }], total_size: 1, next_page_token: null },
};
const alternate = {
  ...reference,
  request: { project: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", page_size: 2, page_token: "cursor", q: "recovery", state: ["failed"] },
  projectName: "Research recovery",
  role: "viewer",
  rowSlots: 2,
  response: { items: [
    { ...reference.response.items[0], id: "orb-rescue", name: "recovery-worker", state: "failed" },
    { ...reference.response.items[0], id: "orb-rescue-2", name: "recovery-worker-2", state: "failed" },
  ], total_size: 4, next_page_token: "next" },
};

let scripts;
let styles;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orbs-loading.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-t7-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  scripts = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data, phone) {
  const requests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || request.url().includes("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  await page.route("**/test-orbs/", route => route.fulfill({ contentType: "text/html", body: `
    <!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>T7 Loading</title>
    ${styles}<link rel="stylesheet" href="/test-orbs/orbs-loading.css">
    <div id="fixture"></div><script>globalThis.t7Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
    <script src="/test-orbs/orbs-loading.js"></script>` }));
  await page.route("**/test-orbs/orbs-loading.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: scripts[file] });
  });
  await page.goto("/test-orbs/");
  const entry = phone ? page.getByRole("button", { name: "Open Orbs" }) : page.getByRole("link", { name: "Orbs", exact: true });
  await entry.press("Enter");
  await expect(page.getByRole("heading", { name: "Orbs" })).toBeFocused();
  return { entry, requests };
}

const actions = page => page.evaluate(() => globalThis.t7Actions);

async function renderedFont(page, selector) {
  const session = await page.context().newCDPSession(page);
  await session.send("DOM.enable");
  await session.send("CSS.enable");
  const { root } = await session.send("DOM.getDocument");
  const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
  const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
  await session.detach();
  return fonts.map(font => font.familyName);
}

for (const [name, width, colorScheme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320", 320, "light"]]) {
  test(`T7 ${name} keeps the controls and panel in place when the read completes`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { entry, requests } = await mount(page, reference, width === 320);
    const main = page.getByRole("main");
    const status = main.getByRole("status");
    const panel = main.getByRole("region", { name: "Orb results" });
    const table = panel.getByRole("table", { name: "Orbs" });
    const filter = panel.getByRole("searchbox", { name: "Filter by name, IP or label" });
    const create = main.getByRole("button", { name: "Create Orb" });
    await expect(create).toBeEnabled();
    await expect(panel).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await expect(status).toHaveCount(1);
    await expect(status).toHaveText("Loading Orbs…");
    await expect(table).toHaveAttribute("aria-busy", "true");
    await expect(table.getByRole("columnheader")).toHaveText([
      "Name", "Status", "Image", "Size", "Private IP", "Pseudo public IP", "Node", "Created",
    ]);
    await expect(table.getByRole("row")).toHaveCount(1);
    await expect(panel.locator(".orbs-list-placeholder")).toHaveCount(48);
    expect(await actions(page)).toEqual([["listOrbs", reference.request]]);

    const boxes = async () => Promise.all([panel.boundingBox(), filter.boundingBox(), table.getByRole("columnheader").first().boundingBox()]);
    await page.evaluate(() => globalThis.document.fonts.ready);
    const [frame] = await boxes();
    if (width === 1440) {
      expect(frame.x).toBeCloseTo(80, 0);
      expect(Math.abs(frame.y - 153)).toBeLessThanOrEqual(8);
      expect(Math.abs(frame.height - 420)).toBeLessThanOrEqual(8);
    }
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    if (width === 320) {
      expect((await filter.boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect((await create.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    const capture = `U11-T7-${name}.png`;
    await page.screenshot({ path: process.env.T7_SCREENSHOTS
      ? join(process.env.T7_SCREENSHOTS, capture) : testInfo.outputPath(capture) });

    await page.keyboard.press("Tab");
    await expect(create).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(filter).toBeFocused();
    expect(await filter.evaluate(el => globalThis.getComputedStyle(el).outlineStyle)).toBe("solid");
    const before = await boxes();

    await page.evaluate(() => globalThis.t7SetOutcome("ready"));
    await expect(table.getByRole("cell", { name: "training-worker" })).toBeVisible();
    await expect(table).toHaveAttribute("aria-busy", "false");
    await expect(status).toBeEmpty();
    await expect(filter).toBeFocused();
    expect(await boxes()).toEqual(before);
    if (name === "light") {
      await page.evaluate(() => globalThis.document.fonts.ready);
      expect(await renderedFont(page, "main h1")).toContain("Inter Variable");
      expect(await renderedFont(page, "main td code")).toContain("IBM Plex Mono");
    }
    await main.getByRole("button", { name: reference.projectName }).click();
    await expect(entry).toBeFocused();
    expect(await actions(page)).toEqual([
      ["listOrbs", reference.request], ["open-create", project], ["project", project],
    ]);
    await page.reload();
    await expect(entry).toBeVisible();
    expect(await actions(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("T7 uses alternate permissions and query, then handles failure and retries the read", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { requests } = await mount(page, alternate, false);
  const main = page.getByRole("main");
  const create = main.getByRole("button", { name: "Create Orb" });
  const status = main.getByRole("status");
  const filter = main.getByRole("searchbox");
  await expect(main.getByRole("button", { name: alternate.projectName })).toBeVisible();
  await expect(main.locator(".orbs-list-placeholder")).toHaveCount(16);
  await expect(create).toBeDisabled();
  await create.press("Enter");
  expect(await actions(page)).toEqual([["listOrbs", alternate.request]]);
  await expect(filter).toHaveValue("recovery");
  await expect(status).toHaveText("Loading Orbs…");
  const originalStatus = await status.elementHandle();
  await page.evaluate(() => {
    const live = globalThis.document.querySelector("main [role=status]");
    live.dataset.changes = "0";
    new globalThis.MutationObserver(() => {
      live.dataset.changes = String(Number(live.dataset.changes) + 1);
    }).observe(live, { childList: true, characterData: true, subtree: true });
  });
  await filter.fill("recovery-worker");
  await expect(status).toHaveCount(1);
  expect(await originalStatus.evaluate(el => el.isConnected && el.dataset.changes === "0")).toBe(true);
  await page.evaluate(() => globalThis.t7SetOutcome("error"));
  await expect(main.getByRole("heading", { name: "Orbs", exact: true })).toBeFocused();
  await expect(main.getByRole("alert")).toContainText("Couldn’t load Orbs");
  await expect(main.getByText("t7-fixture-request", { exact: true })).toBeVisible();
  await main.getByRole("button", { name: "Try again" }).press("Enter");
  await expect(status).toHaveText("Loading Orbs…");
  await expect(filter).toHaveValue("recovery-worker");
  const { page_token: cursor, ...query } = alternate.request;
  expect(cursor).toBe("cursor");
  const retried = { ...query, q: "recovery-worker" };
  expect(await actions(page)).toEqual([["listOrbs", alternate.request], ["listOrbs", retried], ["listOrbs", retried]]);
  await page.evaluate(() => globalThis.t7SetOutcome("ready"));
  await expect(main.getByRole("cell", { name: "recovery-worker-2" })).toBeVisible();
  expect(requests).toEqual([]);
});
