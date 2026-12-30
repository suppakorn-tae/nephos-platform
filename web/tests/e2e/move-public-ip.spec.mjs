// Exercises the N27 drawer from its fixture owner in the exported dashboard theme.
import { chooseOption } from "../choose-option.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../../", import.meta.url));
const origin = "http://n27.test";
let assets;

test.beforeAll(async () => {
  const html = await readFile(join(web, "out/index.html"), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [join(web, "tests/fixtures/move-public-ip.tsx")],
    bundle: true, jsx: "automatic", outdir: "/virtual-n27", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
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
    if (pathname === "/fixture.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U22-N27 fixture</title>${assets.styles}
      <link rel="stylesheet" href="/fixture.css"><script defer src="/fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>` });
  });
  await page.goto(origin + "/project/public-ips/" + query);
}

const entry = (page, address = "10.10.40.113") => page.getByRole("button", { name: `Move ${address}`, exact: true });
const drawer = page => page.getByRole("dialog", { name: "Move pseudo public IP" });
const destination = page => drawer(page).getByRole("combobox", { name: "New Orb" });
const submit = page => drawer(page).getByRole("button", { name: "Move address", exact: true });
const cancel = page => drawer(page).getByRole("button", { name: "Cancel", exact: true });

async function open(page, address) {
  await entry(page, address).focus();
  await page.keyboard.press("Enter");
  await expect(drawer(page)).toBeVisible();
  await expect(destination(page)).toBeFocused();
}

test("N27 opens from the address row and restores focus on exit and reload", async ({ page }) => {
  const writes = [];
  const networkWrites = [];
  page.on("request", request => {
    if (request.method() !== "GET") networkWrites.push(request.method());
  });
  await page.exposeFunction("observeMove", intent => { writes.push(intent); return { ok: true }; });
  await mount(page);
  await open(page);
  await expect(destination(page)).toHaveCSS("outline-style", "solid");
  await expect(submit(page)).toBeDisabled();
  await page.keyboard.press("Tab");
  await expect(cancel(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toBeFocused();

  for (const action of ["Close move address", "Cancel"]) {
    await open(page);
    await drawer(page).getByRole("button", { name: action, exact: true }).click();
    await expect(drawer(page)).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
  }

  await open(page);
  await chooseOption(destination(page), { label: "scratch-2 · hestia" });
  await expect(submit(page)).toBeEnabled();
  await page.reload();
  await expect(entry(page)).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);
  await open(page);
  await expect(destination(page)).toHaveText("Select an Orb");
  await expect(submit(page)).toBeDisabled();
  expect(writes).toEqual([]);
  expect(networkWrites).toEqual([]);
});

test("N27 sends the selected workload explicitly and preserves the draft on failure", async ({ page }) => {
  const writes = [];
  await page.exposeFunction("observeMove", intent => {
    writes.push(intent);
    return writes.length === 1
      ? { ok: false, messages: ["The destination is no longer available."] }
      : { ok: true, etag: '"web-2"' };
  });
  await mount(page);
  await open(page);
  await page.keyboard.press("ArrowDown");
  const options = page.getByRole("listbox");
  await expect(options).toBeVisible();
  await expect(options.getByRole("option")).toHaveText(["Select an Orb", "scratch-2 · hestia", "cache-4 · forge-1"]);
  await page.keyboard.press("Escape");
  await expect(destination(page)).toBeFocused();
  await chooseOption(destination(page), { label: "scratch-2 · hestia" });
  const preview = drawer(page).getByRole("region", { name: "Move 10.10.40.113" });
  await expect(preview).toContainText("web-1");
  await expect(preview).toContainText("scratch-2");
  expect(writes).toEqual([]);

  await submit(page).click();
  await expect(drawer(page).getByRole("alert")).toHaveText("The destination is no longer available.");
  await expect(destination(page)).toHaveText("scratch-2 · hestia");
  await expect(preview).toContainText("scratch-2");
  await chooseOption(destination(page), { label: "cache-4 · forge-1" });
  await expect(preview).toContainText("cache-4");
  await submit(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toBeFocused();
  await expect(page.getByRole("row").filter({ has: entry(page) }).getByText("cache-4")).toBeVisible();
  expect(writes).toEqual(["orb-scratch", "orb-cache"].map(workload_id => ({
    projectId: "project-ml", publicIpId: "allocation-web", ifMatch: '"web-1"', body: { workload_id },
  })));
});

test("N27 follows alternate scope and stops submission when access is revoked", async ({ page }) => {
  const writes = [];
  await page.exposeFunction("observeMove", intent => {
    writes.push(intent);
    return { ok: false, messages: ["Move permission changed."] };
  });
  const address = "192.0.2.40";
  await mount(page, "?alternate&viewer");
  await expect(page.getByRole("cell", { name: address })).toBeVisible();
  await expect(entry(page, address)).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);

  await page.goto(origin + "/project/public-ips/?alternate&revoke");
  await open(page, address);
  await expect(drawer(page)).toContainText("edge-proxy · relay");
  await chooseOption(destination(page), { label: "edge-backup · bridge" });
  await submit(page).click();
  await expect(drawer(page).getByRole("alert")).toHaveText("Move permission changed.");
  await expect(destination(page)).toBeDisabled();
  await expect(destination(page)).toHaveText("edge-backup · bridge");
  await expect(submit(page)).toBeDisabled();
  await submit(page).focus();
  await page.keyboard.press("Enter");
  await cancel(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page, address)).toHaveCount(0);
  expect(writes).toEqual([{
    projectId: "project-edge", publicIpId: "allocation-proxy", ifMatch: '"proxy-7"', body: { workload_id: "orb-backup" },
  }]);
});

async function expectReferenceFonts(page) {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root } = await session.send("DOM.getDocument");
    for (const [selector, family] of [
      [".move-public-ip-drawer h2", "Inter"], [".move-public-ip-context code", "IBM Plex Mono"],
    ]) {
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
    }
  } finally {
    await session.detach();
  }
}

const layouts = [
  [1440, 900, "light", true], [1440, 900, "dark", true],
  [1024, 768, "light"], [768, 900, "light"],
  [390, 700, "light"], [320, 640, "light", true],
];
for (const [width, height, colorScheme, capture] of layouts) {
  test(`N27 matches the comparison layout at ${width}px in ${colorScheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await mount(page);
    await open(page);
    await chooseOption(destination(page), { label: "scratch-2 · hestia" });
    const dialog = drawer(page);
    const preview = dialog.getByRole("region", { name: "Move 10.10.40.113" });
    await expect(dialog).toHaveAccessibleDescription("Existing connections to web-1 can drop when the mapping changes.");
    await expect(dialog).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await expect(preview).toBeInViewport();
    await expect(cancel(page)).toBeInViewport();
    await expect(submit(page)).toBeInViewport();
    await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));

    const current = await preview.getByText("web-1", { exact: true }).boundingBox();
    const next = await preview.getByText("scratch-2", { exact: true }).boundingBox();
    if (width === 1440) {
      expect(await dialog.boundingBox()).toEqual({ x: 920, y: 48, width: 520, height: 852 });
      const picker = await destination(page).boundingBox();
      expect(picker).toMatchObject({ x: 945, width: 471, height: 32 });
      expect(Math.abs(picker.y - 258)).toBeLessThanOrEqual(6);
      expect(Math.abs(current.y - 475)).toBeLessThanOrEqual(8);
      expect(current.y).toBe(next.y);
      expect(next.x).toBeGreaterThan(current.x);
      expect((await dialog.locator("footer").boundingBox()).y).toBe(841);
      await expectReferenceFonts(page);
    } else if (width >= 768) {
      expect(await dialog.boundingBox()).toEqual({ x: width - 520, y: 48, width: 520, height: height - 48 });
      expect(current.y).toBe(next.y);
      expect(next.x).toBeGreaterThan(current.x);
    } else {
      expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width, height });
      expect(await dialog.evaluate(element => element.scrollWidth)).toBe(width);
      expect(next.y).toBeGreaterThan(current.y);
      expect((await destination(page).boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect((await submit(page).boundingBox()).height).toBeGreaterThanOrEqual(44);
    }

    if (capture && env.U22_N27_SCREENSHOTS) {
      await mkdir(env.U22_N27_SCREENSHOTS, { recursive: true });
      await page.screenshot({ path: join(env.U22_N27_SCREENSHOTS, `U22-N27-${width}-${colorScheme}.png`) });
    }
  });
}
