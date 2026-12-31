// Verifies U19-N3 from its N1 row action with real keyboard and export styles.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../../", import.meta.url));
const origin = "http://n3.test";
let assets;

test.beforeAll(async () => {
  const html = await readFile(join(web, "out/index.html"), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    stdin: {
      contents: `import { createRoot } from "react-dom/client";
        import { VpcSubnetsFixture } from "./tests/fixtures/vpc-subnets";
        createRoot(document.getElementById("fixture")).render(<VpcSubnetsFixture />);`,
      loader: "tsx", resolveDir: web,
    },
    bundle: true, jsx: "automatic", outdir: "/virtual-n3", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

async function enter(page, scenario = "reference") {
  const intents = [];
  const requests = [];
  await page.exposeFunction("n3Intent", intent => { intents.push(intent); });
  await page.addInitScript(value => { globalThis.n3Scenario = value; }, scenario);
  await page.route(`${origin}/**`, async route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname.startsWith("/_next/static/")) return route.fulfill({ path: join(web, "out", pathname) });
    if (pathname.startsWith("/fonts/") || pathname === "/nephos.svg") return route.fulfill({ path: join(web, "public", pathname) });
    if (pathname === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === "/fixture.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>N3 VPC subnets fixture</title>${assets.styles}
      <link rel="stylesheet" href="/fixture.css"><script defer src="/fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>` });
  });
  await page.goto(`${origin}/project/vpcs/`);
  const name = scenario === "viewer" ? "camera" : "train-net";
  const entry = page.getByRole("button", { name: `View subnets for ${name}` });
  await entry.press("Enter");
  await expect(page.getByRole("heading", { name, level: 1 })).toBeFocused();
  return { entry, intents, requests };
}

async function capture(page, name) {
  if (env.U19_N3_SCREENSHOTS) {
    await page.screenshot({ path: join(env.U19_N3_SCREENSHOTS, `U19-N3-${name}.png`), fullPage: true });
  }
}

async function verifyFonts(page) {
  await page.evaluate(() => globalThis.document.fonts.ready);
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root } = await session.send("DOM.getDocument");
    for (const [selector, family] of [[".n3 h1", "Inter"], [".n3 td code", "IBM Plex Mono"]]) {
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
    }
  } finally {
    await session.detach();
  }
}

for (const theme of ["light", "dark"]) {
  test(`N3 follows the reference layout and emits only explicit intents in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { entry, intents, requests } = await enter(page);
    const panel = page.getByRole("region", { name: "Subnets (2)" });
    const sections = page.getByRole("navigation", { name: "VPC sections" });
    await expect(sections.getByText("Subnets")).toHaveAttribute("aria-current", "page");
    for (const name of ["Sharing", "Security groups", "Virtual IPs", "Activity"]) {
      await expect(sections.getByRole("button", { name })).toBeVisible();
    }
    const share = page.getByRole("button", { name: "Share", exact: true });
    const more = page.getByRole("button", { name: "More" });
    const add = panel.getByRole("button", { name: "Add subnet" });
    const rename = panel.getByRole("button", { name: "Rename train-a" });
    const review = panel.getByRole("button", { name: "Delete train-b" });
    for (const control of [share, more, add, rename, review]) await expect(control).toBeVisible();
    await expect(panel.getByText("245 of 251 free")).toBeVisible();
    await expect(panel.getByText("10.20.2.1")).toBeVisible();
    await expect(panel.getByText("On", { exact: true })).toBeVisible();
    await expect(panel.getByText("Off", { exact: true })).toBeVisible();
    await expect(panel).toHaveCSS("background-color", theme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
    const box = await panel.boundingBox();
    expect(Math.abs(box.x - 80)).toBeLessThanOrEqual(4);
    expect(Math.abs(box.y - 209)).toBeLessThanOrEqual(12);
    expect(Math.abs(box.width - 1336)).toBeLessThanOrEqual(8);
    expect(Math.abs(box.height - 169)).toBeLessThanOrEqual(8);

    await page.keyboard.press("Tab");
    await expect(share).toBeFocused();
    await expect(share).toHaveCSS("outline-style", "solid");
    if (theme === "light") await verifyFonts(page);
    await page.getByText(/Owner project ml/).click();
    await capture(page, theme);

    await more.press("Enter");
    const renameVpc = page.getByRole("menuitem", { name: "Rename VPC" });
    await expect(renameVpc).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(more).toBeFocused();
    await more.press("Enter");
    await renameVpc.press("Enter");
    await add.press("Enter");
    await rename.press("Enter");
    await review.press("Enter");
    await sections.getByRole("button", { name: "Activity" }).press("Enter");
    await share.press("Enter");
    const expected = [
      ["open", "vpc-training"], ["rename-vpc", "vpc-training"], ["add-subnet", "vpc-training"],
      ["rename-subnet", "vpc-training", "subnet-train-a"], ["review-subnet-delete", "vpc-training", "subnet-train-b"],
      ["activity", "vpc-training"], ["share", "vpc-training"],
    ];
    await expect.poll(() => intents).toEqual(expected);
    await panel.getByRole("button", { name: "Sort subnets by name" }).click();
    await expect(panel.getByRole("columnheader", { name: "Sort subnets by name" })).toHaveAttribute("aria-sort", "descending");
    await expect(panel.getByRole("rowheader").first()).toHaveText("train-b");

    await page.reload();
    await expect(panel).toBeVisible();
    await expect.poll(() => intents).toEqual(expected);

    await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("button", { name: "VPCs" }).press("Enter");
    await expect(entry).toBeFocused();
    await expect(panel).toHaveCount(0);
    await expect.poll(() => intents).toEqual([...expected, ["back", "vpc-training"]]);
    expect(requests).toEqual([]);
  });
}

test("N3 keeps values and row actions within phone, tablet and compact desktop viewports", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  const { requests } = await enter(page);
  const action = page.getByRole("button", { name: "Delete train-b" });
  const box = await action.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(320);
  await capture(page, "320");
  for (const width of [390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.reload();
    await expect(action).toBeVisible();
    const bounds = await action.boundingBox();
    expect(bounds.height).toBeGreaterThanOrEqual(width < 1024 ? 44 : 32);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
  }
  expect(requests).toEqual([]);
});

test("N3 shows different values and hides write intents for a viewer", async ({ page }) => {
  const { intents, requests } = await enter(page, "viewer");
  const panel = page.getByRole("region", { name: "Subnets (2)" });
  await expect(page.getByText("172.26.128.0/17")).toBeVisible();
  await expect(panel.getByText("172.26.132.0/27")).toBeVisible();
  await expect(panel.getByText("0 of 27 free")).toBeVisible();
  await expect(panel.getByText("Unavailable", { exact: true })).toHaveCount(4);
  await expect(page.getByRole("button", { name: /^(Share|More|Add subnet|Rename |Delete )/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Activity" }).press("Enter");
  await expect.poll(() => intents).toEqual([["open", "vpc-camera"], ["activity", "vpc-camera"]]);
  expect(requests).toEqual([]);
});

test("N3 retains the VPC during a subnet read failure and retries the selected scope", async ({ page }) => {
  const { intents, requests } = await enter(page, "retry");
  await expect(page.getByText("Couldn’t load subnets")).toBeVisible();
  await expect(page.getByText("test-req-n3")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add subnet" })).toHaveCount(0);
  await page.getByRole("button", { name: "Retry" }).press("Enter");
  await expect(page.getByRole("heading", { name: "train-net" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Subnets (2)" })).toBeVisible();
  await expect.poll(() => intents).toEqual([["open", "vpc-training"], ["retry", "vpc-training"]]);
  expect(requests).toEqual([]);
});
