// Exercises A41 through the A39 action menu on the production export.
/* global document, getComputedStyle, innerWidth, scrollTo */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";
import { session } from "../fixtures/add-node";
import { certificateClock, certificateNodes, expiredNode, validNode } from "../fixtures/node-certificate";

const screenshots = process.env.NODE_CERTIFICATE_SCREENSHOTS;
const nodePath = node => `/api/v1/admin/nodes/${node.id}`;
test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light", reducedMotion: "reduce" });

async function capture(page, name) {
  if (!screenshots) return;
  await mkdir(screenshots, { recursive: true });
  await page.evaluate(() => { scrollTo(0, 0); });
  await page.screenshot({ path: join(screenshots, `${name}.png`) });
}

async function expectRenderedFont(page, selector, family) {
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

async function mount(page, read) {
  const writes = [];
  const reads = [];
  let admin = true;
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET") {
      writes.push({ method: request.method(), pathname });
      return route.fulfill({ status: 405 });
    }
    if (pathname === "/api/v1/auth/session") return route.fulfill({ json: session(admin) });
    if (pathname === "/api/v1/admin/nodes") return route.fulfill({ json: certificateNodes });
    if (pathname.startsWith("/api/v1/admin/nodes/")) {
      reads.push(pathname);
      return read(route, pathname);
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto("/admin/nodes/");
  const dialog = page.getByRole("dialog", { name: "Node certificate", exact: true });
  return { dialog, reads, writes, revoke: () => { admin = false; } };
}

async function openCertificate(page, listName, detailsName, clockPaused = false) {
  const row = page.getByRole("button", { name: listName, exact: true });
  await row.press("Enter");
  const detail = page.getByRole("region", { name: `${detailsName} · Details`, exact: true });
  const trigger = detail.getByRole("button", { name: `Actions for ${detailsName}` });
  await trigger.press("Enter");
  await expect(page.getByRole("menu").getByRole("menuitem").first()).toBeFocused();
  const certificate = page.getByRole("menuitem", { name: "View certificate" });
  await page.keyboard.press("End");
  // Radix schedules the focus move on the next timer tick.
  if (clockPaused) await page.clock.runFor(1);
  await expect(certificate).toBeFocused();
  await page.keyboard.press("Enter");
  return { row, detail, trigger };
}

test("A41 opens by keyboard, preserves node details and fits both themes and mobile", async ({ page }) => {
  await page.clock.setFixedTime(new Date(certificateClock));
  const { dialog, reads, writes } = await mount(page, (route, path) => {
    expect(path).toBe(nodePath(validNode));
    return route.fulfill({ json: validNode, headers: { ETag: '"cedar"' } });
  });
  const { row, detail, trigger } = await openCertificate(page, "cedar", validNode.name);
  const heading = dialog.getByRole("heading", { name: "Node certificate" });
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  await expect(heading).toBeFocused();
  await expect(dialog.getByText(validNode.name, { exact: true })).toBeVisible();
  await expect(dialog.getByText("Strata cluster CA")).toBeVisible();
  await expect(dialog.getByText("3 Feb 2027", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Valid", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Next step" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Close node certificate" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();

  await expectRenderedFont(page, ".node-certificate-drawer h2", "Inter");

  await heading.focus();
  const light = await dialog.evaluate(element => getComputedStyle(element).backgroundColor);
  expect(await dialog.boundingBox()).toEqual({ x: 920, y: 48, width: 520, height: 852 });
  await capture(page, "light-1440");
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await expect.poll(() => dialog.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(light);
  await capture(page, "dark-1440");
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
  await page.setViewportSize({ width: 320, height: 900 });
  expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 900 });
  expect(await dialog.evaluate(element => element.scrollWidth <= innerWidth
    && document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  expect((await close.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await expect(close).toBeInViewport();
  await capture(page, "narrow-320");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(detail).toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await page.getByRole("menuitem", { name: "View certificate" }).click();
  await close.click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await page.getByRole("menuitem", { name: "View certificate" }).click();
  await expect(dialog.getByText("Valid", { exact: true })).toBeVisible();
  await page.reload();
  await expect(row).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(reads).toEqual(Array(4).fill(nodePath(validNode)));
  expect(writes).toEqual([]);
});

test("A41 changes from Valid to Expired while the drawer stays open", async ({ page }) => {
  const expiresAt = Date.parse(validNode.certificate.not_after);
  await page.clock.install({ time: expiresAt - 2000 });
  await page.clock.pauseAt(expiresAt - 1001);
  const { dialog, reads, writes } = await mount(page, (route, path) => {
    expect(path).toBe(nodePath(validNode));
    return route.fulfill({ json: validNode });
  });
  await openCertificate(page, "cedar", validNode.name, true);
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  await expect(dialog.getByText("Valid", { exact: true })).toBeVisible();
  await close.focus();

  await page.clock.runFor(999);
  await expect(dialog.getByText("Valid", { exact: true })).toBeVisible();
  await capture(page, "transition-valid");
  await page.clock.runFor(1);
  await expect(dialog.getByText("Expired", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/The certificate expired on 10 Feb 2027/)).toBeVisible();
  await expect(close).toBeFocused();
  expect(reads).toEqual([nodePath(validNode), nodePath(validNode)]);
  expect(writes).toEqual([]);
  await capture(page, "transition-expired");
});

test("A41 loads, retries a failed read, shows expiry and clears details after access is lost", async ({ page }) => {
  await page.clock.setFixedTime(new Date(certificateClock));
  const { promise: pending, resolve: finishPending } = Promise.withResolvers();
  let readsForNode = 0;
  const { dialog, reads, writes, revoke } = await mount(page, async (route, path) => {
    expect(path).toBe(nodePath(expiredNode));
    readsForNode += 1;
    if (readsForNode === 2) {
      await pending;
      return route.fulfill({ status: 503, json: {}, headers: { "x-request-id": "fixture-certificate-read" } });
    }
    if (readsForNode === 4) return route.fulfill({ status: 403, json: {} });
    return route.fulfill({ json: expiredNode });
  });
  const { row, detail, trigger } = await openCertificate(page, "willow", expiredNode.name);
  await expect(dialog.getByRole("status")).toHaveText(`Loading certificate for ${expiredNode.name}…`);
  await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeEnabled();
  await capture(page, "loading");
  finishPending();

  await expect(dialog.getByRole("alert")).toContainText("Could not load the node certificate.");
  await expect(dialog.getByRole("alert")).toContainText("fixture-certificate-read");
  await expectRenderedFont(page, ".node-certificate-drawer code", "IBM Plex Mono");
  await capture(page, "error");
  await dialog.getByRole("button", { name: "Retry", exact: true }).press("Enter");
  await expect(dialog.getByRole("heading", { name: "Node certificate" })).toBeFocused();
  await expect(dialog.getByText("Expired", { exact: true })).toBeVisible();
  await expect(dialog.getByText("23 Dec 2026", { exact: true })).toBeVisible();
  await expect(dialog.getByText("16 Dec 2026", { exact: true })).toBeVisible();
  await capture(page, "expiry");
  await dialog.getByRole("button", { name: "Close node certificate" }).click();
  await expect(trigger).toBeFocused();

  revoke();
  await trigger.press("Enter");
  await page.getByRole("menuitem", { name: "View certificate" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Only administrators can view node certificates.");
  await expect(dialog.getByText(expiredNode.name, { exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Retry" })).toHaveCount(0);
  await capture(page, "permission");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(detail).toHaveCount(0);
  await expect(row).toBeFocused();
  await page.reload();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Only administrators can view nodes.");
  await expect(page.getByRole("button", { name: /Actions for/ })).toHaveCount(0);
  expect(reads).toEqual(Array(4).fill(nodePath(expiredNode)));
  expect(writes).toEqual([]);
});
