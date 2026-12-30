// Covers U19-N13 from its row action in the active VPC collection.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../../", import.meta.url));
const origin = "http://n13.test";
let assets;

test.beforeAll(async () => {
  const html = await readFile(join(web, "out/index.html"), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [join(web, "tests/fixtures/vpc-actions.tsx")],
    bundle: true, jsx: "automatic", outdir: "/virtual-n13", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    featureCss: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

async function mount(page, alternate = false) {
  const requests = [];
  await page.route(`${origin}/**`, async route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname.startsWith("/_next/static/")) return route.fulfill({ path: join(web, "out", pathname) });
    if (pathname.startsWith("/fonts/") || pathname === "/nephos.svg") {
      return route.fulfill({ path: join(web, "public", pathname) });
    }
    if (pathname === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === "/fixture.css") return route.fulfill({ contentType: "text/css", body: assets.featureCss });
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>N13 VPC actions fixture</title>${assets.styles}
      <link rel="stylesheet" href="/fixture.css"><script defer src="/fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>` });
  });
  await page.goto(`${origin}/project/vpcs/${alternate ? "?alternate" : ""}`);
  return requests;
}

function reviews(page) {
  return page.evaluate(() => JSON.parse(globalThis.sessionStorage.getItem("n13-reviews") ?? "[]"));
}

async function capture(page, name) {
  if (env.U19_N13_SCREENSHOTS) {
    await page.screenshot({ path: join(env.U19_N13_SCREENSHOTS, `U19-N13-${name}.png`), fullPage: true });
  }
}

async function verifyFonts(page) {
  await page.evaluate(() => globalThis.document.fonts.ready);
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root } = await session.send("DOM.getDocument");
    for (const [selector, family] of [[".n1 h1", "Inter"], [".n1 td code", "IBM Plex Mono"]]) {
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
    }
  } finally {
    await session.detach();
  }
}

for (const theme of ["light", "dark"]) {
  test(`N13 opens at the selected row and returns keyboard focus in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const requests = await mount(page);
    const row = page.getByRole("row", { name: /train-net/ });
    const trigger = row.getByLabel("Actions for train-net");
    const review = row.getByRole("button", { name: "Delete VPC", exact: true });
    await expect(row.getByRole("button", { name: "View subnets for train-net" })).toBeVisible();
    await expect(row.getByRole("button", { name: "Rename train-net" })).toBeVisible();
    await expect(row.getByRole("button", { name: "Share train-net" })).toBeVisible();
    await expect(review).toBeHidden();
    await trigger.press("Enter");
    await expect(review).toBeVisible();
    await expect(trigger).toBeFocused();
    await expect.poll(() => page.evaluate(() => globalThis.sessionStorage.getItem("n13-opened")))
      .toBe("vpc-training");
    expect(await reviews(page)).toEqual([]);

    const popup = review.locator("..");
    const anchor = await trigger.boundingBox();
    const box = await popup.boundingBox();
    expect(box.width).toBe(220);
    expect(box.height).toBe(50);
    expect(box.y).toBe(anchor.y + anchor.height);
    expect(box.x + box.width).toBe(anchor.x + anchor.width);
    // The N13 reference places the open popup below train-net, over the following rows.
    expect(Math.abs(box.x - 1184)).toBeLessThan(20);
    expect(Math.abs(box.y - 362)).toBeLessThan(20);
    await expect(popup).toHaveCSS("background-color", theme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
    await expect(review).toHaveCSS("color", theme === "light" ? "rgb(201, 48, 44)" : "rgb(242, 139, 130)");
    if (theme === "light") await verifyFonts(page);
    await capture(page, theme);

    await page.keyboard.press("Tab");
    await expect(review).toBeFocused();
    await expect(review).toHaveCSS("outline-style", "solid");
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(review).toBeHidden();
    expect(await reviews(page)).toEqual([]);

    await trigger.press("Enter");
    await review.press("Enter");
    await expect(trigger).toBeFocused();
    await expect(review).toBeHidden();
    expect(await reviews(page)).toEqual(["vpc-training"]);

    await trigger.press("Enter");
    await page.reload();
    await expect(trigger).toBeVisible();
    await expect(review).toBeHidden();
    expect(await reviews(page)).toEqual(["vpc-training"]);
    expect(requests).toEqual([]);
  });
}

test("N13 follows different permissions and stays in the narrow viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.emulateMedia({ colorScheme: "dark" });
  const requests = await mount(page, true);
  const filter = page.getByRole("searchbox", { name: "Filter by name or range" });
  await expect(page.getByText("172.26.128.0/17")).toBeVisible();
  await expect(page.getByLabel(/Actions for/)).toHaveCount(1);
  await expect(page.getByLabel(/Actions for gateway/)).toHaveCount(0);
  const trigger = page.getByLabel("Actions for camera");
  const review = page.getByRole("button", { name: "Delete VPC", exact: true });
  await trigger.click();
  await expect(review).toBeVisible();
  const box = await review.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(320);
  await capture(page, "narrow-dark");

  await filter.click();
  await expect(review).toBeHidden();
  await expect(filter).toBeFocused();
  expect(await reviews(page)).toEqual([]);
  await filter.fill("camera");
  await trigger.press("Enter");
  await review.press("Enter");
  await expect(filter).toHaveValue("camera");
  expect(await reviews(page)).toEqual(["vpc-camera"]);
  expect(requests).toEqual([]);
});
