// Exercises C35 entry, edit, exit and reload behavior against the static dashboard styles.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-c35/";
const reference = {
  target: { project: "project-ml", orb: "orb-dev-1" },
  projectName: "ml",
  name: "dev-1",
  labels: { team: "ml", env: "dev" },
  draft: [{ key: "team", value: "research" }, { key: "environment", value: "development" }],
  details: {
    Image: "Ubuntu 24.04", Size: "n1.medium · 2 vCPU · 4 GiB", Node: "forge-1",
    "Private IP": "10.0.1.21", "Pseudo public IP": "10.10.40.121", "VPC / subnet": "default / default-a",
    "Security groups": "default · ssh", "Root disk": "20 GiB · linked clone", "Data volumes": "dev-1-data · 100 GiB",
    Recipes: "Docker 27.3, Python 3.13", Created: "2 Dec 2026 by Tae",
  },
  ifMatch: '"labels-1"',
  canEdit: true,
};
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orb-edit-labels.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c35",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const apiRequests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      apiRequests.push(request.url());
    }
  });
  await page.route("**/test-c35/orb-edit-labels.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.route(url => url.pathname === path, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U27-C35 Edit labels</title>${styles}
      <link rel="stylesheet" href="${path}orb-edit-labels.css"></head>
      <body><div id="fixture"></div>
      <script>globalThis.c35Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}orb-edit-labels.js"></script></body></html>`,
  }));
  await page.goto(path);
  return apiRequests;
}

const actions = page => page.evaluate(() => globalThis.c35Actions);
const entry = page => page.getByRole("button", { name: "Edit labels" });
const drawer = page => page.getByRole("dialog", { name: "Edit labels" });
const save = page => drawer(page).getByRole("button", { name: "Save labels" });
const keys = page => drawer(page).getByRole("textbox", { name: "Key" });
const values = page => drawer(page).getByRole("textbox", { name: "Value" });

for (const [capture, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`C35 ${capture} opens from Details, keeps focus inside, exits and stays closed on reload`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    await expect(drawer(page)).toHaveCount(0);
    await entry(page).press("Enter");

    await expect(drawer(page)).toBeVisible();
    await expect(keys(page).first()).toBeFocused();
    await expect(keys(page).first()).toHaveValue("team");
    await expect(keys(page).last()).toHaveValue("environment");
    await expect(values(page).first()).toHaveValue("research");
    await expect(values(page).last()).toHaveValue("development");
    await expect(drawer(page).getByText(/filter Orbs and select targets/)).toBeVisible();
    await expect(drawer(page)).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const box = await drawer(page).boundingBox();
    expect(box).toMatchObject({ x: Math.max(0, width - 520), y: 48, width: Math.min(width, 520), height: 852 });
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    if (width === 320) {
      for (const control of [keys(page).first(), save(page)]) {
        const bounds = await control.boundingBox();
        expect(bounds.height).toBeGreaterThanOrEqual(44);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
      }
    }
    const close = drawer(page).getByRole("button", { name: "Close" });
    await page.keyboard.press("Shift+Tab");
    await expect(close).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(save(page)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(keys(page).first()).toBeFocused();

    await page.evaluate(() => globalThis.document.fonts.ready);
    if (capture === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".orb-labels-row label", "Inter Variable"], [".c35-fixture code", "IBM Plex Mono"]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toContain(family);
      }
      await session.detach();
    }
    const filename = `U27-C35-${capture}.png`;
    await page.screenshot({ path: env.C35_EVIDENCE ? join(env.C35_EVIDENCE, filename) : testInfo.outputPath(filename) });

    await page.keyboard.press("Escape");
    await expect(drawer(page)).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
    await entry(page).click();
    await drawer(page).getByRole("button", { name: "Cancel" }).click();
    await expect(entry(page)).toBeFocused();
    expect(await actions(page)).toEqual([
      ["edit", reference.target], ["cancel", reference.target],
      ["edit", reference.target], ["cancel", reference.target],
    ]);
    await entry(page).click();
    await expect(drawer(page)).toBeVisible();
    await page.reload();
    await expect(entry(page)).toBeVisible();
    await expect(drawer(page)).toHaveCount(0);
    expect(await actions(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C35 emits a scoped label merge patch and preserves the rejected draft", async ({ page }) => {
  const data = {
    ...reference,
    target: { project: "project-ops", orb: "orb-archive" },
    projectName: "Operations",
    name: "archive",
    labels: { region: "west", tier: "warm", mode: "auto" },
    draft: undefined,
    ifMatch: '"labels-2"',
    stale: true,
  };
  const requests = await mount(page, data);
  await entry(page).click();
  await expect(keys(page)).toHaveCount(3);
  await expect(keys(page).first()).toHaveValue("region");
  await expect(values(page).first()).toHaveValue("west");
  await keys(page).nth(1).fill("region");
  await save(page).click();
  await expect(keys(page).first()).toBeFocused();
  await expect(drawer(page).getByText("Use a unique key.")).toHaveCount(2);
  expect(await actions(page)).toEqual([["edit", data.target]]);

  await keys(page).nth(1).fill("class");
  await values(page).nth(1).fill("cold");
  await save(page).click();
  await expect(drawer(page).getByRole("alert")).toContainText("Refresh the Orb and review your draft");
  await expect(keys(page).nth(1)).toHaveValue("class");
  await expect(values(page).nth(1)).toHaveValue("cold");
  await expect(save(page)).toBeDisabled();
  await values(page).nth(1).press("Enter");
  expect(await actions(page)).toEqual([
    ["edit", data.target],
    ["updateOrb", { target: data.target, ifMatch: data.ifMatch, body: { labels: { tier: null, class: "cold" } } }],
  ]);
  await drawer(page).getByRole("button", { name: "Close" }).click();
  await expect(entry(page)).toBeFocused();
  expect(requests).toEqual([]);
});

test("C35 entry is unavailable to a viewer with different labels", async ({ page }) => {
  const requests = await mount(page, { ...reference, labels: { role: "worker" }, canEdit: false });
  await expect(page.getByText("role: worker")).toBeVisible();
  await expect(entry(page)).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
});

test("C35 saves an explicit empty value and returns to Details", async ({ page }) => {
  const data = { ...reference, draft: undefined };
  const requests = await mount(page, data);
  await entry(page).click();
  await expect(save(page)).toBeDisabled();
  await values(page).first().fill("");
  await save(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toBeFocused();
  expect(await actions(page)).toEqual([
    ["edit", data.target],
    ["updateOrb", { target: data.target, ifMatch: data.ifMatch, body: { labels: { team: "" } } }],
  ]);
  expect(requests).toEqual([]);
});
