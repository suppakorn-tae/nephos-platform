// Exercises A59 through A15 in the static export using synthetic catalog responses.
/* global document, getComputedStyle, innerWidth */
import { env } from "node:process";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";

const account = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", username: "admin", display_name: "Admin", kind: "local" };
const large = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", series: "n1", name: "large", full_name: "n1.large", millivcpu: 4000, ram_mib: 8192, workload_count: 0, etag: '"v1"' };
const nano = { ...large, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b03", series: "edge", name: "nano", full_name: "edge.nano", millivcpu: 125, ram_mib: 512 };
const small = { ...large, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b04", name: "small", full_name: "n1.small", millivcpu: 1000, ram_mib: 1024, workload_count: 13 };
const catalog = [small, large, nano];

async function openCatalog(page, { session, rows, remove }) {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/api/v1/auth/session", route => route.fulfill({
    json: { auth: "session", is_admin: session(), expires_at: "2028-01-01T00:00:00Z", account },
  }));
  await page.route("**/api/v1/sizes**", async route => {
    const items = await rows();
    return route.fulfill({ json: { items, total_size: items.length } });
  });
  await page.route("**/api/v1/admin/sizes/**", remove);
  await page.goto("/admin/sizes/");
}

async function capture(page, name) {
  if (!env.A59_EVIDENCE_DIR) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${env.A59_EVIDENCE_DIR}/${name}.png` });
}

test("A59 opens from the selected row and restores focus without writes", async ({ page }) => {
  let admin = true;
  let rows = catalog;
  const writes = [];
  await openCatalog(page, {
    session: () => admin, rows: () => rows,
    remove: route => { writes.push(route.request().method()); return route.abort(); },
  });
  const filter = page.getByPlaceholder("Filter sizes");
  const trigger = page.getByRole("button", { name: "Delete n1.large" });
  const dialog = page.getByRole("alertdialog");
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  const remove = dialog.getByRole("button", { name: "Delete size" });
  const close = dialog.getByRole("button", { name: "Close" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveAccessibleName("Remove n1.large from the picker?");
  await expect(dialog).toHaveAccessibleDescription("This size will disappear from the catalog. Existing allocations stay unchanged.");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(remove).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(cancel).toBeFocused();
  await expect(close).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box).toMatchObject({ x: 460, width: 520 });
  expect(Math.abs(box.y + box.height / 2 - 450)).toBeLessThan(1);
  await capture(page, "light-1440");
  await capture(page, "confirmation");

  const cdp = await page.context().newCDPSession(page);
  await page.evaluate(() => document.fonts.ready);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#remove-size-title" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts).toEqual(expect.arrayContaining([expect.objectContaining({ familyName: expect.stringMatching(/^Inter(?: Variable)?$/), isCustomFont: true })]));
  await cdp.detach();

  const light = await dialog.evaluate(element => getComputedStyle(element).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => dialog.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(light);
  await capture(page, "dark-1440");
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth && document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    for (const button of [close, cancel, remove]) {
      const bounds = await button.boundingBox();
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(800);
    }
  }
  await capture(page, "dark-320");
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(() => dialog.evaluate(element => getComputedStyle(element).backgroundColor)).toBe(light);
  await capture(page, "light-320");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await filter.fill("n1.large");
  for (const exit of [cancel, close]) {
    await trigger.click();
    await exit.click();
    await expect(trigger).toBeFocused();
    await expect(filter).toHaveValue("n1.large");
  }
  await trigger.click();
  await expect(dialog).toBeVisible();
  admin = false;
  rows = [nano];
  await page.reload();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete edge.nano" })).toBeDisabled();
  expect(writes).toEqual([]);
});

test("A59 refreshes after 412 and requires a new confirmation with the fresh ETag", async ({ page }) => {
  let rows = catalog;
  const requests = [];
  const { promise: holdRefresh, resolve: releaseRefresh } = Promise.withResolvers();
  await openCatalog(page, {
    session: () => true,
    rows: async () => {
      if (requests.length === 1) await holdRefresh;
      return rows;
    },
    remove: route => {
      const request = route.request();
      requests.push({
        method: request.method(), path: new URL(request.url()).pathname,
        tag: request.headers()["if-match"], body: request.postData(),
      });
      if (requests.length === 1) {
        rows = [small, { ...large, ram_mib: 12288, etag: '"v2"' }, nano];
        return route.fulfill({ status: 412, json: {} });
      }
      rows = [small, nano];
      return route.fulfill({ status: 204 });
    },
  });
  await page.getByRole("button", { name: "Delete n1.large" }).click();
  const dialog = page.getByRole("alertdialog");
  const remove = dialog.getByRole("button", { name: "Delete size" });
  await remove.click();
  try {
    await expect(dialog.getByRole("button", { name: "Deleting…" })).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
  } finally {
    releaseRefresh();
  }
  await expect(dialog.getByText("Previously reviewed")).toBeVisible();
  await expect(dialog.getByText(/12288 MiB RAM/)).toBeVisible();
  await expect(dialog.locator(".remove-size-feedback")).toBeFocused();
  expect(requests).toHaveLength(1);
  await capture(page, "412-review");
  await remove.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("rowheader", { name: "n1.large" })).toHaveCount(0);
  await expect(page.getByPlaceholder("Filter sizes")).toBeFocused();
  expect(requests).toEqual(['"v1"', '"v2"'].map(tag => ({
    method: "DELETE", path: `/api/v1/admin/sizes/${large.id}`, tag, body: null,
  })));
});

test("A59 keeps failures and lost permissions visible and blocks additional writes", async ({ page }) => {
  let admin = true;
  const requests = [];
  await openCatalog(page, {
    session: () => admin, rows: () => catalog,
    remove: route => {
      requests.push(new URL(route.request().url()).pathname);
      return route.fulfill({ status: admin ? 409 : 403, json: {} });
    },
  });
  const dialog = page.getByRole("alertdialog");
  const remove = dialog.getByRole("button", { name: "Delete size" });
  await page.getByRole("button", { name: "Delete n1.small" }).click();
  await expect(dialog.getByRole("alert")).toContainText("13 workloads use this size");
  await expect(remove).toBeDisabled();
  expect(requests).toEqual([]);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Delete n1.large" }).click();
  await remove.click();
  await expect(dialog.getByRole("alert")).toContainText("the server reported a conflict");
  await expect(dialog.locator(".remove-size-feedback")).toBeFocused();
  await expect(remove).toBeDisabled();
  await capture(page, "failure");
  await page.keyboard.press("Escape");

  const alternate = page.getByRole("button", { name: "Delete edge.nano" });
  await alternate.click();
  await expect(dialog).toHaveAccessibleName("Remove edge.nano from the picker?");
  admin = false;
  await remove.click();
  await expect(dialog.getByRole("alert")).toHaveText("Only administrators can delete sizes.");
  await expect(remove).toBeDisabled();
  await capture(page, "permission");
  await page.keyboard.press("Escape");
  await expect(alternate).toBeDisabled();
  await expect(page.getByPlaceholder("Filter sizes")).toBeFocused();
  expect(requests).toEqual([large, nano].map(size => `/api/v1/admin/sizes/${size.id}`));
});

test("A59 blocks retry when the refreshed size no longer has a usable version", async ({ page }) => {
  let refreshed = false;
  let writes = 0;
  await openCatalog(page, {
    session: () => true,
    rows: () => refreshed ? [nano] : catalog,
    remove: route => {
      writes++;
      refreshed = true;
      return route.fulfill({ status: 412, json: {} });
    },
  });
  await page.getByRole("button", { name: "Delete n1.large" }).click();
  const dialog = page.getByRole("alertdialog");
  const remove = dialog.getByRole("button", { name: "Delete size" });
  await remove.click();
  await expect(dialog.getByRole("alert")).toContainText("Could not verify this size and its version");
  await expect(remove).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByPlaceholder("Filter sizes")).toBeFocused();
  expect(writes).toBe(1);
});
