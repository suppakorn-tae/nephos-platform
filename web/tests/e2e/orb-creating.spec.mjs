// Exercises C11 from an accepted create, including keyboard navigation and read-only reload.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../../", import.meta.url));
const path = "/test-c11/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(join(web, "out/index.html"), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [join(web, "tests/fixtures/orb-creating.tsx")],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c11",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

const create = page => page.getByRole("button", { name: "Create Orb" });
const progress = page => page.getByRole("region", { name: "Progress" });
const serial = page => page.getByRole("region", { name: "Serial output" });

async function open(page, query = "") {
  const actions = [];
  const requests = [];
  await page.exposeFunction("observeCreating", (action, input) => actions.push([action, input]));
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
      <title>C11 Creating fixture</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css">
      <script defer src="${path}fixture.js"></script></head><body><div id="fixture"></div></body></html>` });
    return route.continue();
  });
  await page.goto(path + query);
  await expect(progress(page)).toHaveCount(0);
  await expect(create(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(progress(page)).toBeVisible();
  await expect(progress(page)).toContainText("No progress steps reported yet.");
  await page.evaluate(() => globalThis.deliverCreatingUpdate());
  await expect(progress(page).getByRole("list")).toBeVisible();
  return { actions, requests };
}

for (const [name, width, colorScheme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320", 320, "light"]]) {
  test(`C11 renders observed progress with the shared shell (${name})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { actions, requests } = await open(page);
    const heading = page.getByRole("heading", { name: "orb-20260731-1950" });
    await expect(heading).toBeFocused();
    await expect(page.getByRole("status")).toHaveText("Creating");
    await expect(page.getByRole("button", { name: "Connect" })).toBeDisabled();
    const more = page.getByRole("button", { name: "More actions for orb-20260731-1950" });
    const views = page.getByRole("navigation", { name: "Orb views" });
    await expect(views.getByText("Details")).toHaveAttribute("aria-current", "page");
    await expect(progress(page).getByRole("listitem")).toHaveText([
      /Placed on forge-1.*0:01/, /Linked clone of Ubuntu.*0:03/, /Pseudo public IP.*0:03/,
      /Booting and running cloud-init.*0:21/, /Recipes: Docker 27.3, Python 3.13/,
    ]);
    await expect(progress(page).locator('[aria-current="step"]')).toContainText("Booting");
    await expect(progress(page)).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await expect(serial(page).locator("pre")).toContainText("Installing docker-ce 27.3");
    const first = await progress(page).boundingBox();
    const second = await serial(page).boundingBox();
    if (width === 320) {
      expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
      expect(second.x).toBe(first.x);
    } else {
      expect(second.x).toBeGreaterThanOrEqual(first.x + first.width);
      expect(second.y).toBe(first.y);
    }
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    if (env.C11_EVIDENCE) {
      await mkdir(env.C11_EVIDENCE, { recursive: true });
      await page.evaluate(() => globalThis.document.fonts.ready);
      const devtools = await page.context().newCDPSession(page);
      await devtools.send("DOM.enable");
      await devtools.send("CSS.enable");
      const { root } = await devtools.send("DOM.getDocument");
      for (const [selector, family] of [[".orb-creating pre", "IBM Plex Mono"], [".orb-creating h1", "Inter"]]) {
        const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
      }
      await page.screenshot({ path: join(env.C11_EVIDENCE, `C11-${name}.png`), fullPage: true });
    }

    await page.keyboard.press("Tab");
    await expect(more).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(views.getByRole("button", { name: "Console" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(views.getByRole("button", { name: "Backups" })).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "View operation" })).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Open console" })).toBeFocused();
    await page.keyboard.press("Enter");
    await page.reload();
    await expect(heading).toBeFocused();
    await expect(serial(page).locator("pre")).toContainText("Installing docker-ce 27.3");
    await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("button", { name: "Orbs" }).press("Enter");
    await expect(create(page)).toBeFocused();
    await expect(progress(page)).toHaveCount(0);
    await expect.poll(() => actions).toEqual([
      ["createOrb", { project: "project-ml" }],
      ["backups", { project: "project-ml", orb: "orb-ml" }],
      ["getOperation", { operation: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01" }],
      ["openOrbConsole", { project: "project-ml", orb: "orb-ml", read_only: true }],
      ["orbs", { project: "project-ml" }],
    ]);
    expect(requests).toEqual([]);
  });
}

test("C11 keeps the failure reason and request ID visible with changed data and permissions", async ({ page }) => {
  const { actions, requests } = await open(page, "?denied");
  await expect(page.getByRole("heading", { name: "edge-proxy" })).toBeFocused();
  await expect(page.getByRole("status")).toHaveText("Creation failed");
  await expect(progress(page).getByRole("alert")).toContainText("The storage node disconnected before boot.");
  await expect(progress(page).getByRole("alert")).toContainText("c11-edge-request");
  await expect(progress(page).getByRole("listitem")).toHaveText(/Failed: Attach the Alpine root disk.*Storage node disconnected/);
  await expect(progress(page)).toContainText("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02");
  for (const name of ["More", "Backups", "Console", "Open console", "View operation"]) {
    await expect(page.getByRole("button", { name, exact: true })).toBeDisabled();
  }
  await expect(serial(page).locator("pre")).toHaveText("Serial output unavailable.");
  await expect.poll(() => actions).toEqual([["createOrb", { project: "project-edge" }]]);
  expect(requests).toEqual([]);
});
