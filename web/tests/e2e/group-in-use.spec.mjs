import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const fixturePath = "/test-n25/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    stdin: {
      contents: `
        import { createRoot } from "react-dom/client";
        import { GroupInUseFixture } from "./tests/fixtures/group-in-use";
        createRoot(document.getElementById("fixture")).render(<GroupInUseFixture />);
      `,
      loader: "tsx", resolveDir: fileURLToPath(new URL("../../", import.meta.url)),
    },
    outdir: "test-n25", bundle: true, jsx: "automatic", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

test.beforeEach(async ({ page }) => {
  page.on("pageerror", error => { throw error; });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.route(`**${fixturePath}fixture.js`, route => route.fulfill({
    contentType: "text/javascript", body: assets.script,
  }));
  await page.route(`**${fixturePath}fixture.css`, route => route.fulfill({
    contentType: "text/css", body: assets.css,
  }));
  await page.route(url => url.pathname === fixturePath, route => route.fulfill({
    contentType: "text/html", body: `<!doctype html><html lang="en"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>N25 Group in use fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixturePath}fixture.css">
      <script defer src="${fixturePath}fixture.js"></script></head><body><div id="fixture"></div></body></html>`,
  }));
});

const drawer = page => page.getByRole("dialog", { name: "Group in use" });
const more = (page, group) => page.getByRole("button", { name: `More actions for ${group}`, exact: true });
const back = page => drawer(page).getByRole("button", { name: "Back to group details" });
const actions = page => page.evaluate(() => JSON.parse(globalThis.sessionStorage.getItem("n25Actions") ?? "[]"));

async function openDrawer(page, group = "web") {
  const remove = page.getByRole("button", { name: "Delete group", exact: true });
  await more(page, group).press("Enter");
  await expect(remove).toBeVisible();
  await expect(remove).toBeInViewport();
  await expect(remove).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(remove).toBeHidden();
  await expect(drawer(page).getByRole("heading", { name: "Group in use" })).toBeFocused();
}

test("N25 opens from Delete group, returns through the owner callback and preserves collection state", async ({ page }) => {
  const requests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  await page.goto(fixturePath);
  await expect(drawer(page)).toHaveCount(0);
  const filter = page.getByRole("searchbox", { name: "Filter groups" });
  await filter.fill("web");
  await openDrawer(page);
  expect(await actions(page)).toEqual([["reviewDelete", "group-3"]]);
  await expect(drawer(page)).toHaveAccessibleDescription(/Remove the group from both Orbs/);
  await expect(drawer(page).getByRole("alert")).toContainText("Attached Orbs block deletion");
  await expect(drawer(page).getByRole("button")).toHaveCount(3);
  for (const button of [
    drawer(page).getByRole("button", { name: "Close group in use" }),
    drawer(page).getByRole("button", { name: "Close", exact: true }),
    back(page),
  ]) {
    await page.keyboard.press("Tab");
    await expect(button).toBeFocused();
  }
  await page.keyboard.press("Enter");
  await expect(drawer(page)).toHaveCount(0);
  await expect(more(page, "web")).toBeFocused();
  await expect(filter).toHaveValue("web");
  expect(await actions(page)).toEqual([["reviewDelete", "group-3"], ["details", "group-3"]]);

  await openDrawer(page);
  const beforeReload = await actions(page);
  await page.reload();
  await expect(more(page, "web")).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);
  expect(await actions(page)).toEqual(beforeReload);
  expect(requests).toEqual([]);
});

test("N25 follows changed data and permissions and dismisses by Escape or Close", async ({ page }) => {
  const group = "telemetry-from-the-remote-field-station";
  await page.goto(`${fixturePath}?denied`);
  await openDrawer(page, group);
  await expect(drawer(page)).toContainText("research-net");
  await expect(drawer(page)).toContainText("request-9");
  const orbs = drawer(page).getByRole("listitem");
  await expect(orbs).toHaveCount(1);
  await expect(orbs).toContainText("weather-collector-at-the-north-field-station");
  await expect(back(page)).toBeDisabled();
  await expect(drawer(page).getByRole("alert")).toContainText("You no longer have access");
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
  await expect(more(page, group)).toBeFocused();
  await openDrawer(page, group);
  await drawer(page).getByRole("button", { name: "Close", exact: true }).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(more(page, group)).toBeFocused();
  expect(await actions(page)).toEqual([
    ["reviewDelete", "group-5"], ["close", "group-5"], ["reviewDelete", "group-5"], ["close", "group-5"],
  ]);

  await page.goto(`${fixturePath}?viewer`);
  await expect(page.getByRole("button", { name: group, exact: true })).toBeVisible();
  await expect(more(page, group)).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);
});

test("N25 matches the reference drawer geometry and stacks attachments at narrow widths", async ({ page }, testInfo) => {
  const capture = name => page.screenshot({
    path: env.U21_N25_SCREENSHOTS ? join(env.U21_N25_SCREENSHOTS, `N25-${name}.png`) : testInfo.outputPath(`N25-${name}.png`),
    animations: "disabled",
  });
  await page.goto(fixturePath);
  await openDrawer(page);
  const attachments = drawer(page).getByRole("group", { name: "Security group attachments" });
  const group = attachments.getByText("web", { exact: true });
  const orbs = attachments.getByRole("listitem");
  await expect(orbs).toHaveText(["Attached Orbweb-1", "Attached Orbdev-1"]);
  expect(await drawer(page).boundingBox()).toEqual({ x: 920, y: 48, width: 520, height: 852 });
  const [source, first, second] = await Promise.all([group.boundingBox(), orbs.first().boundingBox(), orbs.last().boundingBox()]);
  expect(first.x).toBeGreaterThan(source.x);
  expect(first.x).toBe(second.x);
  expect(first.height).toBeCloseTo(64, 0);
  expect(second.height).toBe(first.height);
  expect(first.y).toBeLessThan(source.y);
  expect(second.y).toBeGreaterThan(source.y);
  await expect(drawer(page)).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument");
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".group-in-use h2" });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBe(true);
  } finally {
    await cdp.detach();
  }
  await capture("light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(drawer(page)).toHaveCSS("background-color", "rgb(28, 30, 33)");
  await capture("dark");

  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 640 });
    const bounds = await drawer(page).boundingBox();
    expect(bounds.x + bounds.width).toBe(width);
    expect(await drawer(page).evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(bounds.width);
    await expect(drawer(page).getByRole("button", { name: "Close", exact: true })).toBeInViewport();
    await expect(back(page)).toBeInViewport();
  }
  expect(await drawer(page).boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 640 });
  const [narrowSource, narrowFirst, narrowSecond] = await Promise.all([
    group.boundingBox(), orbs.first().boundingBox(), orbs.last().boundingBox(),
  ]);
  expect(narrowFirst.y).toBeGreaterThan(narrowSource.y + narrowSource.height);
  expect(narrowSecond.y).toBeGreaterThan(narrowFirst.y + narrowFirst.height);
  await expect(orbs.last()).toBeInViewport({ ratio: 1 });
  await capture("320");
  await drawer(page).getByRole("button", { name: "Close group in use" }).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(more(page, "web")).toBeFocused();
});
