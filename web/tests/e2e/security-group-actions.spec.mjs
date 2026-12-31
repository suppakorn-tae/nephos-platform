// Exercises U21-N21 under the shared shell with a fixture-owned entry and review transition.
import { chooseOption } from "../choose-option.mjs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const fixturePath = "/test-n21/";
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles, "the dashboard export links its compiled styles").toBeTruthy();
  const { outputFiles } = await build({
    stdin: {
      contents: `
        import { createRoot } from "react-dom/client";
        import { SecurityGroupActionsFixture } from "./tests/fixtures/security-group-actions";
        createRoot(document.getElementById("fixture")).render(<SecurityGroupActionsFixture />);
      `,
      loader: "tsx", resolveDir: fileURLToPath(new URL("../../", import.meta.url)),
    },
    outdir: "test-n21", bundle: true, jsx: "automatic", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.addInitScript(() => { globalThis.n21Actions = []; });
  await page.route("**/test-n21/fixture.js", route => route.fulfill({
    contentType: "text/javascript", body: assets.js,
  }));
  await page.route("**/test-n21/fixture.css", route => route.fulfill({
    contentType: "text/css", body: assets.css,
  }));
  await page.route(url => url.pathname === fixturePath, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U21-N21 fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixturePath}fixture.css">
      <script defer src="${fixturePath}fixture.js"></script></head>
      <body><div id="fixture"></div></body></html>`,
  }));
});

async function enter(page) {
  await page.getByRole("link", { name: "Security groups", exact: true }).press("Enter");
  await expect(page.getByRole("heading", { name: "Security groups", exact: true, level: 1 })).toBeFocused();
}

const actions = page => page.evaluate(() => globalThis.n21Actions);
const more = page => page.getByRole("button", { name: "More actions for web", exact: true });
const remove = page => page.getByRole("button", { name: "Delete group", exact: true });

test("U21-N6 enters the collection, hands off the selected group, and exits without a write", async ({ page }) => {
  const writes = [];
  page.on("request", request => {
    if (!["GET", "HEAD"].includes(request.method())) writes.push(request.url());
  });
  await page.goto(`${fixturePath}?n6`);
  await enter(page);
  const panel = page.getByRole("region", { name: "Security groups (4)" });
  await page.keyboard.press("Tab");
  await expect(panel.getByRole("button", { name: "Create group" })).toBeFocused();
  await expect(panel.getByRole("searchbox", { name: "Filter groups" })).toBeVisible();
  await expect(panel.getByRole("combobox", { name: "VPC", exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Choose columns" })).toBeVisible();
  await expect(panel.getByRole("combobox", { name: "Rows per page" })).toBeVisible();
  await expect(panel.getByRole("row", { name: /web default 3 All open/ })).toBeVisible();
  await panel.getByRole("button", { name: "web", exact: true }).press("Enter");
  expect(await actions(page)).toEqual([["details", "group-3"]]);
  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("button", { name: "VPC" }).press("Enter");
  await expect(page.getByRole("heading", { name: "VPCs", exact: true })).toBeVisible();
  await expect(panel).toHaveCount(0);
  await page.reload();
  await enter(page);
  await expect(panel).toBeVisible();
  expect(await actions(page)).toEqual([]);
  expect(writes).toEqual([]);
});

test("U21-N6 renders loading and failed reads and returns a viewer to their collection on retry", async ({ page }) => {
  await page.goto(`${fixturePath}?n6&list=loading`);
  await enter(page);
  await expect(page.getByRole("status")).toHaveText("Loading security groups…");
  await expect(page.getByRole("table")).toHaveCount(0);

  await page.goto(`${fixturePath}?n6&list=error&viewer`);
  await enter(page);
  const unavailable = page.getByRole("alert");
  await expect(unavailable).toContainText("Couldn’t load security groups");
  await expect(unavailable).toContainText("request-n6");
  await expect(page.getByRole("table")).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Retry" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(unavailable).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Security groups", exact: true, level: 1 })).toBeFocused();
  const table = page.getByRole("table", { name: "Security groups (2)" });
  await expect(table).toContainText("research-net");
  await expect(table).toContainText("weather-orb");
  await expect(table).toContainText("metrics");
  await expect(table.getByRole("row")).toHaveCount(3);
  await expect(page.getByRole("button", { name: /Create group|Rename|Add rule|More actions/ })).toHaveCount(0);
  expect(await actions(page)).toEqual([["retry"]]);
});

test("U21-N6 matches the reference collection layout and fits both themes at each width", async ({ page }, testInfo) => {
  await page.goto(`${fixturePath}?n6`);
  await enter(page);
  const panel = page.getByRole("region", { name: "Security groups (4)" });
  const table = panel.getByRole("table");
  const heading = page.getByRole("heading", { name: "Security groups", exact: true, level: 1 });
  await heading.blur();
  await expect(table.getByRole("columnheader")).toHaveText([
    "Name", "VPC", "Inbound rules", "Outbound", "Used by", "From preset", "Actions",
  ]);
  await expect(panel.getByText("1–4 of 4")).toBeVisible();
  const bounds = await panel.boundingBox();
  expect(bounds.x).toBeCloseTo(81, -1);
  expect(bounds.y).toBeCloseTo(153, -1);
  expect(bounds.x + bounds.width).toBeCloseTo(1418, -1);
  expect((await heading.boundingBox()).y).toBeLessThan(bounds.y);
  const webRow = table.getByRole("row", { name: /web default 3 All open/ });
  const [row, details, overflow] = await Promise.all([
    webRow.boundingBox(), webRow.getByRole("button", { name: "View details for web" }).boundingBox(), more(page).boundingBox(),
  ]);
  expect(row.height).toBeCloseTo(40, -1);
  expect(details.y).toBeCloseTo(overflow.y, 0);
  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const background = () => panel.evaluate(element => globalThis.getComputedStyle(element).backgroundColor);
  const light = await background();
  const capture = (filename, fullPage = false) => page.screenshot({
    path: env.N6_EVIDENCE_DIR ? join(env.N6_EVIDENCE_DIR, filename) : testInfo.outputPath(filename),
    fullPage,
  });
  for (const theme of ["light", "dark"]) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    if (theme === "dark") await expect.poll(background).not.toBe(light);
    await capture(`N6-${theme}.png`);
    for (const width of [1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(table.getByRole("rowheader").last()).toBeVisible();
      expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
      const row = await table.getByRole("row").last().boundingBox();
      expect(row.x).toBeGreaterThanOrEqual(0);
      expect(row.x + row.width).toBeLessThanOrEqual(width);
      if (width === 320 && theme === "dark") await capture("N6-320.png", true);
    }
  }
});

test("U21-N21 opens the selected row's next step and restores focus without resubmission", async ({ page }) => {
  const requests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push(request.method());
    }
  });
  await page.goto(fixturePath);
  await enter(page);
  const create = page.getByRole("button", { name: "Create group" });
  const addRule = page.getByRole("button", { name: "Add rule to web" });
  await expect(page.getByRole("searchbox", { name: "Filter groups" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "VPC", exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Rows per page" })).toHaveAttribute("data-value", "25");
  await expect(page.getByRole("button", { name: "Rename web" })).toBeVisible();
  await expect(page.getByRole("button", { name: "View details for web" })).toBeVisible();
  await expect(page.getByRole("button", { name: "More actions for default" })).toHaveCount(0);
  await addRule.focus();
  await page.keyboard.press("Tab");
  await expect(more(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(remove(page)).toBeFocused();
  expect(await actions(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(remove(page)).toBeHidden();
  await expect(more(page)).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(remove(page)).toBeFocused();
  await page.keyboard.press("Enter");
  const review = page.getByRole("dialog", { name: "Review group deletion" });
  await expect(review).toContainText("web");
  await expect(review.getByRole("button", { name: "Cancel" })).toBeFocused();
  expect(await actions(page)).toEqual([["reviewDelete", "group-3"]]);
  await page.keyboard.press("Escape");
  await expect(review).toBeHidden();
  await expect(more(page)).toBeFocused();
  await create.click();
  await addRule.click();
  expect(await actions(page)).toEqual([["reviewDelete", "group-3"], ["create"], ["addRule", "group-3"]]);

  await more(page).click();
  await expect(remove(page)).toBeVisible();
  await page.reload();
  await enter(page);
  await expect(remove(page)).toBeHidden();
  await expect(review).toHaveCount(0);
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
});

test("U21-N21 keeps the list and anchored action usable in both themes and at narrow widths", async ({ page }, testInfo) => {
  await page.goto(fixturePath);
  await enter(page);
  await more(page).click();
  await expect(remove(page)).toBeFocused();
  const [list, trigger, panel] = await Promise.all([
    page.getByRole("region", { name: "Security groups (4)" }).boundingBox(),
    more(page).boundingBox(),
    page.getByRole("group", { name: "More actions for web" }).boundingBox(),
  ]);
  expect(list.x).toBeCloseTo(80, -1);
  expect(list.y).toBeCloseTo(153, -1);
  expect(panel.y).toBeGreaterThanOrEqual(trigger.y + trigger.height);
  expect(panel.x + panel.width).toBeCloseTo(trigger.x + trigger.width, 0);

  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".n21 h1" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts).toEqual(expect.arrayContaining([
    expect.objectContaining({ familyName: expect.stringMatching(/^Inter/), isCustomFont: true }),
  ]));
  await cdp.detach();
  await page.screenshot({ path: testInfo.outputPath("U21-N21-light.png") });

  const background = () => remove(page).evaluate(element => globalThis.getComputedStyle(element.parentElement).backgroundColor);
  const light = await background();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(background).not.toBe(light);
  await page.screenshot({ path: testInfo.outputPath("U21-N21-dark.png") });
  await page.keyboard.press("Escape");
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 720 });
    await more(page).click();
    await expect(remove(page)).toBeFocused();
    const bounds = await remove(page).boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    if (width <= 768) expect(bounds.height).toBeGreaterThanOrEqual(44);
    if (width === 320) await page.screenshot({ path: testInfo.outputPath("U21-N21-narrow-dark.png") });
    await page.keyboard.press("Escape");
    await expect(more(page)).toBeFocused();
  }
});

test("U21-N21 follows the new project, group data and viewer commands", async ({ page }) => {
  await page.goto(`${fixturePath}?viewer`);
  await enter(page);
  const table = page.getByRole("table", { name: "Security groups (2)" });
  await expect(table).toContainText("weather-orb");
  await expect(table).toContainText("Unavailable");
  await expect(table).toContainText("metrics");
  await expect(table).toContainText("research-net");
  await expect(page.getByRole("button", { name: "Create group" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Rename|Add rule|More actions/ })).toHaveCount(0);
  await page.getByRole("button", { name: "View details for telemetry-from-the-remote-field-station" }).click();
  expect(await actions(page)).toEqual([["details", "group-5"]]);

  await table.getByRole("button", { name: "Name", exact: true }).click();
  await expect(table.getByRole("rowheader").first()).toHaveText("restricted");
  await expect(table.getByRole("columnheader", { name: "Name", exact: true })).toHaveAttribute("aria-sort", "ascending");
  await page.getByRole("button", { name: "Choose columns" }).press("Enter");
  await page.getByRole("checkbox", { name: "From preset" }).uncheck();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Choose columns" })).toBeFocused();
  await expect(table.getByRole("columnheader", { name: "From preset" })).toHaveCount(0);

  const filter = page.getByRole("searchbox", { name: "Filter groups" });
  await filter.fill("absent");
  await expect(page.getByText("No security groups match your filters.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(filter).toBeFocused();
  await chooseOption(page.getByRole("combobox", { name: "VPC", exact: true }), "vpc-2");
  await expect(page.getByRole("table", { name: "Security groups (1)" })).toContainText("weather-orb");
});
