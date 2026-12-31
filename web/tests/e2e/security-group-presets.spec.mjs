// Exercises N7 through the parent collection and captures the open preset menu.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-n7/";
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/security-group-presets.tsx", import.meta.url))],
    outdir: "test-n7", bundle: true, jsx: "automatic", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split(".").at(-1), file.text]));
  assets.styles = styles.join("");
});

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.route("**/test-n7/fixture.js", route => route.fulfill({ contentType: "text/javascript", body: assets.js }));
  await page.route("**/test-n7/fixture.css", route => route.fulfill({ contentType: "text/css", body: assets.css }));
  await page.route(url => url.pathname === path, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U21-N7 fixture</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css">
      <script defer src="${path}fixture.js"></script></head><body><div id="fixture"></div></body></html>`,
  }));
});

const button = (page, name) => page.getByRole("button", { name, exact: true });
const presetTrigger = page => button(page, "Add from preset");
const actions = page => page.evaluate(() => globalThis.n7Actions);
const ruleTable = page => page.getByRole("table", { name: "Inbound rules (3)" });
const groupScope = { projectId: "project-ml", groupId: "group-web", ifMatch: '"web-rev"' };

async function enter(page, name = "web") {
  await button(page, name).press("Enter");
  await expect(page.getByRole("heading", { name, exact: true, level: 1 })).toBeFocused();
}

test("opens from N6, hands off owner actions, and restores the filtered list", async ({ page }) => {
  const requests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });
  await page.goto(path);
  const filter = page.getByRole("searchbox", { name: "Filter groups" });
  await filter.fill("we");
  await enter(page);
  await expect(ruleTable(page)).toContainText("Dev server, added by Tae");
  await expect(page.getByText("Presets are copied, not linked.")).toBeVisible();
  await expect(filter).toBeHidden();

  await presetTrigger(page).press("Enter");
  const web = page.getByRole("menuitem", { name: "web TCP 80, 443 from anywhere" });
  await expect(web).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(presetTrigger(page)).toBeFocused();
  expect(await actions(page)).toEqual([["details", "group-web"]]);

  await presetTrigger(page).press("Enter");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "ssh TCP 22 from anywhere" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(presetTrigger(page)).toBeFocused();
  await button(page, "More").press("Enter");
  await page.getByRole("menuitem", { name: "Rename" }).press("Enter");
  await button(page, "Remove rule: TCP 8080").press("Enter");
  await button(page, "Add rule").press("Enter");
  expect(await actions(page)).toEqual([
    ["details", "group-web"],
    ["applyPreset", { ...groupScope, body: { preset_id: "preset-ssh" } }, "Add from preset"],
    ["updateSecurityGroup", groupScope, "More"],
    ["removeSecurityRule", { ...groupScope, ruleId: "rule-dev" }, "Remove rule"],
    ["addSecurityRule", { projectId: "project-ml", groupId: "group-web", direction: "ingress" }, "Add rule"],
  ]);
  await button(page, "Orbs").click();
  await expect(page.getByRole("region", { name: "Orbs (2)" })).toContainText("dev-1");
  await button(page, "Outbound rules").click();
  await expect(page.getByText("All outbound traffic is allowed.")).toBeVisible();
  await presetTrigger(page).press("Enter");
  await expect(page.getByRole("menuitem")).toHaveAccessibleName("egress TCP 443 to anywhere");
  await page.keyboard.press("Escape");
  await button(page, "Security groups").press("Enter");
  await expect(button(page, "web")).toBeFocused();
  await expect(filter).toHaveValue("we");

  await page.reload();
  await expect(filter).toBeVisible();
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
});

test("renders alternate data and omits unavailable member actions", async ({ page }) => {
  await page.goto(path + "?viewer");
  await enter(page, "remote-telemetry-gateways");
  await expect(page.getByText("In research-net · Orb attachments unavailable")).toBeVisible();
  await expect(page.getByText("No inbound rules are configured.")).toBeVisible();
  await button(page, "Outbound rules").click();
  const table = page.getByRole("table", { name: "Outbound rules (1)" });
  await expect(table.getByRole("columnheader", { name: "Destination" })).toBeVisible();
  await expect(table).toContainText("4000–4010");
  await expect(table).toContainText("regional-collectors");
  await expect(page.getByRole("button", { name: /More|Add from preset|Add rule|Remove rule/ })).toHaveCount(0);
  await button(page, "Orbs").click();
  await expect(page.getByRole("region", { name: "Orbs" })).toContainText("Orb attachments unavailable.");
});

test("matches the open-preset layout in both themes and fits narrow viewports", async ({ page }, testInfo) => {
  await page.goto(path);
  await enter(page);
  await presetTrigger(page).click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  const tableBounds = await ruleTable(page).boundingBox();
  const menuBounds = await menu.boundingBox();
  expect(tableBounds.x).toBeCloseTo(81, -1);
  expect(menuBounds.y).toBeGreaterThanOrEqual((await presetTrigger(page).boundingBox()).y);
  expect(menuBounds.x).toBeGreaterThan((await page.getByRole("heading", { name: "Inbound rules (3)" }).boundingBox()).x);

  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  for (const [selector, family] of [[".n7 h1", /^Inter/], [".n7 td code", /^IBM Plex Mono/]]) {
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts).toEqual(expect.arrayContaining([expect.objectContaining({ familyName: expect.stringMatching(family), isCustomFont: true })]));
  }
  await cdp.detach();

  const capture = filename => page.screenshot({
    path: env.N7_EVIDENCE_DIR ? join(env.N7_EVIDENCE_DIR, filename) : testInfo.outputPath(filename),
    fullPage: true,
  });
  const background = () => menu.evaluate(element => globalThis.getComputedStyle(element).backgroundColor);
  const light = await background();
  await capture("N7-light.png");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(background).not.toBe(light);
  await capture("N7-dark.png");

  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(menu).toBeVisible();
    await expect.poll(async () => {
      const { x, width: menuWidth } = await menu.boundingBox();
      return x >= 0 && x + menuWidth <= width;
    }).toBe(true);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
  }
  await capture("N7-320.png");
});
