// Exercises N15 as the result of submitting N14 in the same VPC drawer.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../../", import.meta.url));
const origin = "http://n15.test";
let fixture;

test.beforeAll(async () => {
  const html = await readFile(join(web, "out/index.html"), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g).join("");
  const { outputFiles } = await build({
    entryPoints: [join(web, "tests/fixtures/add-subnet.tsx")],
    bundle: true, jsx: "automatic", outdir: "/virtual-n15", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  fixture = {
    "/fixture.js": outputFiles.find(file => file.path.endsWith(".js")).text,
    "/fixture.css": outputFiles.find(file => file.path.endsWith(".css")).text,
    "/": `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Subnet range conflict fixture</title>${styles}
      <link rel="stylesheet" href="/fixture.css"><script defer src="/fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>`,
  };
});

async function mount(page, { alternate = false, canEditRange = true } = {}) {
  const writes = [];
  await page.exposeFunction("observeCreateSubnet", (id, draft) => {
    writes.push({ id, draft });
    return { status: 409, canEditRange, subnet: alternate
      ? { name: "edge-a", cidr: "172.22.4.0/22" } : { name: "train-a", cidr: "10.20.1.0/24" } };
  });
  await page.route(origin + "/**", async route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || pathname.startsWith("/api/")) return route.abort();
    if (pathname.startsWith("/_next/static/")) return route.fulfill({ path: join(web, "out", pathname) });
    if (pathname.startsWith("/fonts/") || pathname === "/nephos.svg") {
      return route.fulfill({ path: join(web, "public", pathname) });
    }
    const contentType = { "/fixture.js": "text/javascript", "/fixture.css": "text/css", "/": "text/html" };
    if (Object.hasOwn(fixture, pathname)) return route.fulfill({ contentType: contentType[pathname], body: fixture[pathname] });
    return route.abort();
  });
  await page.goto(origin + "/?conflict" + (alternate ? "&alternate" : ""));
  return writes;
}

const entry = page => page.getByRole("region", { name: /Subnets/ }).getByRole("button", { name: "Add subnet" });
const editor = page => page.getByRole("dialog", { name: "Add subnet" });
const conflict = page => page.getByRole("dialog", { name: "Subnet range conflict" });

async function submit(page) {
  await entry(page).focus();
  await page.keyboard.press("Enter");
  const submitButton = editor(page).getByRole("button", { name: "Add subnet", exact: true });
  await submitButton.focus();
  await page.keyboard.press("Enter");
  const dialog = conflict(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Subnet range conflict" })).toBeFocused();
  return dialog;
}

test("U19-N15 returns to the retained range with keyboard focus and writes only on submit", async ({ page }) => {
  const writes = await mount(page);
  const dialog = await submit(page);
  await expect(dialog.getByRole("alert")).toContainText("Verify availability before submitting.");
  expect(writes).toEqual([{
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b20",
    draft: { name: "subnet-20260731-1950", cidr: "10.20.1.0/25" },
  }]);
  for (const name of ["Close subnet range conflict", "Close", "Edit subnet range"]) {
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name, exact: true })).toBeFocused();
  }
  await page.keyboard.press("Enter");
  const range = editor(page).getByRole("textbox", { name: "Range", exact: true });
  await expect(range).toBeFocused();
  await expect(range).toHaveValue("10.20.1.0/25");
  await expect(editor(page).getByRole("textbox", { name: "Name", exact: true })).toHaveValue("subnet-20260731-1950");
  await range.fill("10.20.1.0/26");
  expect(writes).toHaveLength(1);
  await page.keyboard.press("Escape");
  await expect(entry(page)).toBeFocused();

  await submit(page);
  expect(writes[1].draft.cidr).toBe("10.20.1.0/26");
  await page.reload();
  await expect(entry(page)).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(editor(page)).toHaveCount(0);
  expect(writes).toHaveLength(2);
});

test("U19-N15 uses the alternate VPC data and prevents edits when access is denied", async ({ page }) => {
  const writes = await mount(page, { alternate: true, canEditRange: false });
  const dialog = await submit(page);
  await expect(dialog).toContainText("172.22.0.0/21");
  await expect(dialog).toContainText("edge-a · 172.22.4.0/22");
  await expect(dialog).toContainText("edge-cache");
  await expect(dialog).toContainText("1,024 of 2,048 requested addresses overlap");
  await expect(dialog.getByRole("alert")).toContainText("You do not have permission to edit");
  const edit = dialog.getByRole("button", { name: "Edit subnet range" });
  await expect(edit).toBeDisabled();
  await edit.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(entry(page)).toBeFocused();
  expect(writes).toHaveLength(1);
});

for (const [width, height, scheme] of [[1440, 900, "light"], [1440, 900, "dark"], [320, 640, "light"]]) {
  test(`U19-N15 renders at ${width}px in ${scheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await mount(page);
    const dialog = await submit(page);
    await expect(dialog).toHaveCSS("background-color", scheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await dialog.boundingBox()).toEqual(width === 320
      ? { x: 0, y: 0, width, height } : { x: 920, y: 48, width: 520, height: 852 });
    const body = dialog.locator(".add-subnet-conflict-body");
    expect(await body.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual((await body.boundingBox()).width);
    await expect(dialog.getByRole("button", { name: "Edit subnet range" })).toBeInViewport();
    await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeInViewport();
    await expect(dialog.getByRole("heading", { name: "All 128 requested addresses overlap" })).toBeVisible();
    await page.evaluate(() => globalThis.document.fonts.ready);
    const session = await page.context().newCDPSession(page);
    try {
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".add-subnet-conflict h2", "Inter"], [".add-subnet-conflict-fields code", "IBM Plex Mono"]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
      }
    } finally {
      await session.detach();
    }
    if (env.U19_N15_SCREENSHOTS) {
      await mkdir(env.U19_N15_SCREENSHOTS, { recursive: true });
      await page.screenshot({ path: join(env.U19_N15_SCREENSHOTS, `${width}-${scheme}.png`) });
    }
  });
}
