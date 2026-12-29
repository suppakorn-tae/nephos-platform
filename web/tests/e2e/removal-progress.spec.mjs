/* global document, getComputedStyle, innerWidth */
import { URL } from "node:url";
import { join } from "node:path";
import process from "node:process";
import { expect, test } from "@playwright/test";
import { alternateNode, failedOperation, removalNode, runningOperation, session } from "../fixtures/removal-operations";

const screenshots = process.env.A43_SCREENSHOTS;
test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light", reducedMotion: "reduce" });

async function capture(page, name) {
  if (screenshots) await page.screenshot({ path: join(screenshots, `${name}.png`) });
}

async function openDetails(page, node, operation) {
  await page.clock.setFixedTime(new Date("2026-12-28T08:10:00Z"));
  const writes = [];
  const reads = [];
  const path = `/api/v1/admin/nodes/${node.id}`;
  const mock = {
    observed: operation, readStatus: 200, tag: '"v1"', stale: false, listed: true,
  };
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET") {
      writes.push({ method: request.method(), pathname, tag: request.headers()["if-match"], body: request.postData() });
      if (request.method() !== "DELETE" || pathname !== path) return route.fulfill({ status: 405 });
      if (mock.stale) {
        mock.stale = false;
        mock.tag = '"v2"';
        return route.fulfill({ status: 412, json: {} });
      }
      return route.fulfill({ status: 202, json: { ...operation, state: "queued", steps: [] } });
    }
    if (pathname === "/api/v1/auth/session") return route.fulfill({ json: session(true) });
    if (pathname === "/api/v1/admin/nodes") return route.fulfill({
      json: mock.listed ? { items: [node], total_size: 1 } : { items: [], total_size: 0 },
    });
    if (pathname === path && mock.listed) return route.fulfill({ json: node, headers: { ETag: mock.tag } });
    if (pathname === `/api/v1/operations/${operation.id}`) {
      reads.push(pathname);
      await mock.readGate;
      return route.fulfill({ status: mock.readStatus, json: mock.readStatus === 200 ? mock.observed : {} });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto("/admin/nodes/");
  await page.getByRole("button", { name: node.name, exact: true }).press("Enter");
  const detail = page.getByRole("region", { name: `${node.name} · Details` });
  await expect(detail).toBeVisible();
  const entry = detail.getByRole("button", { name: "Remove node" });
  const confirmation = page.getByRole("alertdialog", { name: `Remove ${node.name}?` });
  const confirm = confirmation.getByRole("button", { name: `Remove ${node.name}` });
  const name = confirmation.getByLabel(`Type ${node.name} to confirm`);
  const dialog = page.getByRole("dialog", { name: "Removal progress" });
  return { writes, reads, mock, path, detail, entry, confirmation, confirm, name, dialog };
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

test("A43 opens after a confirmed removal and restores observed progress after reload", async ({ page }) => {
  const { entry, detail, confirmation, confirm, name, dialog, path, writes, reads, mock } =
    await openDetails(page, removalNode, runningOperation);
  await expect(dialog).toBeHidden();
  await entry.press("Enter");
  await expect(confirmation).toBeVisible();
  await expect(confirm).toBeDisabled();
  await name.fill("different-node");
  await name.press("Enter");
  await expect(confirm).toBeDisabled();
  expect(writes).toEqual([]);
  await name.fill(removalNode.name);
  await capture(page, "a7-confirmation");

  const initialRead = Promise.withResolvers();
  mock.readGate = initialRead.promise;
  await confirm.click();
  await expect(confirmation).toBeHidden();
  const heading = dialog.getByRole("heading", { name: "Removal progress" });
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  const view = dialog.getByRole("button", { name: "View operation" });
  await expect(heading).toBeFocused();
  await expect(dialog.getByText("Queued", { exact: true })).toBeVisible();
  await expect(dialog.locator("code")).toHaveText(runningOperation.id);
  await capture(page, "a43-accepted");
  initialRead.resolve();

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
  const record = page.getByRole("dialog", { name: "Operation details" });
  await expect(record.getByText(runningOperation.created_by.name, { exact: true })).toBeVisible();
  await expect(record.locator("code")).toHaveText(runningOperation.id);
  await record.getByRole("button", { name: "Back to summary" }).click();

  await expectFont(page, ".removal-progress h2", "Inter");
  await expectFont(page, ".removal-progress code", "IBM Plex Mono");
  expect(await dialog.boundingBox()).toEqual({ x: 920, y: 48, width: 520, height: 852 });
  const light = await dialog.evaluate(element => getComputedStyle(element).backgroundColor);
  await capture(page, "light-1440");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => dialog.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(light);
  await capture(page, "dark-1440");
  await page.emulateMedia({ colorScheme: "light" });
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const layoutFits = await dialog.evaluate(element =>
      element.scrollWidth <= innerWidth && element.querySelector(".operations-body").scrollWidth <= innerWidth);
    expect(layoutFits).toBeTruthy();
    for (const control of [close, view]) await expect(control).toBeInViewport();
  }
  expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 900 });
  for (const control of [close, view]) {
    expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  await capture(page, "narrow-320");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(entry).toBeFocused();
  await expect(detail).toBeVisible();
  await expect(entry).toBeDisabled();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "View removal progress" }).click();
  await expect(view).toBeEnabled();

  const beforeReload = reads.length;
  const reloadRead = Promise.withResolvers();
  mock.readGate = reloadRead.promise;
  mock.listed = false;
  mock.observed = {
    ...runningOperation, state: "succeeded",
    steps: runningOperation.steps.map(step => ({ ...step, state: "done" })),
  };
  await page.reload();
  await expect.poll(() => reads.length).toBeGreaterThan(beforeReload);
  await expect(dialog.getByText("Waiting for operation progress…")).toBeVisible();
  await expect(view).toBeDisabled();
  reloadRead.resolve();
  await expect(dialog.getByText("Succeeded", { exact: true })).toBeVisible();
  await expect(dialog.getByText("4 of 4")).toBeVisible();
  await expect(dialog.locator("code")).toHaveText(runningOperation.id);
  await expect(view).toBeEnabled();
  await expect(page.getByText("No nodes on this page.")).toBeVisible();
  await capture(page, "reload-restored");
  expect(writes).toEqual([{ method: "DELETE", pathname: path, tag: '"v1"', body: null }]);
  expect(new Set(reads)).toEqual(new Set([`/api/v1/operations/${runningOperation.id}`]));
});

test("A43 requires fresh confirmation after a stale tag and shows the observed failure", async ({ page }) => {
  const { entry, confirm, name, dialog, path, writes, mock } = await openDetails(page, alternateNode, failedOperation);
  mock.stale = true;
  await entry.click();
  await name.fill(alternateNode.name);
  await confirm.click();
  await expect(page.getByRole("alert").filter({ hasText: "This node changed" })).toBeVisible();
  await expect(name).toHaveValue("");
  await expect(confirm).toBeDisabled();
  expect(writes).toEqual([{ method: "DELETE", pathname: path, tag: '"v1"', body: null }]);

  await name.fill(alternateNode.name);
  await confirm.click();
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

  mock.readStatus = 404;
  await page.reload();
  await expect(failure).toHaveText("This removal operation is unavailable. Retry");
  await expect(dialog.getByText(failedOperation.error.request_id)).toBeHidden();
  await expect(view).toBeDisabled();
  expect(writes).toEqual([
    { method: "DELETE", pathname: path, tag: '"v1"', body: null },
    { method: "DELETE", pathname: path, tag: '"v2"', body: null },
  ]);
});
