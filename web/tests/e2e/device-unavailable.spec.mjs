import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

function device(id, description, pci_address, name, kind, extra = {}) {
  return { id, description, pci_address, node: { id: name, name }, vendor_id: "10de",
    class: kind, state: "assigned", node_up: true, ...extra };
}

const attached = device("device-a100", "NVIDIA A100 80GB", "0000:41:00.0", "forge-1", "GPU",
  { state: "attached", attached_to: { id: "orb-train", name: "train-3" } });
const reference = {
  project: "ml", canInspect: true, canChooseAnother: true,
  result: { total_size: 4, items: [
    attached,
    device("device-a4000", "NVIDIA RTX A4000", "0000:81:00.0", "forge-1", "GPU"),
    device("device-4090", "NVIDIA RTX 4090", "0000:01:00.0", "forge-2", "GPU", { node_up: false }),
    device("device-coral", "Coral TPU", "0000:05:00.0", "hestia", "USB"),
  ] },
};
const alternateDevice = device("device-edge", "Atlas accelerator", "0000:03:00.1", "north-7", "PCI");
const alternate = {
  project: "observability", canInspect: true, canChooseAnother: false,
  result: { total_size: 1, items: [alternateDevice] },
  rejection: { title: "Storage unavailable", detail: "The selected pool cannot host this Orb.",
    request_id: "req-edge-50", affectedResources: [{ kind: "storage", name: "edge-nvme" }] },
};
let assets;

test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/device-unavailable.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", outdir: "/virtual-c50", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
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
    if (pathname === "/test-c50.js") return route.fulfill({ contentType: "text/javascript", body: assets.js });
    if (pathname === "/test-c50.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (pathname !== "/test-c50/") return route.fallback();
    const payload = JSON.stringify(data).replaceAll("<", "\\u003c");
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>C50 fixture</title>${assets.styles}<link rel="stylesheet" href="/test-c50.css">
      </head><body><div id="fixture"></div><script>globalThis.c50Fixture = ${payload};</script>
      <script src="/test-c50.js"></script></body></html>` });
  });
  await page.goto("/test-c50/");
  return requests;
}

const drawer = page => page.getByRole("dialog", { name: "Device unavailable" });
const entry = (page, row = attached) => page.getByRole("button", { name: row.description, exact: true });
const close = page => drawer(page).getByRole("button", { name: "Close", exact: true });
const choose = page => drawer(page).getByRole("button", { name: "Choose another device" });
const actions = page => page.evaluate(() => globalThis.c50Actions);

async function open(page, row = attached) {
  await entry(page, row).press("Enter");
  await expect(drawer(page).getByRole("heading", { name: "Device unavailable" })).toBeFocused();
}

test("C50 enters from the device row, preserves list state and reloads without replay", async ({ page }) => {
  const requests = await mount(page);
  const filter = page.getByRole("searchbox", { name: "Filter devices" });
  await filter.fill("A100");
  await open(page);
  await expect(drawer(page)).toHaveAccessibleDescription("Hardware on forge-1");
  await expect(drawer(page).getByText("train-3", { exact: true })).toBeVisible();
  await expect(drawer(page).getByRole("alert")).toContainText("Device already assigned");
  await page.keyboard.press("Tab");
  const headerClose = drawer(page).getByRole("button", { name: "Close device unavailable" });
  await expect(headerClose).toBeFocused();
  await expect(headerClose).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Tab");
  await expect(close(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(choose(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(drawer(page)).toBeHidden();
  await expect(entry(page)).toBeFocused();
  await expect(filter).toHaveValue("A100");

  await open(page);
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toBeHidden();
  await expect(entry(page)).toBeFocused();
  expect(await actions(page)).toEqual(["entry", "choose", "entry", "close"].map(action => [action, attached.id]));

  await open(page);
  await page.reload();
  await expect(entry(page)).toBeVisible();
  await expect(drawer(page)).toBeHidden();
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
});

test("C50 uses the observed rejection and keeps Close when choosing is denied", async ({ page }) => {
  const requests = await mount(page, alternate);
  await open(page, alternateDevice);
  await expect(drawer(page)).toHaveAccessibleDescription("Hardware on north-7");
  await expect(drawer(page).getByText("Atlas accelerator")).toBeVisible();
  await expect(drawer(page).getByText("edge-nvme")).toBeVisible();
  await expect(drawer(page).getByRole("alert")).toContainText("Storage unavailable");
  await expect(drawer(page).locator("code")).toHaveText("req-edge-50");
  await expect(choose(page)).toHaveCount(0);
  await close(page).press("Enter");
  await expect(entry(page, alternateDevice)).toBeFocused();
  expect(await actions(page)).toEqual([["entry", alternateDevice.id], ["close", alternateDevice.id]]);
  expect(requests).toEqual([]);
});

test("C50 entry is withheld when the owner denies inspection", async ({ page }) => {
  await mount(page, { ...reference, canInspect: false });
  await expect(page.getByRole("rowheader", { name: /NVIDIA A100 80GB/ })).toBeVisible();
  await expect(entry(page)).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);
});

async function expectRenderedFont(page, selector, family) {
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

for (const [width, colorScheme] of [[1440, "light"], [1440, "dark"], [320, "light"], [390, "dark"], [768, "light"], [1024, "dark"]]) {
  test(`C50 layout at ${width} in ${colorScheme}`, async ({ browser, baseURL }) => {
    const page = await browser.newPage({ baseURL, viewport: { width, height: 900 }, colorScheme,
      hasTouch: width < 768, reducedMotion: "reduce" });
    try {
      await mount(page);
      await open(page);
      const panel = drawer(page);
      await expect(panel).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
      const narrow = width < 768;
      expect(await panel.boundingBox()).toEqual(narrow ? { x: 0, y: 0, width, height: 900 }
        : { x: width - 520, y: 48, width: 520, height: 852 });
      expect(await panel.evaluate(element => element.scrollWidth <= element.clientWidth
        && globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
      await expect(close(page)).toBeInViewport();
      await expect(choose(page)).toBeInViewport();
      const chooseBounds = await choose(page).boundingBox();
      if (narrow) expect(chooseBounds.height).toBeGreaterThanOrEqual(44);
      await page.evaluate(() => globalThis.document.fonts.ready);
      if (width === 1440) {
        const notice = await panel.getByRole("alert").locator("..").boundingBox();
        const footer = await panel.locator("footer").boundingBox();
        expect(notice.x).toBe(945);
        expect(Math.abs(notice.y - 283)).toBeLessThanOrEqual(6);
        expect(Math.abs(footer.y - 840)).toBeLessThanOrEqual(6);
        await expectRenderedFont(page, ".c50 h2", "Inter");
        await expectRenderedFont(page, ".c33-pci", "IBM Plex Mono");
      }
      if (process.env.C50_SCREENSHOTS && (width === 1440 || width === 320)) {
        await page.screenshot({ path: join(process.env.C50_SCREENSHOTS, `C50-${width}-${colorScheme}.png`), animations: "disabled" });
      }
    } finally {
      await page.close();
    }
  });
}
