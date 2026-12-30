// Exercises U21-N21 under the shared shell with a fixture-owned entry and review transition.
import { chooseOption } from "../choose-option.mjs";
import { readFile } from "node:fs/promises";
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
