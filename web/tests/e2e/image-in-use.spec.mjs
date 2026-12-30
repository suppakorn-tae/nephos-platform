// Exercises the production A32 entry and an injected deletion owner without making any writes.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { openPage, debianImage } from "../fixtures/disable-image.mjs";

const entryFor = (page, name) => page.getByRole("button", { name: `Delete ${name}` });
const evidence = process.env.A32_EVIDENCE_DIR;

test.use({ colorScheme: "light", reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });

async function capture(page, state) {
  if (!evidence) return;
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(evidence, `U16-A32-${state}.png`) });
}

test("U16-A32 shows in-use impact, returns focus, and works in both themes", async ({ page }) => {
  const writes = [];
  page.on("request", request => {
    if (request.method() === "DELETE") writes.push(request.url());
  });
  await openPage(page);
  const entry = entryFor(page, "Ubuntu Server 24.04 LTS");
  await entry.press("Enter");
  const drawer = page.getByRole("dialog", { name: "Cannot delete this image" });
  const close = drawer.getByRole("button", { name: "Close", exact: true });
  await expect(close).toBeFocused();
  await expect(drawer.getByRole("alert")).toContainText("12 Orbs still have disks linked to this image");
  await expect(drawer.getByRole("heading", { name: "Linked Orbs" })).toBeVisible();
  await expect(drawer.getByText("forge-1", { exact: true })).toBeVisible();
  await expect(drawer.getByRole("textbox")).toHaveCount(0);
  await expect(drawer.getByRole("button", { name: "Delete image" })).toHaveCount(0);
  const dismiss = drawer.getByRole("button", { name: "Dismiss image deletion" });
  await page.keyboard.press("Shift+Tab");
  await expect(dismiss).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();

  await page.evaluate(() => globalThis.document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".image-in-use dt" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBe(true);
  await cdp.detach();

  await expect(drawer).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await capture(page, "light-1440");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(drawer).toHaveCSS("background-color", "rgb(28, 30, 33)");
  await capture(page, "dark-1440");
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(close).toBeInViewport();
    expect(await drawer.evaluate(element => element.scrollWidth <= element.clientWidth &&
      element.getBoundingClientRect().right <= globalThis.innerWidth)).toBe(true);
  }
  await capture(page, "dark-320");
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(entry).toBeFocused();
  const second = entryFor(page, "Debian 13");
  await second.press("Enter");
  await expect(drawer.getByRole("alert")).toContainText("4 Orbs");
  await expect(drawer.getByText("cedar", { exact: true })).toBeVisible();
  await close.click();
  await expect(second).toBeFocused();
  await entry.press("Enter");
  await expect(drawer).toBeVisible();
  await page.reload();
  await expect(entry).toBeVisible();
  await expect(drawer).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("U16-A32 refreshes the review, requires exact input, and lets the owner report failure", async ({ page }) => {
  await openPage(page);
  const html = await readFile(new URL("../../out/admin/images/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g).join("");
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/image-in-use.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"' },
    // The app tree pulls in Next.js client runtime, whose process.env feature
    // flags are undefined in a standalone browser bundle; shim process so the
    // fixture mounts instead of crashing on a bare process reference.
    banner: { js: "globalThis.process = globalThis.process || { env: {} };" },
  });
  const requests = [];
  await page.exposeFunction("recordImageDeletion", request => { requests.push(request); });
  await page.route("**/test-a32.js", route => route.fulfill({
    contentType: "text/javascript", body: bundle.outputFiles[0].text,
  }));
  await page.route("**/test-a32/", route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Images</title>${styles}<div id="fixture"></div><script defer src="/test-a32.js"></script>`,
  }));
  await page.goto("/test-a32/");
  await entryFor(page, "Debian 13").press("Enter");
  const drawer = page.getByRole("dialog");
  const confirm = drawer.getByRole("button", { name: "Delete image" });
  const input = drawer.getByRole("textbox", { name: "Type Debian to confirm" });
  const fresh = { ...debianImage, linked_orbs: 0, usage_by_node: [], etag: '"reviewed"' };
  async function observe(kind, image = fresh, permitted = true, message) {
    await page.evaluate(observation => globalThis.observeImageDeletion(observation), {
      image, permitted, state: { imageId: fresh.id, kind, message },
    });
  }

  await observe("refreshing", debianImage);
  await expect(drawer.getByRole("status")).toContainText("Refreshing the image");
  await expect(confirm).toHaveCount(0);
  await observe("review");
  await expect(drawer.getByRole("status")).toContainText("Review the updated impact");
  await expect(input).toHaveValue("");
  await input.fill("debian");
  await expect(confirm).toBeDisabled();
  await input.press("Enter");
  expect(requests).toEqual([]);

  await input.fill("Debian");
  await expect(confirm).toBeEnabled();
  await confirm.press("Enter");
  await expect.poll(() => requests).toEqual([{ imageId: fresh.id, ifMatch: fresh.etag }]);
  await observe("refreshing");
  await expect(input).toHaveCount(0);
  await observe("review", { ...fresh, etag: '"newer"' });
  await expect(input).toHaveValue("");
  await expect(confirm).toBeDisabled();
  expect(requests).toHaveLength(1);
  await observe("failure", fresh, false, "Could not reload image usage.");
  const error = drawer.getByRole("alert");
  await expect(error).toHaveText("Could not reload image usage.");
  await expect(error.locator("../..")).toBeFocused();
  await expect(confirm).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Refresh catalog" })).toBeFocused();
  expect(requests).toHaveLength(1);
});
