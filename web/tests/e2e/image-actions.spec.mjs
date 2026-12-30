// Exercises U16-A35 inside its existing catalog and records the owner handoffs.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { catalog, cedar, debianImage, fixtureId, release, secondRelease, ubuntuImage } from "../fixtures/disable-image.mjs";

const evidence = process.env.A35_EVIDENCE_DIR;
const custom = { ...debianImage, id: fixtureId(9), release_id: null, name: "Build base", version: "2.7",
  size_bytes: 720 * 1048576, enabled: false, cached_on: [cedar], linked_orbs: 0, usage_by_node: [] };

test.use({ colorScheme: "light", reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });

async function openFixture(page) {
  const [html, menuStyle, bundle] = await Promise.all([
    readFile(new URL("../../out/admin/images/index.html", import.meta.url), "utf8"),
    readFile(new URL("../../app/admin/images/image-actions.css", import.meta.url), "utf8"),
    build({
      entryPoints: [fileURLToPath(new URL("../fixtures/image-actions.tsx", import.meta.url))],
      bundle: true, jsx: "automatic", write: false, loader: { ".css": "empty" },
      define: { process: '{"env":{}}', "process.env.NODE_ENV": '"production"' },
    }),
  ]);
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g).join("");
  const opened = [];
  const handoffs = [];
  const writes = [];
  await page.exposeFunction("openA35", imageId => opened.push(imageId));
  await page.exposeFunction("recordA35", (command, imageId) => handoffs.push({ command, imageId }));
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET") {
      writes.push({ method: request.method(), path });
      return route.fulfill({ status: 405 });
    }
    if (path === catalog) return route.fulfill({ json: { items: [release, secondRelease], total_size: 2 } });
    if (path === "/api/v1/admin/images") return route.fulfill({
      json: { items: [ubuntuImage, debianImage, custom], total_size: 3 },
    });
    return route.fulfill({ status: 404 });
  });
  await page.route("**/test-a35.js", route => route.fulfill({
    contentType: "text/javascript", body: bundle.outputFiles[0].text,
  }));
  await page.route("**/test-a35/", route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Images</title>${styles}<style>${menuStyle}</style>
      <div id="fixture"></div><script defer src="/test-a35.js"></script></html>`,
  }));
  await page.goto("/test-a35/");
  return { opened, handoffs, writes };
}

async function capture(page, state) {
  if (!evidence) return;
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(evidence, `U16-A35-${state}.png`) });
}

const ubuntuTrigger = page => page.getByRole("button", { name: "Actions for Ubuntu Server 24.04 LTS" });

test("U16-A35 opens from the selected row, matches the reference menu and preserves focus", async ({ page }) => {
  const { opened, handoffs, writes } = await openFixture(page);
  const trigger = ubuntuTrigger(page);
  await trigger.press("ArrowDown");
  const menu = page.getByRole("menu", { name: "Image actions for Ubuntu Server 24.04 LTS" });
  const disable = menu.getByRole("menuitem", { name: "Disable version" });
  const remove = menu.getByRole("menuitem", { name: "Delete image" });
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(disable).toBeFocused();
  await expect(remove).toBeEnabled();
  await expect.poll(() => opened).toEqual([ubuntuImage.id]);

  // The reference uses a 220 × 84 menu with the destructive command on the second row.
  const anchor = await trigger.boundingBox();
  const panel = await menu.boundingBox();
  const first = await disable.boundingBox();
  const second = await remove.boundingBox();
  expect(panel.width).toBe(220);
  expect(panel.height).toBe(84);
  expect(panel.x + panel.width).toBe(anchor.x + anchor.width);
  expect(panel.y).toBe(anchor.y + anchor.height + 4);
  expect(first.height).toBe(34);
  expect(second.y).toBe(first.y + first.height);
  await expect(menu).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(remove).toHaveCSS("color", "rgb(201, 48, 44)");
  await page.evaluate(() => globalThis.document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", {
    nodeId: root.nodeId, selector: ".image-actions-menu:popover-open .image-actions-item .button-label",
  });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBe(true);
  await cdp.detach();
  await capture(page, "light");

  await disable.press("ArrowDown");
  await expect(remove).toBeFocused();
  await remove.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(handoffs).toEqual([]);

  await trigger.click();
  await expect(disable).toBeFocused();
  await disable.press("Enter");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect.poll(() => handoffs).toEqual([{ command: "disable", imageId: ubuntuImage.id }]);
  await expect.poll(() => opened).toEqual([ubuntuImage.id, ubuntuImage.id]);

  await page.reload();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(menu).toBeHidden();
  expect(opened).toHaveLength(2);
  expect(handoffs).toHaveLength(1);
  expect(writes).toEqual([]);
});

test("U16-A35 uses the current row and permissions in dark mode at narrow width", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 390, height: 844 });
  const { handoffs, writes } = await openFixture(page);
  await page.getByRole("textbox", { name: "Filter images" }).fill(custom.name);
  const row = page.getByRole("row", { name: /Build base/ });
  await expect(row).toContainText("720 MiB");
  await expect(row).toContainText("cedar");
  const trigger = row.getByRole("button", { name: "Actions for Build base 2.7" });
  await trigger.press("Enter");
  const menu = page.getByRole("menu", { name: "Image actions for Build base 2.7" });
  const disable = menu.getByRole("menuitem", { name: "Disable version" });
  const remove = menu.getByRole("menuitem", { name: "Delete image" });
  await expect(disable).toBeDisabled();
  await expect(remove).toBeFocused();
  await expect(menu).toHaveCSS("background-color", "rgb(28, 30, 33)");
  await expect(remove).toHaveCSS("color", "rgb(242, 139, 130)");
  const panel = await menu.boundingBox();
  expect(panel.width).toBe(220);
  expect(panel.x).toBeGreaterThanOrEqual(0);
  expect(panel.x + panel.width).toBeLessThanOrEqual(390);
  expect(panel.y).toBeGreaterThanOrEqual(0);
  expect(panel.y + panel.height).toBeLessThanOrEqual(844);
  await capture(page, "dark-narrow");

  await page.evaluate(() => globalThis.window.setA35Permissions({ disable: true, delete: false }));
  await expect(remove).toBeDisabled();
  await remove.press("Enter");
  await expect(menu).toBeVisible();
  expect(handoffs).toEqual([]);
  await remove.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(trigger).toBeDisabled();
  await trigger.press("Enter");
  await expect(menu).toBeHidden();

  await page.evaluate(() => globalThis.window.setA35Permissions({ disable: false, delete: true }));
  await trigger.click();
  await remove.click();
  await expect.poll(() => handoffs).toEqual([{ command: "delete", imageId: custom.id }]);
  await expect(trigger).toBeFocused();
  expect(writes).toEqual([]);
});
