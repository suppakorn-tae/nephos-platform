import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../../", import.meta.url));
const origin = "http://n16.test";
let files;

test.beforeAll(async () => {
  const html = await readFile(join(web, "out/index.html"), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g).join("");
  const { outputFiles } = await build({
    entryPoints: [join(web, "tests/fixtures/subnet-in-use.tsx")],
    bundle: true, jsx: "automatic", outdir: "/virtual-n16", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  files = {
    "/fixture.js": { contentType: "text/javascript", body: outputFiles.find(file => file.path.endsWith(".js")).text },
    "/fixture.css": { contentType: "text/css", body: outputFiles.find(file => file.path.endsWith(".css")).text },
    "/": { contentType: "text/html", body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">${styles}
      <link rel="stylesheet" href="/fixture.css"><style>
      .n16-fixture { padding-inline-start: clamp(1rem, 5.55vw, 5rem); }
      .n16-fixture nav { color: var(--text-secondary); }
      .n16-fixture h1 { font-size: var(--type-dialog-title); margin-block: .5rem; }
      .n16-fixture nav[aria-label="VPC sections"] {
        display: flex; flex-wrap: wrap; gap: var(--gutter); margin-block: var(--panel-padding) 1rem;
        border-block-end: 1px solid var(--line); padding-block-end: .625rem;
      }
      .n16-fixture [aria-current="page"] { color: var(--accent-text); font-weight: 600; }
      .n16-fixture section { border: 1px solid var(--line); border-radius: var(--panel-radius); background: var(--surface); }
      .n16-fixture section h2 { padding: 1rem; font-size: var(--type-body); }
      .n16-fixture-table { overflow-x: auto; }
      .n16-fixture table { width: 100%; text-align: start; border-collapse: collapse; }
      .n16-fixture th, .n16-fixture td { border-block-start: 1px solid var(--line); text-align: start; padding: .375rem 1rem; }
      </style><script defer src="/fixture.js"></script></head><body><div id="fixture"></div></body></html>` },
  };
});

async function mount(page, query = "") {
  const calls = { attempts: [], details: [], writes: [] };
  await page.exposeFunction("observeDeleteSubnet", id => {
    calls.attempts.push(id);
    return { status: 409, code: "RESOURCE_IN_USE" };
  });
  await page.exposeFunction("observeSubnetDetails", id => calls.details.push(id));
  await page.route(origin + "/**", async route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (!["GET", "HEAD"].includes(request.method())) {
      calls.writes.push(request.method());
      return route.abort();
    }
    if (pathname.startsWith("/_next/static/")) return route.fulfill({ path: join(web, "out", pathname) });
    if (pathname.startsWith("/fonts/") || pathname === "/nephos.svg") {
      return route.fulfill({ path: join(web, "public", pathname) });
    }
    if (Object.hasOwn(files, pathname)) return route.fulfill(files[pathname]);
    return route.abort();
  });
  await page.goto(origin + "/" + query);
  return calls;
}

const entry = (page, name) => page.getByRole("button", { name: `Delete subnet ${name}`, exact: true });
const drawer = page => page.getByRole("dialog", { name: "Subnet in use" });
const recovery = dialog => dialog.getByRole("button", { name: "Back to subnet details" });

async function open(page, name) {
  await entry(page, name).focus();
  await page.keyboard.press("Enter");
  const dialog = drawer(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Subnet in use" })).toBeFocused();
  return dialog;
}

test("N16 opens from the selected subnet and restores focus on exit without retrying", async ({ page }) => {
  const calls = await mount(page);
  const id = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b21";
  const dialog = await open(page, "train-a");
  await expect(dialog).toHaveAccessibleDescription("Remove the resources using this subnet before deleting it.");
  await expect(dialog.locator("code")).toHaveText("10.20.1.0/24");
  await expect(dialog.getByRole("alert")).toContainText("Attached Orbs block deletion");
  await expect(dialog.getByRole("group", { name: "Subnet workload dependency" })).toContainText("2 Orbs");

  for (const name of ["Close subnet in use", "Close", "Back to subnet details"]) {
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name, exact: true })).toBeFocused();
  }
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Subnet details · train-a" })).toBeFocused();

  await open(page, "train-a");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(entry(page, "train-a")).toBeFocused();

  await open(page, "train-a");
  await dialog.getByRole("button", { name: "Close subnet in use" }).click();
  await expect(entry(page, "train-a")).toBeFocused();

  await open(page, "train-a");
  await page.reload();
  await expect(entry(page, "train-a")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(calls).toEqual({ attempts: [id, id, id, id], details: [id], writes: [] });
});

test("N16 follows alternate inputs and the owner's entry and recovery permissions", async ({ page }) => {
  const calls = await mount(page, "?alternate&viewer");
  await expect(page.getByRole("row", { name: /research-edge-west/ })).toBeVisible();
  await expect(entry(page, "research-edge-west")).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);

  await page.goto(origin + "/?alternate&details-denied");
  const dialog = await open(page, "research-edge-west");
  await expect(dialog.locator("code")).toHaveText("172.22.4.0/22");
  await expect(dialog.getByRole("alert")).toContainText("An attached Orb blocks deletion");
  await expect(dialog.getByRole("group", { name: "Subnet workload dependency" })).toContainText("research-edge-west");
  await expect(dialog.getByRole("group", { name: "Subnet workload dependency" })).toContainText("1 Orb");
  await expect(recovery(dialog)).toBeDisabled();
  await recovery(dialog).focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(entry(page, "research-edge-west")).toBeFocused();
  expect(calls).toEqual({ attempts: ["0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b32"], details: [], writes: [] });
});

test("N16 follows the reference drawer geometry, shared fonts and responsive themes", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await mount(page);
  const dialog = await open(page, "train-a");
  expect(await dialog.boundingBox()).toEqual({ x: 920, y: 48, width: 520, height: 852 });
  const dependency = dialog.getByRole("group", { name: "Subnet workload dependency" });
  const cards = dependency.locator(":scope > div");
  expect((await cards.first().boundingBox()).y).toBe((await cards.last().boundingBox()).y);

  await page.evaluate(() => globalThis.document.fonts.ready);
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root } = await session.send("DOM.getDocument");
    for (const [selector, familyName] of [[".subnet-in-use h2", "Inter"], [".subnet-in-use-fields code", "IBM Plex Mono"]]) {
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.familyName.startsWith(familyName) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
    }
  } finally {
    await session.detach();
  }

  async function capture(name) {
    if (env.U19_N16_SCREENSHOTS) {
      await mkdir(env.U19_N16_SCREENSHOTS, { recursive: true });
      await page.screenshot({ path: join(env.U19_N16_SCREENSHOTS, `${name}.png`), animations: "disabled" });
    }
  }

  await expect(dialog).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await capture("1440-light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(dialog).toHaveCSS("background-color", "rgb(28, 30, 33)");
  await capture("1440-dark");

  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 640 });
    const bounds = await dialog.boundingBox();
    expect(bounds).toEqual(width < 768 ? { x: 0, y: 0, width, height: 640 }
      : { x: width - 520, y: 48, width: 520, height: 592 });
    const body = dialog.locator(".subnet-in-use-body");
    expect(await body.evaluate(node => node.scrollWidth)).toBeLessThanOrEqual((await body.boundingBox()).width);
    await expect(recovery(dialog)).toBeInViewport();
    await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeInViewport();
  }
  expect((await cards.last().boundingBox()).y).toBeGreaterThan((await cards.first().boundingBox()).y);
  await capture("320-dark");
});
