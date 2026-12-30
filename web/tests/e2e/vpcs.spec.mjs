// Exercises U19-N1 through the real Services entry with a fixture feature owner.
import { chooseOption } from "../choose-option.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import tailwind from "@tailwindcss/postcss";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../../", import.meta.url));
const postcss = createRequire(import.meta.resolve("@tailwindcss/postcss"))("postcss");
const origin = "http://n1.test";
let assets;

test.beforeAll(async () => {
  const { outputFiles } = await build({
    stdin: {
      contents: `
        import "./app/dashboard.css";
        import { createRoot } from "react-dom/client";
        import { VpcsFixture } from "./tests/fixtures/vpcs";
        createRoot(document.getElementById("fixture")).render(<VpcsFixture />);
      `,
      loader: "tsx", resolveDir: web,
    },
    bundle: true, jsx: "automatic", external: ["/fonts/*"], outdir: "/virtual-n1", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
    plugins: [{
      name: "dashboard-styles",
      setup(builder) {
        builder.onLoad({ filter: /dashboard\.css$/ }, async ({ path }) => {
          const css = await readFile(path, "utf8");
          const compiled = await postcss([tailwind({ optimize: false })]).process(css, { from: path });
          return { contents: compiled.css, loader: "css" };
        });
      },
    }],
  });
  assets = {
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
    styles: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

async function enter(page, dataset = "reference") {
  const apiCalls = [];
  await page.addInitScript(value => {
    globalThis.n1Fixture = value;
    globalThis.n1Result = "ready";
    globalThis.n1Actions = [];
  }, dataset);
  await page.route(`${origin}/**`, async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname.startsWith("/api/") || route.request().method() !== "GET") {
      apiCalls.push([route.request().method(), pathname]);
      return route.abort();
    }
    if (pathname === "/fixture.css") return route.fulfill({ contentType: "text/css", body: assets.styles });
    if (pathname === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === "/nephos.svg" || pathname.startsWith("/fonts/")) {
      return route.fulfill({ path: join(web, "public", pathname) });
    }
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>N1 VPCs fixture</title><link rel="stylesheet" href="/fixture.css">
      <script defer src="/fixture.js"></script></head><body><div id="fixture"></div></body></html>` });
  });
  await page.goto(`${origin}/n1-fixture/`);
  await page.getByRole("button", { name: "Services", exact: true }).press("Enter");
  await page.getByRole("link", { name: "VPC Networks, rules, IPs", exact: true }).press("Enter");
  await expect(page.getByRole("heading", { name: "VPCs", level: 1 })).toBeFocused();
  return apiCalls;
}

async function verifyRenderedFonts(page) {
  await page.evaluate(() => globalThis.document.fonts.ready);
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root } = await session.send("DOM.getDocument");
    for (const [selector, family] of [[".n1 h1", "Inter"], [".n1 td code", "IBM Plex Mono"]]) {
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      assert.ok(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0),
        `Expected rendered ${family} for ${selector}, got ${JSON.stringify(fonts)}`);
    }
  } finally {
    await session.detach();
  }
}

async function capture(page, name) {
  if (env.U19_N1_SCREENSHOTS) {
    await page.screenshot({ path: join(env.U19_N1_SCREENSHOTS, `U19-N1-${name}.png`), fullPage: true });
  }
}

for (const theme of ["light", "dark"]) {
  test(`N1 follows the desktop grid in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const apiCalls = await enter(page);
    const collection = page.getByRole("region", { name: "VPCs (4)" });
    const table = collection.getByRole("table");
    await expect(table.getByRole("rowheader")).toHaveCount(4);
    await expect(collection.getByRole("button", { name: "Create VPC" })).toBeVisible();
    await expect(collection.getByRole("combobox", { name: "Status" })).toHaveAttribute("data-value", "");
    await expect(collection.getByText("1–4 of 4")).toBeVisible();
    await expect(collection.getByRole("button", { name: "Previous page" })).toBeDisabled();
    await expect(collection.getByRole("button", { name: "Next page" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Details for lab-legacy" })).toBeVisible();
    await expect(page.getByText("Shared to ml")).toBeVisible();
    const box = await collection.boundingBox();
    expect(box.x).toBe(80);
    expect(box.width).toBe(1336);
    expect(Math.abs(box.y - 151)).toBeLessThan(12);
    expect(Math.abs(box.height - 340)).toBeLessThan(24);
    await expect(collection).toHaveCSS("background-color", theme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
    await verifyRenderedFonts(page);
    await capture(page, theme);

    const refresh = collection.getByRole("button", { name: "Refresh VPCs" });
    await refresh.focus();
    await page.keyboard.press("Tab");
    await expect(collection.getByRole("button", { name: "Create VPC" })).toBeFocused();
    await page.keyboard.press("Tab");
    const filter = collection.getByRole("searchbox", { name: "Filter by name or range" });
    await expect(filter).toBeFocused();
    expect(await filter.evaluate(node => globalThis.getComputedStyle(node).outlineStyle)).toBe("solid");

    const actions = page.getByLabel("Actions for lab-legacy", { exact: true });
    await actions.press("Enter");
    const review = page.getByRole("button", { name: "Delete VPC", exact: true });
    await expect(review).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(review).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(actions).toBeFocused();
    await expect(review).toBeHidden();
    await actions.press("Enter");
    await review.press("Enter");
    await expect(actions).toBeFocused();
    expect(await page.evaluate(() => globalThis.n1Actions)).toEqual([["reviewDelete", "vpc-legacy"]]);
    await page.reload();
    await expect(table).toBeVisible();
    expect(await page.evaluate(() => globalThis.n1Actions)).toEqual([]);
    expect(apiCalls).toEqual([]);
  });
}

test("N1 uses viewer rows, pagination and filters on a narrow screen", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 900 }, hasTouch: true, colorScheme: "dark" });
  try {
    const apiCalls = await enter(page, "alternate");
    const table = page.getByRole("table", { name: "VPCs (3)" });
    const next = page.getByRole("button", { name: "Next page" });
    const filter = page.getByRole("searchbox", { name: "Filter by name or range" });
    await expect(table.getByRole("rowheader")).toHaveCount(2);
    await expect(table.getByText("172.31.0.0/20")).toBeVisible();
    await expect(table.getByText("Record only")).toBeVisible();
    await expect(page.getByRole("button", { name: /Create VPC|Rename |Share / })).toHaveCount(0);
    await expect(page.getByLabel(/Actions for/)).toHaveCount(0);
    expect((await filter.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(320);
    await capture(page, "narrow-dark");

    await next.press("Enter");
    await expect(table.getByRole("rowheader")).toHaveCount(1);
    await expect(table.getByText("archive")).toBeVisible();
    await page.getByRole("button", { name: "Previous page" }).press("Enter");
    await chooseOption(page.getByRole("combobox", { name: "Rows per page" }), "10");
    await expect(table.getByRole("rowheader")).toHaveCount(3);
    await filter.fill("172.26");
    await expect(page.getByRole("table", { name: "VPCs (1)" }).getByText("172.26.128.0/17")).toBeVisible();
    await chooseOption(page.getByRole("combobox", { name: "Status" }), "record_only");
    await expect(page.getByRole("combobox", { name: "Status" })).toBeFocused();
    await expect(page.getByText("No VPCs match your filters.")).toBeVisible();
    await page.getByRole("button", { name: "Clear filters" }).press("Enter");
    await expect(filter).toBeFocused();

    const chooser = page.getByLabel("Choose columns", { exact: true });
    await chooser.press("Enter");
    await page.getByRole("checkbox", { name: "Range" }).uncheck();
    await expect(table.getByText("172.31.0.0/20")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(chooser).toBeFocused();
    await page.getByRole("button", { name: "Sort by name" }).press("Enter");
    await expect(table.getByRole("columnheader").first()).toHaveAttribute("aria-sort", "ascending");
    const camera = table.getByRole("button", { name: "camera", exact: true });
    await camera.press("Enter");
    await expect(camera).toHaveAttribute("aria-current", "true");
    await table.getByRole("button", { name: "View subnets for camera" }).press("Enter");
    expect(await page.evaluate(() => globalThis.n1Actions)).toEqual([["open", "vpc-camera"], ["subnets", "vpc-camera"]]);
    expect(apiCalls).toEqual([]);
  } finally {
    await page.close();
  }
});

test("N1 keeps recovery explicit after stale, failed and denied reads", async ({ page }) => {
  const apiCalls = await enter(page);
  const refresh = page.getByRole("button", { name: "Refresh VPCs" });
  await page.evaluate(() => { globalThis.n1Result = "stale"; });
  await refresh.press("Enter");
  await expect(page.getByRole("alert")).toContainText("lab-legacy changed before it could be deleted");
  await expect(page.getByLabel("Actions for lab-legacy", { exact: true })).toHaveCount(0);
  const review = page.getByRole("button", { name: "Refresh and review" });
  await expect(review).toBeFocused();
  expect(await page.evaluate(() => globalThis.n1Actions)).toEqual([]);
  await page.evaluate(() => { globalThis.n1Result = "ready"; });
  await review.press("Enter");
  await expect(page.getByRole("button", { name: "lab-legacy-updated", exact: true })).toHaveAttribute("aria-current", "true");
  expect(await page.evaluate(() => globalThis.n1Actions)).toEqual([["refreshAndReview", "vpc-legacy"]]);

  await page.evaluate(() => { globalThis.n1Result = "error"; });
  await refresh.press("Enter");
  await expect(page.getByRole("alert")).toContainText("n1-list-failed");
  const retry = page.getByRole("button", { name: "Retry" });
  await expect(retry).toBeFocused();
  await page.evaluate(() => { globalThis.n1Result = "ready"; });
  await retry.press("Enter");
  await expect(refresh).toBeVisible();

  await page.evaluate(() => { globalThis.n1Result = "denied"; });
  await refresh.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Ask a project owner to restore your access.");
  await expect(page.getByRole("table")).toHaveCount(0);
  const back = page.getByRole("button", { name: "Back to project" });
  await expect(back).toBeFocused();
  await back.press("Enter");
  await expect(page).toHaveURL(`${origin}/n1-fixture/`);
  await expect(page.getByRole("heading", { level: 1, name: "ml" })).toBeVisible();
  expect(apiCalls).toEqual([]);
});
