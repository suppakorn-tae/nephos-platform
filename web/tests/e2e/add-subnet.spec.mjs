// Covers U19-N14 from its entry action in the test-only VPC detail owner.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../../", import.meta.url));
const origin = "http://n14.test";
const vpcId = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b20";
let assets;

test.beforeAll(async () => {
  const html = await readFile(join(web, "out/index.html"), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [join(web, "tests/fixtures/add-subnet.tsx")],
    bundle: true, jsx: "automatic", outdir: "/virtual-n14", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    featureCss: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

async function mount(page, query = "") {
  await page.route(origin + "/**", async route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || pathname.startsWith("/api/")) return route.abort();
    if (pathname.startsWith("/_next/static/")) return route.fulfill({ path: join(web, "out", pathname) });
    if (pathname.startsWith("/fonts/") || pathname === "/nephos.svg") {
      return route.fulfill({ path: join(web, "public", pathname) });
    }
    if (pathname === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === "/fixture.css") return route.fulfill({ contentType: "text/css", body: assets.featureCss });
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U19-N14 add subnet fixture</title>${assets.styles}
      <link rel="stylesheet" href="/fixture.css"><script defer src="/fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>` });
  });
  await page.goto(origin + "/project/vpcs/n14" + query);
}

const entry = page => page.getByRole("region", { name: /Subnets/ }).getByRole("button", { name: "Add subnet", exact: true });
const drawer = page => page.getByRole("dialog", { name: "Add subnet" });
const nameField = page => drawer(page).getByRole("textbox", { name: "Name", exact: true });
const rangeField = page => drawer(page).getByRole("textbox", { name: "Range", exact: true });
const submit = page => drawer(page).getByRole("button", { name: "Add subnet", exact: true });
const cancel = page => drawer(page).getByRole("button", { name: "Cancel", exact: true });
const close = page => drawer(page).getByRole("button", { name: "Close add subnet" });
const rejection = page => drawer(page).getByRole("alert").filter({ hasText: "overlaps" });

async function open(page) {
  await entry(page).focus();
  await page.keyboard.press("Enter");
  await expect(drawer(page)).toBeVisible();
  await expect(nameField(page)).toBeFocused();
}

test("U19-N14 opens from the entry with keyboard focus and returns it on every dismissal", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const writes = [];
  await page.exposeFunction("observeCreateSubnet", (id, draft) => { writes.push([id, draft]); return { status: 201 }; });
  await mount(page);
  await expect(entry(page)).toBeVisible();
  await open(page);
  await expect(drawer(page)).toHaveAccessibleName("Add subnet");
  await expect(nameField(page)).toHaveCSS("outline-style", "solid");
  await expect(drawer(page).locator(".add-subnet-vpc")).toContainText("train-net · 10.20.0.0/16");
  await expect(drawer(page).getByText("Use a range inside train-net that does not overlap another subnet.")).toBeVisible();
  await expect(nameField(page)).toHaveValue("subnet-20260731-1950");
  await expect(rangeField(page)).toHaveValue("10.20.3.0/24");
  expect(await drawer(page).boundingBox()).toEqual({ x: 920, y: 48, width: 520, height: 852 });

  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toBeFocused();

  await open(page);
  await close(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toBeFocused();

  await open(page);
  await cancel(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toBeFocused();
  expect(writes).toEqual([]);
});

test("U19-N14 submits the draft, keeps it safe on rejection and never resubmits on its own", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const writes = [];
  const outcomes = [{ status: 409, messages: ["10.20.5.0/24 overlaps train-a 10.20.1.0/24."] }, { status: 201 }];
  await page.exposeFunction("observeCreateSubnet", (id, draft) => { writes.push([id, draft]); return outcomes.shift() ?? { status: 201 }; });
  await mount(page);
  await open(page);
  await nameField(page).fill("subnet-10-20-5");
  await rangeField(page).fill("10.20.5.0/24");
  await submit(page).click();
  await expect.poll(() => writes).toEqual([[vpcId, { name: "subnet-10-20-5", cidr: "10.20.5.0/24" }]]);
  await expect(rejection(page)).toContainText("overlaps train-a");
  await expect(nameField(page)).toHaveValue("subnet-10-20-5");
  await expect(rangeField(page)).toHaveValue("10.20.5.0/24");
  await expect(drawer(page)).toBeVisible();
  expect(writes).toHaveLength(1);
  await submit(page).click();
  await expect(drawer(page)).toHaveCount(0);
  expect(writes).toHaveLength(2);
});

for (const [width, height, scheme] of [[1440, 900, "light"], [1440, 900, "dark"], [320, 640, "light"]]) {
  test("U19-N14 fits the " + width + "px viewport in " + scheme + " mode", async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await mount(page);
    await open(page);
    const dialog = drawer(page);
    await expect(dialog).toHaveCSS("background-color", scheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await expect(dialog).toHaveCSS("width", width === 320 ? "320px" : "520px");
    const box = await dialog.boundingBox();
    expect(box.x + box.width).toBe(width);
    if (width < 768) expect(box).toEqual({ x: 0, y: 0, width: 320, height: 640 });
    expect(await dialog.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(box.width);
    await expect(cancel(page)).toBeInViewport();
    await expect(submit(page)).toBeInViewport();
    if (width < 768) expect((await submit(page).boundingBox()).height).toBeGreaterThanOrEqual(44);
    if (scheme === "light") {
      await page.evaluate(() => globalThis.document.fonts.ready);
      const session = await page.context().newCDPSession(page);
      try {
        await session.send("DOM.enable");
        await session.send("CSS.enable");
        const { root } = await session.send("DOM.getDocument");
        for (const [selector, family] of [[".add-subnet-drawer h2", "Inter"], [".add-subnet-cidr", "IBM Plex Mono"]]) {
          const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
          const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
          expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
        }
      } finally {
        await session.detach();
      }
    }
    if (env.U19_N14_SCREENSHOTS) {
      await mkdir(env.U19_N14_SCREENSHOTS, { recursive: true });
      await page.screenshot({ path: join(env.U19_N14_SCREENSHOTS, "U19-N14-" + width + "-" + scheme + ".png"), fullPage: true });
    }
  });
}

test("U19-N14 follows alternate VPC data and stays closed without the entry permission", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const writes = [];
  await page.exposeFunction("observeCreateSubnet", (id, draft) => { writes.push([id, draft]); return { status: 201 }; });
  await mount(page, "?alternate");
  await open(page);
  await expect(drawer(page).locator(".add-subnet-vpc")).toContainText("edge-cache · 172.22.0.0/20");
  await expect(drawer(page).getByText("Use a range inside edge-cache that does not overlap another subnet.")).toBeVisible();
  await expect(nameField(page)).toHaveValue("edge-feeder");
  await expect(rangeField(page)).toHaveValue("172.22.4.0/22");
  await page.keyboard.press("Escape");

  await mount(page, "?viewer");
  await expect(page.getByRole("region", { name: /Subnets/ })).toBeVisible();
  await expect(entry(page)).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("U19-N14 starts closed after a reload and mutates nothing", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const writes = [];
  await page.exposeFunction("observeCreateSubnet", (id, draft) => { writes.push([id, draft]); return { status: 201 }; });
  await mount(page);
  await open(page);
  await page.reload();
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toBeVisible();
  expect(writes).toEqual([]);
});
