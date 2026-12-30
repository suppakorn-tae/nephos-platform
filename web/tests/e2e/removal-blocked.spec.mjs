import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const reference = {
  refusal: {
    node: { id: "0193e0a4-1003-74f3-8b5e-4c83230866c9", name: "forge-2" },
    controlStatus: "Membership change in progress",
    problem: { title: "Membership change in progress",
      detail: "Wait for the current membership change to commit, then check quorum before trying again." },
  },
  canRemove: true, canReturn: true,
};
const alternate = {
  refusal: {
    node: { id: "0193e0a4-1003-74f3-8b5e-4c83230866ca", name: "north-observability-control-node" },
    controlStatus: "Quorum unavailable",
    problem: { title: "Removal requires quorum", detail: "Restore contact with a voting node before trying again.",
      request_id: "req-north-06" },
  },
  canRemove: true, canReturn: false,
};
const screenshots = process.env.A44_SCREENSHOTS;
let assets;

test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/removal-blocked.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", outdir: "/virtual-a44", write: false,
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

async function mount(page, data = reference) {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === "/test-a44.js") return route.fulfill({ contentType: "text/javascript", body: assets.js });
    if (pathname === "/test-a44.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (pathname !== "/test-a44/") return route.fallback();
    const payload = JSON.stringify(data).replaceAll("<", "\\u003c");
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>A44 fixture</title>${assets.styles}<link rel="stylesheet" href="/test-a44.css">
      </head><body><div id="fixture"></div><script>globalThis.a44Fixture = ${payload};</script>
      <script src="/test-a44.js"></script></body></html>` });
  });
  await page.goto("/test-a44/");
  return requests;
}

const drawer = page => page.getByRole("dialog", { name: "Removal blocked" });
const entry = page => page.getByRole("button", { name: "Remove node", exact: true });
const close = page => drawer(page).getByRole("button", { name: "Close", exact: true });
const back = page => drawer(page).getByRole("button", { name: "Back to node details" });
const heading = page => drawer(page).getByRole("heading", { name: "Removal blocked" });
const actions = page => page.evaluate(() => globalThis.a44Actions);

async function expectRenderedFont(page, selector, family) {
  await page.evaluate(() => globalThis.document.fonts.ready);
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root } = await session.send("DOM.getDocument");
    const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
  } finally {
    await session.detach();
  }
}

async function open(page) {
  await entry(page).press("Enter");
  await expect(heading(page)).toBeFocused();
}

test("A44 opens from Remove node, returns focus and reloads without replay", async ({ page }) => {
  const requests = await mount(page);
  await open(page);
  await expect(drawer(page)).toHaveAccessibleDescription("Remove node");
  await expect(drawer(page).getByText(reference.refusal.node.name, { exact: true })).toBeVisible();
  await expect(drawer(page).getByRole("alert")).toContainText(reference.refusal.problem.detail);
  const headerClose = drawer(page).getByRole("button", { name: "Close removal blocked" });
  await page.keyboard.press("Tab");
  await expect(headerClose).toBeFocused();
  await expect(headerClose).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Tab");
  await expect(close(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(back(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(drawer(page)).toBeHidden();
  await expect(page.getByRole("heading", { name: reference.refusal.node.name })).toBeFocused();
  await open(page);
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toBeHidden();
  await expect(entry(page)).toBeFocused();
  expect(await actions(page)).toEqual(["entry", "back", "entry", "close"].map(action => [action, reference.refusal.node.id]));

  await open(page);
  await page.reload();
  await expect(entry(page)).toBeFocused();
  await expect(drawer(page)).toBeHidden();
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
});

test("A44 follows the selected node and leaves Close when recovery is unavailable", async ({ page }) => {
  const requests = await mount(page, alternate);
  await open(page);
  await expect(drawer(page).getByText(alternate.refusal.node.name, { exact: true })).toBeVisible();
  await expect(drawer(page).getByText(alternate.refusal.controlStatus, { exact: true })).toBeVisible();
  await expect(drawer(page).getByRole("alert")).toContainText(alternate.refusal.problem.detail);
  await expect(drawer(page).locator("code")).toHaveText(alternate.refusal.problem.request_id);
  await expectRenderedFont(page, ".removal-blocked code", "IBM Plex Mono");
  await expect(back(page)).toHaveCount(0);
  await close(page).press("Enter");
  await expect(entry(page)).toBeFocused();
  expect(await actions(page)).toEqual([["entry", alternate.refusal.node.id], ["close", alternate.refusal.node.id]]);
  expect(requests).toEqual([]);
});

test("A44 entry stays unavailable without removal permission", async ({ page }) => {
  const requests = await mount(page, { ...alternate, canRemove: false });
  await expect(page.getByRole("heading", { name: alternate.refusal.node.name })).toBeFocused();
  await expect(entry(page)).toHaveCount(0);
  await expect(drawer(page)).toBeHidden();
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
});

for (const [width, colorScheme] of [[1440, "light"], [1440, "dark"], [1024, "light"], [768, "light"], [390, "dark"], [320, "light"]]) {
  test(`A44 fits ${width}px in ${colorScheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await mount(page);
    await open(page);
    await expect(drawer(page)).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const alert = drawer(page).getByRole("alert");
    await expect(alert.locator("..")).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(51, 32, 31)" : "rgb(253, 237, 236)");
    const narrow = width < 768;
    // The reference starts below the 48 px bar and uses a 520 px drawer with 24 px gutters.
    expect(await drawer(page).boundingBox()).toEqual(narrow ? { x: 0, y: 0, width, height: 900 }
      : { x: width - 520, y: 48, width: 520, height: 852 });
    expect(await drawer(page).evaluate(element => element.scrollWidth <= element.clientWidth
      && globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
    await expect(close(page)).toBeInViewport();
    await expect(back(page)).toBeInViewport();
    if (narrow) expect((await back(page).boundingBox()).height).toBeGreaterThanOrEqual(44);
    if (width === 1440) {
      const notice = await alert.locator("..").boundingBox();
      const footer = await drawer(page).locator("footer").boundingBox();
      expect(notice.x).toBe(945);
      expect(Math.abs(notice.y - 240)).toBeLessThanOrEqual(6);
      expect(Math.abs(footer.y - 840)).toBeLessThanOrEqual(6);
      await expectRenderedFont(page, ".removal-blocked h2", "Inter");
    }
    if (screenshots && (width === 1440 || width === 320)) {
      await page.evaluate(() => globalThis.document.fonts.ready);
      await page.screenshot({ path: join(screenshots, `A44-${width}-${colorScheme}.png`), animations: "disabled" });
    }
  });
}
