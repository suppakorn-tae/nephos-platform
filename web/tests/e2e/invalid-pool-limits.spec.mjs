// Opens A47 from A8 and exercises recovery on the static export.
import { join } from "node:path";
import process from "node:process";
import { test, expect } from "@playwright/test";
import { fixtures, mockApi, primary, tib } from "../fixtures/pool-limits.mjs";

function review(page) {
  return page.getByRole("dialog", { name: "Invalid pool limits" });
}

async function openEditor(page, state) {
  await mockApi(page, state);
  await page.goto("/admin/pools/");
  const entry = page.getByRole("button", { name: /Edit pool limits for amber-thin/ });
  await expect(entry).toBeVisible();
  await entry.focus();
  await page.keyboard.press("Enter");
  const editor = page.getByRole("dialog", { name: "Pool limits", exact: true });
  const warn = editor.getByLabel("Warn at (%)");
  await expect(warn).toBeFocused();
  await expect(editor.getByText(/Minimum 1×. Clear to use/)).toBeVisible();
  return { entry, editor, warn, block: editor.getByLabel("Block new disks at (%)"),
    save: editor.getByRole("button", { name: "Save limits" }) };
}

async function capture(page, name) {
  if (!process.env.INVALID_POOL_LIMITS_SCREENSHOTS) return;
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(process.env.INVALID_POOL_LIMITS_SCREENSHOTS, `A47-${name}.png`), animations: "disabled" });
}

for (const { name, theme, width } of [
  { name: "light", theme: "light", width: 1444 },
  { name: "dark", theme: "dark", width: 1444 },
  { name: "narrow", theme: "light", width: 320 },
]) {
  test(`A47 compares draft and saved limits and exits in ${name}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 904 });
    const changed = theme === "dark";
    const rows = changed ? [{ ...primary, warn_pct: 65, block_pct: 94 }, ...fixtures.slice(1)] : fixtures;
    const state = { admin: true, rows, ratio: 2, writes: [] };
    const { entry, editor, warn, block, save } = await openEditor(page, state);
    await warn.fill(changed ? "83" : "90");
    await block.fill(changed ? "79" : "80");
    await expect(save).toBeDisabled();
    await page.keyboard.press("Tab");
    await expect(editor.getByRole("button", { name: "Review invalid limits" })).toBeFocused();
    await page.keyboard.press("Enter");

    const drawer = review(page);
    const title = drawer.getByRole("heading", { name: "Invalid pool limits" });
    await expect(title).toBeFocused();
    await expect(drawer.getByRole("alert")).toContainText("Limits are out of order");
    await expect(drawer.getByText(changed ? "65% and 94%" : "80% and 90%")).toBeVisible();
    const tracks = drawer.locator(".pool-limits-track");
    expect(await tracks.evaluateAll(elements => elements.map(element => {
      const fill = element.firstElementChild.getBoundingClientRect().width;
      return Math.round(100 * fill / element.getBoundingClientRect().width);
    }))).toEqual(changed ? [79, 83] : [80, 90]);
    await expect(page.locator("html")).toHaveCSS("background-color", theme === "dark" ? "rgb(19, 20, 22)" : "rgb(244, 245, 247)");
    expect(await drawer.evaluate(element => element.scrollWidth <= element.clientWidth &&
      element.getBoundingClientRect().width <= globalThis.innerWidth)).toBe(true);
    const exit = drawer.getByRole("button", { name: "Close", exact: true });
    const edit = drawer.getByRole("button", { name: "Edit pool limits" });
    await expect(exit).toBeInViewport();
    await expect(edit).toBeInViewport();
    if (name === "light") {
      await page.evaluate(() => globalThis.document.fonts.ready);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#invalid-pool-limits-title" });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts).toEqual([expect.objectContaining({ familyName: "Inter Variable", isCustomFont: true })]);
      await cdp.detach();
    }
    await capture(page, name);

    await page.keyboard.press("Tab");
    await expect(drawer.getByRole("button", { name: "Close invalid pool limits" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(exit).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(edit).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(warn).toBeFocused();
    await expect(warn).toHaveValue(changed ? "83" : "90");
    await expect(block).toHaveValue(changed ? "79" : "80");
    await editor.getByRole("button", { name: "Review invalid limits" }).click();
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(entry).toBeFocused();
    await expect(page.getByRole("row", { name: /amber-thin/ })).toContainText(changed ? "65%" : "80%");

    await page.keyboard.press("Enter");
    await warn.fill("99");
    await editor.getByRole("button", { name: "Review invalid limits" }).click();
    await expect(drawer).toBeVisible();
    await page.reload();
    await expect(entry).toBeVisible();
    await expect(drawer).toBeHidden();
    expect(state.writes).toEqual([]);
  });
}

test("A47 reports observed validation and stale capacity without replay", async ({ page }) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  const state = { admin: true, rows: fixtures, ratio: 2, writes: [], save(route) {
    if (this.writes.length === 1) return route.fulfill({
      status: 422, contentType: "application/problem+json", json: {
        violations: [{ field: "/warn_pct", code: "invalid", message: "The inherited warning level has changed." }],
      },
    });
    this.rows = [{ ...primary, promised_bytes: 3.5 * tib }, ...fixtures.slice(1)];
    return route.fulfill({ status: 409, contentType: "application/problem+json", json: {
      detail: "Promised capacity has changed. Review the current commitment before saving again.",
    } });
  } };
  const { editor, warn, save } = await openEditor(page, state);
  await warn.fill("75");
  await save.click();
  const drawer = review(page);
  await expect(drawer.getByRole("alert")).toContainText("The inherited warning level has changed.");
  await capture(page, "invalid-threshold");
  await drawer.getByRole("button", { name: "Edit pool limits" }).click();
  await expect(warn).toHaveValue("75");
  await warn.fill("76");
  await editor.getByLabel("Disk overcommit (×)").fill("1.5");
  await save.click();
  await expect(drawer.getByRole("alert")).toContainText("Promised capacity has changed.");
  await capture(page, "stale-capacity");
  await drawer.getByRole("button", { name: "Refresh current limits" }).click();
  await expect(editor.getByText(/Review the current limits, capacity and your draft/)).toBeVisible();
  await expect(editor.getByText("0.5 TiB over the proposed limit")).toBeVisible();
  await expect(warn).toHaveValue("76");
  expect(state.writes.map(({ etag, body }) => ({ etag, body }))).toEqual([
    { etag: '"pool-v1"', body: { warn_pct: 75 } },
    { etag: '"pool-v1"', body: { warn_pct: 76, disk_overcommit: 1.5 } },
  ]);
  await page.reload();
  await expect(editor).toBeHidden();
  expect(state.writes).toHaveLength(2);
});

test("A47 retains Close after administrator permission is revoked", async ({ page }) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  const state = { admin: true, rows: fixtures, ratio: 2, writes: [] };
  const { warn, save } = await openEditor(page, state);
  await warn.fill("75");
  state.admin = false;
  await save.click();
  const drawer = review(page);
  await expect(drawer.getByRole("heading", { name: "Invalid pool limits" })).toBeFocused();
  await expect(drawer.getByRole("alert")).toContainText("Administrator access is required to save pool limits.");
  await expect(drawer.getByRole("button", { name: "Edit pool limits" })).toHaveCount(0);
  await capture(page, "permission");
  await drawer.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByText("Storage pool access was refused.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Storage pool access was refused.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Edit pool limits/ })).toHaveCount(0);
  expect(state.writes).toEqual([]);
});
