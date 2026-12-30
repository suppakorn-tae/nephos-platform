// Exercises the N26 drawer from its fixture owner in the exported dashboard theme.
import { chooseOption } from "../choose-option.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../../", import.meta.url));
const origin = "http://n26.test";
let assets;

test.beforeAll(async () => {
  const html = await readFile(join(web, "out/index.html"), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [join(web, "tests/fixtures/allocate-public-ip.tsx")],
    bundle: true, jsx: "automatic", outdir: "/virtual-n26", write: false,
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
      <title>U22-N26 fixture</title>${assets.styles}
      <link rel="stylesheet" href="/fixture.css"><script defer src="/fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>` });
  });
  await page.goto(origin + "/project/public-ips/" + query);
}

const entry = page => page.getByRole("button", { name: "Allocate pseudo public IP", exact: true });
const drawer = page => page.getByRole("dialog", { name: "Allocate pseudo public IP" });
const pool = page => drawer(page).getByRole("combobox", { name: "Pool" });
const attachment = page => drawer(page).getByRole("combobox", { name: "Attach to" });
const submit = page => drawer(page).getByRole("button", { name: "Allocate", exact: true });
const cancel = page => drawer(page).getByRole("button", { name: "Cancel", exact: true });

async function open(page) {
  await entry(page).focus();
  await page.keyboard.press("Enter");
  await expect(drawer(page)).toBeVisible();
  await expect(pool(page)).toBeFocused();
}

test("U22-N26 returns keyboard focus to the entry after Escape, Close and Cancel", async ({ page }) => {
  const writes = [];
  await page.exposeFunction("observeAllocation", draft => { writes.push(draft); return { ok: true }; });
  await mount(page);
  await open(page);
  await expect(pool(page)).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Tab");
  await expect(attachment(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toBeFocused();

  for (const action of ["Close allocation", "Cancel"]) {
    await open(page);
    await drawer(page).getByRole("button", { name: action, exact: true }).click();
    await expect(drawer(page)).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
  }
  expect(writes).toEqual([]);
});

test("U22-N26 emits the edited draft only on explicit submit and preserves it on rejection", async ({ page }) => {
  const writes = [];
  await page.exposeFunction("observeAllocation", draft => {
    writes.push(draft);
    return writes.length === 1 ? { ok: false, messages: ["The pool has no free addresses."] } : { ok: true };
  });
  await mount(page);
  await open(page);
  await chooseOption(pool(page), { label: "lab-lan" });
  await chooseOption(attachment(page), { label: "train-3" });
  expect(writes).toEqual([]);

  await submit(page).click();
  await expect(drawer(page).getByRole("alert").filter({ hasText: "The pool has no free addresses." })).toBeVisible();
  await expect(pool(page)).toHaveAttribute("data-value", "lab");
  await expect(attachment(page)).toHaveAttribute("data-value", "train");
  expect(writes).toEqual([{ pool_id: "lab", workload_id: "train" }]);

  await chooseOption(attachment(page), { label: "Leave unassigned" });
  await expect(attachment(page)).toHaveAttribute("data-value", "");
  expect(writes).toHaveLength(1);
  await submit(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toBeFocused();
  expect(writes).toEqual([{ pool_id: "lab", workload_id: "train" }, { pool_id: "lab" }]);
});

test("U22-N26 follows alternate scope and denies submission after the owner revokes access", async ({ page }) => {
  const writes = [];
  await page.exposeFunction("observeAllocation", draft => {
    writes.push(draft);
    return { ok: false, messages: ["Allocation permission changed."] };
  });
  await mount(page, "?alternate&revoke");
  await open(page);
  await expect(drawer(page).getByText("edge-cache", { exact: true })).toBeVisible();
  await expect(pool(page)).toHaveAttribute("data-value", "edge");
  await expect(attachment(page)).toHaveAttribute("data-value", "proxy");
  await pool(page).click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await expect(page.getByRole("option")).toHaveText(["Default pool", "edge-lan"]);
  await page.keyboard.press("Escape");
  await submit(page).click();
  await expect(drawer(page).getByRole("alert").filter({ hasText: "Allocation permission changed." })).toBeVisible();
  await expect(submit(page)).toBeDisabled();
  await submit(page).focus();
  await page.keyboard.press("Enter");
  expect(writes).toEqual([{ pool_id: "edge", workload_id: "proxy" }]);
  await cancel(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toHaveCount(0);
});

test("U22-N26 opens only on explicit entry and reload performs no mutation", async ({ page }) => {
  const writes = [];
  await page.exposeFunction("observeAllocation", draft => { writes.push(draft); return { ok: true }; });
  await mount(page, "?viewer");
  await expect(page.getByRole("region", { name: "Pseudo public IP list" })).toBeVisible();
  await expect(entry(page)).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);

  await page.goto(origin + "/project/public-ips/");
  await open(page);
  await chooseOption(pool(page), "lab");
  await page.reload();
  await expect(entry(page)).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);
  await open(page);
  await expect(pool(page)).toHaveAttribute("data-value", "home");
  expect(writes).toEqual([]);
});

for (const [width, height, colorScheme] of [[1440, 900, "light"], [1440, 900, "dark"], [320, 640, "light"]]) {
  test(`U22-N26 matches the drawer layout at ${width}px in ${colorScheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await mount(page);
    await open(page);
    const dialog = drawer(page);
    await expect(dialog).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await expect(dialog).toHaveAccessibleDescription(/counts against the project quota/);
    await expect(pool(page)).toHaveAttribute("data-value", "home");
    await expect(attachment(page)).toHaveAttribute("data-value", "");
    await expect(dialog.getByText("ml", { exact: true })).toBeVisible();
    await page.evaluate(async () => { await globalThis.document.fonts.ready; });

    if (width === 1440) {
      expect(await dialog.boundingBox()).toEqual({ x: 920, y: 48, width: 520, height: 852 });
      expect(await pool(page).boundingBox()).toEqual({ x: 945, y: 173, width: 471, height: 32 });
      expect(await attachment(page).boundingBox()).toEqual({ x: 945, y: 259, width: 471, height: 32 });
      const footer = dialog.locator("footer");
      expect(await footer.boundingBox()).toEqual({ x: 921, y: 841, width: 519, height: 59 });
      expect((await submit(page).boundingBox()).height).toBe(32);
      const session = await page.context().newCDPSession(page);
      try {
        await session.send("DOM.enable");
        await session.send("CSS.enable");
        const { root } = await session.send("DOM.getDocument");
        const { nodeId } = await session.send("DOM.querySelector", {
          nodeId: root.nodeId, selector: ".allocate-public-ip-drawer h2",
        });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBe(true);
      } finally {
        await session.detach();
      }
    } else {
      expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 640 });
      expect(await dialog.evaluate(element => element.scrollWidth)).toBe(320);
      expect((await pool(page).boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect((await submit(page).boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    await expect(cancel(page)).toBeInViewport();
    await expect(submit(page)).toBeInViewport();

    if (env.U22_N26_SCREENSHOTS) {
      await mkdir(env.U22_N26_SCREENSHOTS, { recursive: true });
      await page.screenshot({ path: join(env.U22_N26_SCREENSHOTS, `U22-N26-${width}-${colorScheme}.png`) });
    }
  });
}
