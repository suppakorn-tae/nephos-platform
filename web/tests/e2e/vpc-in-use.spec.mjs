import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const fixturePath = "/test-n18/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/vpc-in-use.tsx", import.meta.url))],
    outdir: "test-n18", bundle: true, jsx: "automatic", write: false,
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
      <title>N18 VPC in use fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixturePath}fixture.css">
      <script defer src="${fixturePath}fixture.js"></script></head><body><div id="fixture"></div></body></html>`,
  }));
});

const dialog = page => page.getByRole("dialog", { name: "VPC in use" });
const action = (page, name) => page.getByRole("button", { name: `Actions for ${name}`, exact: true });
const back = page => dialog(page).getByRole("button", { name: "Back to VPC details" });
const recorded = (page, key) => page.evaluate(key => globalThis.sessionStorage.getItem(key), key);

async function openDrawer(page, name) {
  await action(page, name).press("Enter");
  await page.keyboard.press("Tab");
  const review = page.getByRole("button", { name: "Delete VPC", exact: true });
  await expect(review).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog(page).getByRole("heading", { name: "VPC in use" })).toBeFocused();
}

async function capture(page, name) {
  if (env.U19_N18_SCREENSHOTS) {
    await page.screenshot({ path: join(env.U19_N18_SCREENSHOTS, `N18-${name}.png`), animations: "disabled" });
  }
}

async function verifyFonts(page) {
  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument");
    for (const [selector, family] of [[".vpc-in-use h2", "Inter"], [".n1 td code", "IBM Plex Mono"]]) {
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
    }
  } finally {
    await cdp.detach();
  }
}

test("N18 opens from the collection and matches the reference drawer in both themes", async ({ page }) => {
  const requests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  await page.goto(fixturePath);
  await expect(dialog(page)).toHaveCount(0);
  await openDrawer(page, "train-net");
  expect(await recorded(page, "n18-reviewed")).toBe('["vpc-training"]');
  const drawer = dialog(page);
  const icon = drawer.getByRole("button", { name: "Close VPC in use" });
  const close = drawer.getByRole("button", { name: "Close", exact: true });
  await expect(drawer.getByRole("button")).toHaveCount(3);
  await expect(drawer.getByText("Delete VPC", { exact: true })).toBeVisible();
  await expect(drawer.getByRole("alert")).toContainText("Resources block deletion");
  await expect(drawer).toHaveAccessibleDescription(/Move or remove the workloads/);
  const relationships = drawer.getByRole("group", { name: "VPC relationships" });
  const network = relationships.getByText("train-net");
  const subnets = relationships.getByText("2 subnets");
  const sharing = relationships.getByText("course-sen201");
  expect(await drawer.boundingBox()).toEqual({ x: 920, y: 48, width: 520, height: 852 });
  const networkBox = await network.boundingBox();
  const subnetBox = await subnets.boundingBox();
  const sharingBox = await sharing.boundingBox();
  expect(subnetBox.x).toBeGreaterThan(networkBox.x);
  expect(subnetBox.y).toBeLessThan(networkBox.y);
  expect(sharingBox.y).toBeGreaterThan(networkBox.y);
  await expect(drawer).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await verifyFonts(page);
  await capture(page, "light");

  await page.emulateMedia({ colorScheme: "dark" });
  await expect(drawer).toHaveCSS("background-color", "rgb(28, 30, 33)");
  await capture(page, "dark");
  for (const control of [icon, close, back(page)]) {
    await page.keyboard.press("Tab");
    await expect(control).toBeFocused();
  }

  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 640 });
    const bounds = await drawer.boundingBox();
    expect(bounds.x + bounds.width).toBe(width);
    expect(await drawer.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(bounds.width);
    await expect(close).toBeInViewport();
    await expect(back(page)).toBeInViewport();
  }
  expect(await drawer.boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 640 });
  expect((await subnets.boundingBox()).y).toBeGreaterThan((await network.boundingBox()).y);
  await expect(sharing).toBeInViewport();
  await capture(page, "320");
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(action(page, "train-net")).toBeFocused();

  await openDrawer(page, "train-net");
  await page.reload();
  await expect(action(page, "train-net")).toBeVisible();
  await expect(drawer).toHaveCount(0);
  expect(await recorded(page, "n18-reviewed")).toBe('["vpc-training","vpc-training"]');
  expect(await recorded(page, "n18-details")).toBeNull();
  expect(requests).toEqual([]);
});

test("N18 follows changed VPC data and owner-supplied permissions", async ({ page }) => {
  await page.goto(`${fixturePath}?alternate&viewer`);
  await expect(page.getByText("camera-ingest", { exact: true })).toBeVisible();
  await expect(action(page, "camera-ingest")).toHaveCount(0);
  expect(await recorded(page, "n18-reviewed")).toBeNull();

  await page.goto(`${fixturePath}?alternate&lost-details`);
  const filter = page.getByRole("searchbox", { name: "Filter by name or range" });
  await filter.fill("camera");
  await openDrawer(page, "camera-ingest");
  await expect(back(page)).toBeDisabled();
  await expect(dialog(page).getByRole("alert")).toContainText("You no longer have access to this VPC’s details.");
  await expect(dialog(page).getByRole("alert")).toContainText("req-n18-alternate");
  const relationships = dialog(page).getByRole("group", { name: "VPC relationships" });
  await expect(relationships).toContainText("1 subnet");
  await expect(relationships).toContainText("research-systems-consumer-west, qa");
  await dialog(page).getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(action(page, "camera-ingest")).toBeFocused();
  await expect(filter).toHaveValue("camera");
  expect(await recorded(page, "n18-details")).toBeNull();

  await page.goto(`${fixturePath}?alternate`);
  await openDrawer(page, "camera-ingest");
  await back(page).press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "camera-ingest details" })).toBeFocused();
  expect(await recorded(page, "n18-details")).toBe("vpc-camera");
});
