// Exercises A8's entry points and owner states on the exported dashboard.
import { chooseOption } from "../choose-option.mjs";
import process from "node:process";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { fixtures, mockApi, primary, tib } from "../fixtures/pool-limits.mjs";

const heading = page => page.getByRole("heading", { name: "Storage pools", exact: true, level: 1 });
const table = page => page.getByRole("table", { name: "Storage pools" });
const edit = page => page.getByRole("button", { name: "Edit pool limits for amber-thin on forge-1" });

async function capture(page, state, fullPage = false) {
  const directory = process.env.STORAGE_POOLS_SCREENSHOTS;
  if (!directory) return;
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(directory, `A8-${state}.png`), animations: "disabled", fullPage });
}

async function expectRenderedFont(page, selector, family) {
  const devtools = await page.context().newCDPSession(page);
  try {
    await devtools.send("DOM.enable");
    await devtools.send("CSS.enable");
    const { root } = await devtools.send("DOM.getDocument");
    const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts.some(font => font.familyName.startsWith(family) && font.glyphCount > 0)).toBe(true);
  } finally {
    await devtools.detach();
  }
}

function trackWrites(page) {
  const writes = [];
  page.on("request", request => {
    if (request.url().includes("/api/v1/") && request.method() !== "GET") writes.push(request.method());
  });
  return writes;
}

for (const [state, theme, width] of [["light", "light", 1444], ["dark", "dark", 1444], ["narrow", "light", 320]]) {
  test(`A8 renders the pools entry and keyboard controls on ${state}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await mockApi(page, { admin: true, rows: fixtures, ratio: 2, writes: [] });
    const writes = trackWrites(page);
    if (state === "narrow") {
      await page.goto("/admin/pools/");
    } else {
      await page.goto("/admin/overview/");
      const entry = page.getByRole("navigation", { name: "Administration navigation" })
        .getByRole("link", { name: "Pools", exact: true });
      await entry.press("Enter");
      await expect(entry).toHaveAttribute("aria-current", "page");
    }

    const defaults = page.getByRole("link", { name: "Edit defaults" });
    const refresh = page.getByRole("button", { name: "Refresh storage pools" });
    const filter = page.getByRole("searchbox", { name: "Filter pools on this page" });
    const node = page.getByRole("combobox", { name: "Filter by node on this page" });
    await expect(heading(page)).toBeVisible();
    await expect(defaults).toHaveAttribute("href", "/admin/placement/");
    await expect(table(page).getByRole("row")).toHaveCount(5);
    await expect(table(page).getByText("2.6 of 4 TiB · 2×")).toBeVisible();
    await expect(table(page).getByText("Warning")).toBeVisible();
    await expect(page.getByText("1–4 of 4")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Rows per page" })).toHaveAttribute("data-value", "25");
    await expect(page.getByRole("button", { name: "Previous page" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Next page" })).toBeDisabled();
    await expect(page.locator("html")).toHaveCSS("background-color", theme === "dark" ? "rgb(19, 20, 22)" : "rgb(244, 245, 247)");
    expect(await page.locator("main").evaluate(element =>
      element.scrollWidth <= element.clientWidth && globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
    await page.mouse.move(0, 0);
    if (state !== "narrow") await page.getByRole("link", { name: "Pools", exact: true }).blur();
    await capture(page, state, state === "narrow");

    if (process.env.STORAGE_POOLS_SCREENSHOTS) {
      await expectRenderedFont(page, ".pools-title h1", "Inter");
    }

    await defaults.focus();
    await page.keyboard.press("Tab");
    await expect(refresh).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(filter).toBeFocused();
    await expect(filter).toHaveCSS("outline-style", "solid");
    await filter.fill("amber");
    await page.keyboard.press("Tab");
    await expect(node).toBeFocused();
    await expect(table(page).getByRole("row")).toHaveCount(2);
    await page.keyboard.press("Tab");
    await expect(edit(page)).toBeFocused();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Pool limits" });
    const warn = dialog.getByLabel("Warn at (%)");
    await expect(warn).toBeFocused();
    await warn.fill("75");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(edit(page)).toBeFocused();
    await expect(filter).toHaveValue("amber");
    await page.keyboard.press("Enter");
    await warn.fill("76");
    await page.reload();
    await expect(table(page).getByRole("row")).toHaveCount(5);
    await expect(dialog).toBeHidden();
    expect(writes).toEqual([]);

    if (state === "light") {
      await defaults.press("Enter");
      await expect(page).toHaveURL(/\/admin\/placement\/$/);
      await expect(page.getByRole("heading", { name: "Placement", level: 1 })).toBeVisible();
      expect(writes).toEqual([]);
    }
  });
}

test("A8 renders loading, error, scoped pagination and denied access", async ({ page }) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const gate = Promise.withResolvers();
  const reads = [];
  const alternate = { ...fixtures[3], name: "archive-pool", state: "unknown", promised_bytes: undefined };
  const state = { admin: true, rows: fixtures, ratio: 2, writes: [], list(token) {
    reads.push(token);
    return token ? { items: [alternate], total_size: 4 }
      : { items: fixtures.slice(0, 3), total_size: 4, next_page_token: "after-rack" };
  } };
  await mockApi(page, state);
  await page.route("**/api/v1/admin/storage-pools?*", async route => {
    await gate.promise;
    if (state.refreshFailure === "pools") {
      return route.fulfill({ status: 503, headers: { "X-Request-Id": "list-pools-503" }, json: {} });
    }
    await route.fallback();
  });
  const writes = trackWrites(page);
  await page.goto("/admin/pools/");
  await expect(page.getByRole("status")).toHaveText("Loading storage pools…");
  await expect(table(page)).toBeHidden();
  await capture(page, "loading");
  state.refreshFailure = "pools";
  gate.resolve();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Storage pools could not be loaded.");
  await expect(page.getByText("list-pools-503")).toBeVisible();
  await capture(page, "error");
  if (process.env.STORAGE_POOLS_SCREENSHOTS) {
    await expectRenderedFont(page, ".pools-main .read-error code", "IBM Plex Mono");
  }
  await page.getByRole("button", { name: "Retry" }).focus();
  state.refreshFailure = undefined;
  await page.keyboard.press("Enter");

  const filter = page.getByRole("searchbox");
  const node = page.getByRole("combobox", { name: "Filter by node on this page" });
  await chooseOption(node, "hestia");
  await expect(table(page).getByRole("rowheader")).toHaveText("iron-thin");
  await filter.fill("amber");
  await expect(page.getByText("No pools match these filters on this page.")).toBeVisible();
  await filter.clear();
  await chooseOption(page.getByRole("combobox", { name: "Rows per page" }), "10");
  const next = page.getByRole("button", { name: "Next page" });
  await next.press("Enter");
  await expect(table(page).getByRole("rowheader")).toHaveText("archive-pool");
  await expect(page.getByText("4–4 of 4")).toBeVisible();
  await expect(table(page).getByRole("cell", { name: "Unknown", exact: true }).first()).toBeVisible();
  await expect(node).toHaveAttribute("data-value", "");
  await expect(page.getByRole("button", { name: /Edit pool limits/ })).toHaveCount(0);
  await expect(next).toBeDisabled();
  expect(reads.at(-1)).toBe("after-rack");
  await page.getByRole("button", { name: "Previous page" }).press("Enter");
  await expect(table(page).getByRole("rowheader")).toHaveCount(3);

  state.admin = false;
  const beforeDenial = reads.length;
  await page.getByRole("button", { name: "Refresh storage pools" }).press("Enter");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Storage pool access was refused.");
  await expect(table(page)).toBeHidden();
  await expect(page.getByRole("link", { name: "Edit defaults" })).toBeHidden();
  expect(reads).toHaveLength(beforeDenial);
  expect(writes).toEqual([]);
  await capture(page, "permission");
});

test("A8 keeps the selected pool and draft for explicit review after 412", async ({ page }) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const state = { admin: true, rows: fixtures, ratio: 2, writes: [], save(route) {
    this.rows = [{ ...primary, etag: '"pool-v2"', block_pct: 86, effective_block_pct: 86,
      usage: 0.5, used_bytes: tib }, ...fixtures.slice(1)];
    return route.fulfill({ status: 412, json: {} });
  } };
  await mockApi(page, state);
  await page.goto("/admin/pools/");
  await edit(page).press("Enter");
  const dialog = page.getByRole("dialog", { name: "Pool limits" });
  const warn = dialog.getByLabel("Warn at (%)");
  await warn.fill("75");
  await dialog.getByRole("button", { name: "Save limits" }).press("Enter");
  const review = dialog.getByText("This pool changed. Review the current limits and your draft before saving again.");
  await expect(review).toBeVisible();
  await expect(dialog.getByLabel("Block new disks at (%)")).toHaveValue("86");
  await expect(warn).toHaveValue("75");
  await expect(dialog.locator('[tabindex="-1"]').filter({ hasText: "This pool changed." })).toBeFocused();
  expect(state.writes.map(({ etag, body }) => ({ etag, body }))).toEqual([
    { etag: '"pool-v1"', body: { warn_pct: 75 } },
  ]);
  await capture(page, "412-review");
  await page.keyboard.press("Escape");
  await expect(edit(page)).toBeFocused();
  await expect(table(page).getByText("50%", { exact: true })).toBeVisible();
  await page.reload();
  await expect(dialog).toBeHidden();
  await expect(table(page).getByText("86%", { exact: true })).toBeVisible();
  expect(state.writes).toHaveLength(1);
});
