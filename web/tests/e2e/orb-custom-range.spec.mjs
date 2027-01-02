// Exercises the C17 custom range editor over C15 and records applied windows without network access.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-orb-custom-range/";
const scope = { project: "project-ml", orb: "orb-dev" };
const picker = page => page.getByRole("group", { name: "Custom range", exact: true });
const trigger = page => page.getByRole("button", { name: "Custom", exact: true });
const startField = page => page.getByRole("textbox", { name: "Start", exact: true });
const endField = page => page.getByRole("textbox", { name: "End", exact: true });
const day = (page, name) => picker(page).getByRole("button", { name, exact: true });
const applied = { start: "2026-12-17T11:51:00.000Z", end: "2026-12-18T11:51:00Z" };
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orb-observability.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c17",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = { styles, css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text };
});

async function open(page, flags = "") {
  const intents = [];
  const requests = [];
  await page.exposeFunction("c15Intent", (action, input) => intents.push([action, input]));
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path + "fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === path + "fixture.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>C17 custom range fixture</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css">
      <script defer src="${path}fixture.js"></script></head><body><div id="fixture"></div></body></html>` });
    return route.continue();
  });
  await page.goto(`${path}?tab=observability${flags}`);
  return { intents, requests };
}

for (const [width, theme] of [[1440, "light"], [1440, "dark"], [320, "light"], [320, "dark"]]) {
  test(`C17 shows the custom range editor from its entry action (${theme}, ${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { intents, requests } = await open(page);
    const panel = page.getByRole("region", { name: "Observability", exact: true });
    await expect(picker(page)).toBeHidden();
    await trigger(page).press("Enter");
    await expect(picker(page)).toBeVisible();
    await expect(startField(page)).toBeFocused();
    // The draft seeds from the applied 1 day window in the account zone.
    await expect(startField(page)).toHaveValue("17 Dec 2026 18:51");
    await expect(endField(page)).toHaveValue("18 Dec 2026 18:51");
    await expect(picker(page).getByRole("group", { name: "December 2026", exact: true })).toBeVisible();
    await expect(picker(page).locator(".orb-custom-range-days button")).toHaveCount(31);
    await expect(picker(page).locator(".orb-custom-range-days button[aria-current=\"date\"]")).toHaveCount(2);
    await expect(day(page, "10 December 2026")).toBeVisible();
    for (const label of ["Today", "Yesterday", "This week", "Last week", "Last 90 days", "Last 1 year"]) {
      await expect(day(page, label)).toBeVisible();
    }
    await expect(page.getByRole("combobox", { name: "Zone", exact: true })).toHaveText("UTC+7 · Bangkok");
    await expect(page.getByRole("button", { name: "Apply", exact: true })).toBeEnabled();
    await expect(picker(page)).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const [button, panelBox] = await Promise.all([trigger(page).boundingBox(), picker(page).boundingBox()]);
    if (width === 1440) {
      expect(panelBox.width).toBe(544);
      expect(Math.abs(panelBox.x - button.x)).toBeLessThanOrEqual(1);
      expect(panelBox.y - (button.y + button.height)).toBeCloseTo(3, 0);
    }
    expect(panelBox.x).toBeGreaterThanOrEqual(0);
    expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    // Narrow layouts cap the panel height; the footer scrolls inside it like any other control.
    await page.getByRole("button", { name: "Apply", exact: true }).scrollIntoViewIfNeeded();
    await expect(page.getByRole("button", { name: "Apply", exact: true })).toBeInViewport();

    if (env.C17_EVIDENCE) {
      await mkdir(env.C17_EVIDENCE, { recursive: true });
      await page.evaluate(() => globalThis.document.fonts.ready);
      const devtools = await page.context().newCDPSession(page);
      await devtools.send("DOM.enable");
      await devtools.send("CSS.enable");
      const { root } = await devtools.send("DOM.getDocument");
      const { nodeId } = await devtools.send("DOM.querySelector", {
        nodeId: root.nodeId, selector: ".orb-custom-range-days button",
      });
      const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBe(true);
      await page.screenshot({ path: join(env.C17_EVIDENCE, `C17-${theme}-${width}.png`), fullPage: true });
    }
    await page.keyboard.press("Escape");
    await expect(picker(page)).toBeHidden();
    await expect(trigger(page)).toBeFocused();
    // Reopening drafts from the applied window again; dismissal mutates nothing.
    await trigger(page).press("Enter");
    await expect(startField(page)).toHaveValue("17 Dec 2026 18:51");
    await page.keyboard.press("Escape");
    await expect(trigger(page)).toBeFocused();
    expect(intents).toEqual([]);
    expect(requests).toEqual([]);
    await expect(panel.getByRole("button", { name: "Custom", exact: true })).toHaveAttribute("aria-pressed", "false");
  });
}

test("C17 applies picked days and quick ranges as the scoped window", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-18T11:51:00Z"));
  const { intents, requests } = await open(page);
  const panel = page.getByRole("region", { name: "Observability", exact: true });
  await trigger(page).press("Enter");
  await day(page, "10 December 2026").click();
  await expect(startField(page)).toHaveValue("10 Dec 2026 18:51");
  await expect(endField(page)).toHaveValue("18 Dec 2026 18:51");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(picker(page)).toBeHidden();
  await expect(trigger(page)).toBeFocused();
  await expect.poll(() => intents.at(-1)).toEqual(["custom", { target: scope, window: {
    start: "2026-12-10T11:51:00.000Z", end: "2026-12-18T11:51:00Z",
  } }]);
  await expect(trigger(page)).toHaveAttribute("aria-pressed", "true");
  await expect(panel).toContainText("10 Dec 2026, 18:51 – 18 Dec 2026, 18:51 (UTC+7)");

  await trigger(page).press("Enter");
  await day(page, "Yesterday").click();
  await expect(startField(page)).toHaveValue("17 Dec 2026 00:00");
  await expect(endField(page)).toHaveValue("18 Dec 2026 00:00");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect.poll(() => intents.at(-1)).toEqual(["custom", { target: scope, window: {
    start: "2026-12-16T17:00:00.000Z", end: "2026-12-17T17:00:00.000Z",
  } }]);
  expect(requests).toEqual([]);
});

test("C17 quick ranges follow the account clock", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-18T11:51:00Z"));
  const { intents } = await open(page);
  await trigger(page).press("Enter");
  await day(page, "Today").click();
  await expect(startField(page)).toHaveValue("18 Dec 2026 00:00");
  await expect(endField(page)).toHaveValue("18 Dec 2026 18:51");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect.poll(() => intents.at(-1)).toEqual(["custom", { target: scope, window: {
    start: "2026-12-17T17:00:00.000Z", end: "2026-12-18T11:51:00.000Z",
  } }]);
});

test("C17 validates fields and order without mutating the scope", async ({ page }) => {
  const { intents, requests } = await open(page);
  await trigger(page).press("Enter");
  await endField(page).fill("not a date");
  await endField(page).press("Tab");
  await expect(picker(page).getByText("Use the format 18 Dec 2026 06:00.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Apply", exact: true })).toBeDisabled();
  await endField(page).fill("17 Dec 2026 06:00");
  await endField(page).press("Enter");
  await expect(picker(page).getByRole("alert")).toHaveText("The end must be after the start.");
  await expect(page.getByRole("button", { name: "Apply", exact: true })).toBeDisabled();
  await endField(page).fill("19 Dec 2026 06:00");
  await endField(page).press("Enter");
  await expect(endField(page)).toHaveValue("19 Dec 2026 06:00");
  await expect(page.getByRole("button", { name: "Apply", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(picker(page)).toBeHidden();
  await expect(trigger(page)).toBeFocused();
  await trigger(page).press("Enter");
  await expect(startField(page)).toHaveValue("17 Dec 2026 18:51");
  await expect(endField(page)).toHaveValue("18 Dec 2026 18:51");
  expect(intents).toEqual([]);
  expect(requests).toEqual([]);
});

test("C17 rejects impossible calendar dates without mutating the scope", async ({ page }) => {
  const { intents, requests } = await open(page);
  await trigger(page).press("Enter");
  await startField(page).fill("31 Feb 2026 10:00");
  await startField(page).press("Tab");
  await expect(picker(page).getByText("Use the format 18 Dec 2026 06:00.")).toBeVisible();
  // The draft keeps the seeded window; the impossible date never normalizes into it.
  await expect(startField(page)).toHaveValue("17 Dec 2026 18:51");
  await expect(endField(page)).toHaveValue("18 Dec 2026 18:51");
  await expect(page.getByRole("button", { name: "Apply", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(picker(page)).toBeHidden();
  expect(intents).toEqual([]);
  expect(requests).toEqual([]);
});

test("C17 follows the zone choice and the alternate project", async ({ page }) => {
  const { intents } = await open(page, "&c17z");
  await trigger(page).press("Enter");
  await page.getByRole("combobox", { name: "Zone", exact: true }).press("Enter");
  await page.getByRole("option", { name: "UTC", exact: true }).click();
  // The instants stay the same; only the displayed wall time follows the zone.
  await expect(startField(page)).toHaveValue("17 Dec 2026 11:51");
  await expect(endField(page)).toHaveValue("18 Dec 2026 11:51");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect.poll(() => intents.at(-1)).toEqual(["custom", { target: scope, window: applied }]);
});

test("C17 renders the alternate project in its own zone", async ({ page }) => {
  const { intents } = await open(page, "&alternate");
  await expect(page.getByRole("heading", { name: "archive-2" })).toBeVisible();
  await trigger(page).press("Enter");
  await expect(startField(page)).toHaveValue("17 Dec 2026 11:51");
  await expect(endField(page)).toHaveValue("18 Dec 2026 11:51");
  await expect(page.getByRole("combobox", { name: "Zone", exact: true })).toHaveText("UTC");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect.poll(() => intents.at(-1)).toEqual(["custom", {
    target: { project: "project-ops", orb: "orb-archive" }, window: applied,
  }]);
});

test("C17 stays closed without the custom command and does not mutate on reload", async ({ page }) => {
  const { intents } = await open(page, "&restricted");
  await expect(trigger(page)).toBeDisabled();
  await trigger(page).click({ force: true });
  await expect(picker(page)).toBeHidden();
  expect(intents).toEqual([]);

  // The bridge cannot be re-registered on one page; navigate again instead.
  await page.goto(`${path}?tab=observability`);
  await trigger(page).press("Enter");
  await day(page, "10 December 2026").click();
  await expect(startField(page)).toHaveValue("10 Dec 2026 18:51");
  await page.reload();
  await expect(picker(page)).toBeHidden();
  await expect(trigger(page)).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("region", { name: "Observability", exact: true }))
    .toContainText("17 Dec 2026, 18:51 – 18 Dec 2026, 18:51 (UTC+7)");
  expect(intents).toEqual([]);
});
