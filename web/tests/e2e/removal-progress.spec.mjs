/* global document, getComputedStyle, innerWidth */
import { fileURLToPath, URL } from "node:url";
import { join } from "node:path";
import process from "node:process";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { alternateNode, failedOperation, removalNode, runningOperation, session } from "../fixtures/removal-operations";

const screenshots = process.env.A43_SCREENSHOTS;
test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light", reducedMotion: "reduce" });

async function capture(page, name) {
  if (screenshots) await page.screenshot({ path: join(screenshots, `${name}.png`) });
}

let assets;
function bundleFixture() {
  assets ??= build({
    stdin: {
      contents: 'export { mountRemovalFixture } from "../fixtures/removal-progress";',
      resolveDir: fileURLToPath(new URL(".", import.meta.url)),
    },
    bundle: true, jsx: "automatic", format: "iife", globalName: "removalFixture",
    define: { "process.env.NODE_ENV": '"production"' },
    outdir: "/virtual-removal-fixture", write: false,
  }).then(({ outputFiles }) => ({
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  }));
  return assets;
}

async function openDetails(page, node) {
  await page.clock.setFixedTime(new Date("2026-12-28T08:10:00Z"));
  const writes = [];
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET") {
      writes.push({ method: request.method(), pathname });
      return route.fulfill({ status: 405 });
    }
    if (pathname === "/api/v1/auth/session") return route.fulfill({ json: session(true) });
    if (pathname === "/api/v1/admin/nodes") return route.fulfill({ json: { items: [node], total_size: 1 } });
    if (pathname === `/api/v1/admin/nodes/${node.id}`) return route.fulfill({ json: node });
    return route.fulfill({ status: 404 });
  });
  await page.goto("/admin/nodes/");
  const row = page.getByRole("button", { name: node.name, exact: true });
  await row.press("Enter");
  const detail = page.getByRole("region", { name: `${node.name} · Details` });
  await expect(detail).toBeVisible();
  return { writes, row, detail };
}

async function mountOwner(page, inputs) {
  const { script, css } = await bundleFixture();
  const viewed = [];
  await page.exposeFunction("viewRemovalOperation", id => { viewed.push(id); });
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: script });
  await page.evaluate(input => {
    globalThis.updateRemovalFixture = globalThis.removalFixture.mountRemovalFixture(
      document.querySelector(".nodes-detail"), input, globalThis.viewRemovalOperation);
  }, inputs);
  const entry = page.getByRole("button", { name: "Show accepted removal" });
  const dialog = page.getByRole("dialog", { name: "Removal progress" });
  await expect(dialog).toBeHidden();
  await entry.press("Enter");
  return {
    entry, dialog, viewed,
    update: input => page.evaluate(next => globalThis.updateRemovalFixture(next), input),
  };
}

async function expectFont(page, selector, family) {
  await page.evaluate(() => document.fonts.ready);
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("DOM.enable");
  await devtools.send("CSS.enable");
  const { root } = await devtools.send("DOM.getDocument");
  const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
  const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBeTruthy();
  await devtools.detach();
}

test("A43 enters from Node details and follows the observed job at desktop and mobile widths", async ({ page }) => {
  const { row, detail, writes } = await openDetails(page, removalNode);
  const pending = { kind: "pending", node: removalNode };
  const { entry, dialog, update, viewed } = await mountOwner(page, { state: pending, canViewOperation: true });
  const heading = dialog.getByRole("heading", { name: "Removal progress" });
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  const view = dialog.getByRole("button", { name: "View operation" });

  await expect(heading).toBeFocused();
  await expect(dialog.getByText("Waiting for operation progress…")).toBeVisible();
  await expect(view).toBeDisabled();
  await capture(page, "pending");

  await update({ state: { kind: "observed", operation: runningOperation }, canViewOperation: true });
  await expect(dialog.locator("code")).toHaveText(runningOperation.id);
  await expect(dialog.getByRole("listitem")).toHaveText([
    "1Check quorum and membershipDone", "2Commit removal and revocationRunning",
    "3Update control rolesWaiting", "4Refresh node inventoryWaiting",
  ]);
  await expect(dialog.getByText("1 of 4")).toBeVisible();
  const fields = await dialog.locator(".operation-summary dt").evaluateAll(labels =>
    labels.map(label => ({ x: label.getBoundingClientRect().x, y: label.getBoundingClientRect().y })));
  expect(new Set(fields.map(field => field.x)).size).toBe(1);
  expect(new Set(fields.map(field => field.y)).size).toBe(4);
  await expect(heading).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Close removal progress" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("region", { name: "Operation progress details" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(view).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => viewed).toEqual([runningOperation.id]);

  await heading.focus();
  await expectFont(page, ".removal-progress h2", "Inter");
  await expectFont(page, ".removal-progress code", "IBM Plex Mono");
  expect(await dialog.boundingBox()).toEqual({ x: 920, y: 48, width: 520, height: 852 });
  const light = await dialog.evaluate(element => getComputedStyle(element).backgroundColor);
  await capture(page, "light-1440");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => dialog.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(light);
  await capture(page, "dark-1440");
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 320, height: 900 });
  expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 900 });
  const layoutFits = await dialog.evaluate(element =>
    element.scrollWidth <= innerWidth && element.querySelector(".operations-body").scrollWidth <= innerWidth);
  expect(layoutFits).toBeTruthy();
  for (const control of [close, view]) {
    await expect(control).toBeInViewport();
    expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  await capture(page, "narrow-320");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(entry).toBeFocused();
  await expect(detail).toBeVisible();
  await entry.press("Enter");
  await expect(view).toBeEnabled();
  await page.reload();
  await expect(row).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(viewed).toEqual([runningOperation.id]);
  expect(writes).toEqual([]);
});

test("A43 shows failure, changes the target and respects action permission", async ({ page }) => {
  const { writes } = await openDetails(page, alternateNode);
  const state = { kind: "observed", operation: failedOperation };
  const { entry, dialog, viewed, update } = await mountOwner(page, { state, canViewOperation: true });
  const failure = dialog.getByRole("alert");
  const view = dialog.getByRole("button", { name: "View operation" });
  await expect(dialog.getByText(`Remove ${alternateNode.name}`)).toBeVisible();
  await expect(dialog.getByText("0 of 2")).toBeVisible();
  await expect(dialog.getByRole("listitem")).toHaveText([
    "5Recheck voting membersFailed", "6Refresh storage inventorySkipped",
  ]);
  await expect(failure).toContainText(failedOperation.error.detail);
  await expect(failure.locator("code")).toHaveText(failedOperation.error.request_id);
  await expect(view).toBeEnabled();
  await capture(page, "failure");

  await update({ state, canViewOperation: false });
  await expect(view).toBeDisabled();
  await view.focus();
  await page.keyboard.press("Enter");
  await capture(page, "permission");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(entry).toBeFocused();
  expect(viewed).toEqual([]);
  expect(writes).toEqual([]);
});
