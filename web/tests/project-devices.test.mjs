// Exercises the C33 screen through its fixture owner's entry, reads and callbacks in Chromium.
import { chooseOption } from "./choose-option.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { chromium, expect } from "@playwright/test";
import tailwind from "@tailwindcss/postcss";
import { build } from "esbuild";

const require = createRequire(import.meta.resolve("@tailwindcss/postcss"));
const postcss = require("postcss");
const origin = "http://c33.test";
const screenshots = process.env.C33_SCREENSHOTS;
const device = (id, description, pci_address, name, kind, extra = {}) => ({
  id, description, pci_address, node: { id: name, name }, vendor_id: "10de",
  class: kind, state: "assigned", node_up: true, ...extra,
});
const reference = {
  projectName: "ml", pageSize: 25, result: "viewer",
  rows: [
    device("device-a100", "NVIDIA A100 80GB", "0000:41:00.0", "forge-1", "GPU",
      { state: "attached", attached_to: { id: "orb-train", name: "train-3" } }),
    device("device-a4000", "NVIDIA RTX A4000", "0000:81:00.0", "forge-1", "GPU"),
    device("device-4090", "NVIDIA RTX 4090", "0000:01:00.0", "forge-2", "GPU", { node_up: false }),
    device("device-coral", "Coral TPU", "0000:05:00.0", "hestia", "USB"),
  ],
};
const alternate = {
  projectName: "edge-observability", pageSize: 2, result: "viewer",
  rows: [
    device("device-zeta", "Zeta accelerator", "0000:03:00.1", "stern", null),
    device("device-delta", "Delta capture card", "0000:0f:00.0", "port", "PCI",
      { state: "attached", attached_to: { id: "orb-ingest", name: "ingest-8" } }),
    device("device-alpha", "Alpha adapter", "0000:aa:00.3", "bow", "USB"),
  ],
};

async function bundleFixture() {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("./fixtures/project-devices.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", external: ["/fonts/*"], write: false, outdir: "/virtual-c33-fixture",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
    plugins: [{
      name: "dashboard-styles",
      setup(bundle) {
        bundle.onLoad({ filter: /dashboard\.css$/ }, async ({ path }) => {
          const css = await readFile(path, "utf8");
          const compiled = await postcss([tailwind({ optimize: false })]).process(css, { from: path });
          return { contents: compiled.css, loader: "css" };
        });
      },
    }],
  });
  return {
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
}

async function openFixture(browser, bundle, data, width, colorScheme) {
  const page = await browser.newPage({
    viewport: { width, height: 900 }, colorScheme, hasTouch: width < 768, reducedMotion: "reduce",
  });
  const requests = [];
  await page.route(`${origin}/**`, async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname.startsWith("/api/") || route.request().method() !== "GET") {
      requests.push([route.request().method(), pathname]);
      return route.abort();
    }
    if (pathname === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: bundle.js });
    if (pathname === "/fixture.css") return route.fulfill({ contentType: "text/css", body: bundle.css });
    if (pathname === "/nephos.svg" || pathname.startsWith("/fonts/")) return route.fulfill({
      body: await readFile(new URL(`../public${pathname}`, import.meta.url)),
      contentType: pathname === "/nephos.svg" ? "image/svg+xml" : "font/woff2",
    });
    const payload = JSON.stringify(data).replaceAll("<", "\\u003c");
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en">
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>C33 Devices</title><link rel="stylesheet" href="/fixture.css">
      <div id="fixture"></div><script>globalThis.c33Fixture = ${payload}</script><script src="/fixture.js"></script>` });
  });
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.goto(origin);
  const entry = width >= 768 ? page.getByRole("link", { name: "Devices", exact: true })
    : page.getByRole("button", { name: "Open Devices" });
  await entry.press("Enter", { timeout: 5_000 }).catch(error => {
    throw new Error(`Could not open C33: ${pageErrors.join("; ")}`, { cause: error });
  });
  return { page, requests };
}

async function capture(page, name) {
  if (!screenshots) return;
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(screenshots, `C33-${name}.png`), fullPage: true });
}

async function verifyFonts(page) {
  await page.evaluate(() => globalThis.document.fonts.ready);
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root } = await session.send("DOM.getDocument");
    for (const [selector, family] of [[".c33 h1", "Inter"], [".c33-pci", "IBM Plex Mono"]]) {
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      assert.ok(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0),
        `Expected rendered ${family}, got ${JSON.stringify(fonts)}`);
    }
  } finally {
    await session.detach();
  }
}

test("C33 renders scoped devices and recovers from read states without a write", { timeout: 60_000 }, async t => {
  const bundle = await bundleFixture();
  const browser = await chromium.launch().catch(error => {
    if (screenshots || !String(error).includes("Executable doesn't exist")) throw error;
    t.skip("Playwright Chromium is not installed");
  });
  if (!browser) return;
  t.after(() => browser.close());

  const surfaces = [];
  for (const [width, scheme, shot] of [
    [1440, "light", "light"], [1440, "dark", "dark"], [320, "light", "narrow"], [390, "dark"], [768, "light"], [1024, "dark"],
  ]) {
    const { page, requests } = await openFixture(browser, bundle, reference, width, scheme);
    const heading = page.getByRole("heading", { name: "Devices", level: 1, exact: true });
    const table = page.getByRole("table", { name: "Devices (4)" });
    await expect(heading).toBeFocused();
    await expect(table.getByRole("rowheader")).toHaveCount(4);
    await expect(table.getByText("Node down")).toBeVisible();
    await expect(table.getByText("Free", { exact: true })).toHaveCount(2);
    await expect(table.getByText("In use")).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy device ID for NVIDIA A100 80GB" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Previous page" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Next page" })).toBeDisabled();
    await expect(page.getByRole("combobox", { name: "Rows per page" })).toHaveAttribute("data-value", "25");
    await expect(page.getByText("1–4 of 4")).toBeVisible();

    const refresh = page.getByRole("button", { name: "Refresh devices" });
    const filter = page.getByRole("searchbox", { name: "Filter devices" });
    await refresh.focus();
    await page.keyboard.press("Tab");
    await expect(filter).toBeFocused();
    assert.equal(await filter.evaluate(input => globalThis.getComputedStyle(input).outlineStyle), "solid");
    assert.ok(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth));
    if (width === 320) assert.ok((await filter.boundingBox()).height >= 44);
    if (width === 1440) {
      await verifyFonts(page);
      assert.equal((await table.boundingBox()).x, 81);
      surfaces.push(await table.evaluate(el => globalThis.getComputedStyle(el.closest("section")).backgroundColor));
    }
    if (shot) {
      await filter.blur();
      await capture(page, shot);
    }
    assert.deepEqual(requests, []);
    await page.close();
  }
  assert.notEqual(surfaces[0], surfaces[1]);

  const { page, requests } = await openFixture(browser, bundle, alternate, 1440, "light");
  await expect(page.getByText("Devices an admin assigned to edge-observability.", { exact: false })).toBeVisible();
  const table = page.getByRole("table", { name: "Devices (3)" });
  await expect(table.getByRole("rowheader")).toHaveCount(2);
  await expect(table.getByText("0000:03:00.1")).toBeVisible();
  await expect(table.getByText("—", { exact: true })).toHaveCount(2);
  const delta = table.getByRole("button", { name: "Delta capture card", exact: true });
  await delta.press("Enter");
  await expect(delta).toHaveAttribute("aria-current", "true");
  await table.getByRole("button", { name: "ingest-8" }).press("Enter");
  await table.getByRole("button", { name: "Copy device ID for Delta capture card" }).press("Enter");
  assert.deepEqual(await page.evaluate(() => globalThis.c33Actions),
    [["device", "device-delta"], ["orb", "orb-ingest"], ["copy", "device-delta"]]);

  await page.getByRole("button", { name: "Next page" }).press("Enter");
  await expect(page.getByText("3–3 of 3")).toBeVisible();
  await expect(table.getByRole("rowheader", { name: /Alpha adapter/ })).toBeVisible();
  await page.getByRole("button", { name: "Previous page" }).press("Enter");
  await page.getByRole("button", { name: "Sort by device name" }).press("Enter");
  await expect(table.getByRole("columnheader").first()).toHaveAttribute("aria-sort", "ascending");
  await expect(table.getByRole("rowheader").first()).toContainText("Alpha adapter");
  await chooseOption(page.getByRole("combobox", { name: "Rows per page" }), "10");
  await expect(page.getByText("1–3 of 3")).toBeVisible();

  const columns = page.locator("summary[aria-label='Choose columns']");
  await columns.press("Enter");
  const node = page.getByRole("checkbox", { name: "Node", exact: true });
  await node.press("Space");
  await expect(table.getByRole("columnheader", { name: "Node" })).toHaveCount(0);
  await node.press("Space");
  await expect(table.getByRole("columnheader").nth(2)).toHaveText("Node");
  await node.press("Escape");
  await expect(columns).toBeFocused();

  const filter = page.getByRole("searchbox", { name: "Filter devices" });
  await filter.fill("missing");
  await expect(page.getByText("No devices match your filter.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filter" }).press("Enter");
  await expect(filter).toHaveValue("");
  await expect(filter).toBeFocused();

  const setResult = result => page.evaluate(value => { globalThis.c33Fixture.result = value; }, result);
  const refresh = page.getByRole("button", { name: "Refresh devices" });
  await setResult("limited");
  await refresh.press("Enter");
  await expect(table.getByRole("rowheader", { name: /Delta capture card/ })).toBeVisible();
  await expect(table.getByRole("button", { name: /Delta capture card|ingest-8/ })).toHaveCount(0);

  await setResult("error");
  await refresh.press("Enter");
  await expect(page.getByRole("alert")).toContainText("c33-test-read");
  await expect(page.getByRole("button", { name: "Retry" })).toBeFocused();
  await capture(page, "error");
  await setResult("empty");
  await page.getByRole("button", { name: "Retry" }).press("Enter");
  await expect(page.getByText("No devices assigned to this project.")).toBeVisible();
  await capture(page, "empty");

  await setResult("denied");
  await refresh.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Ask a project owner to restore access.");
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(refresh).toHaveCount(0);
  const back = page.getByRole("button", { name: "Back to Orbs" });
  await expect(back).toBeFocused();
  await capture(page, "permission");
  await back.press("Enter");
  await expect(page.getByRole("button", { name: "Open Devices" })).toBeFocused();

  await setResult("loading");
  await page.getByRole("button", { name: "Open Devices" }).press("Enter");
  await expect(page.getByRole("status")).toHaveText("Loading devices…");
  await capture(page, "loading");
  await page.reload();
  await page.getByRole("link", { name: "Devices", exact: true }).press("Enter");
  await expect(table).toBeVisible();
  assert.deepEqual(await page.evaluate(() => globalThis.c33Actions), []);
  assert.deepEqual(requests, []);
});
