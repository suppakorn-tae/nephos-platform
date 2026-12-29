// Exercises A46 from the A8 entry action on the production static export.
import process from "node:process";
import { join } from "node:path";
import { URL } from "node:url";
import { test, expect } from "@playwright/test";

const gib = 1024 ** 3;
const tib = 1024 * gib;
const timestamp = "2026-12-22T02:00:00Z";
const account = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", display_name: "Test Admin", username: "admin",
  kind: "local", is_admin: true, created_at: timestamp,
};

function pool(id, name, node, size, usage, promised, extra = {}) {
  return {
    id, name, node: { id: node, name: node }, size_bytes: size * tib, used_bytes: Math.round(size * tib * usage),
    promised_bytes: Math.round(promised * tib), usage, effective_warn_pct: 80, effective_block_pct: 90,
    effective_disk_overcommit: 2, disk_limit_gib: size * 2048, state: usage >= 0.8 ? "warning" : "healthy",
    etag: '"pool-v1"', ...extra,
  };
}
const primary = pool("p1", "amber-thin", "forge-1", 2, 0.62, 2.6, {
  warn_pct: 80, block_pct: 90, disk_overcommit: 2,
});
const fixtures = [
  primary,
  pool("p2", "copper-thin", "forge-2", 1, 0.84, 1.9),
  pool("p3", "iron-thin", "hestia", 4, 0.41, 3, {
    warn_pct: 70, block_pct: 85, effective_warn_pct: 70, effective_block_pct: 85,
    disk_overcommit: 3, effective_disk_overcommit: 3, disk_limit_gib: 12288,
  }),
  pool("p4", "zinc-thin", "atlas", 1, 0.1, 0.3, { etag: undefined }),
];

async function mockApi(page, state) {
  const status = {
    status: "degraded", quorum: "holds", voters_up: 2, voters: 3, nodes_up: 3, nodes: 4,
    down: [{ node: { id: "atlas", name: "atlas" }, since: timestamp }], nephos_version: "0.3.0",
  };
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: {
    account, is_admin: state.admin, auth: "session", expires_at: timestamp,
  } }));
  await page.route("**/api/v1/me", route => route.fulfill({ json: {
    account, can_create_projects: true, project_limit: { created_projects: 0, over_limit: false },
  } }));
  await page.route("**/api/v1/cluster/status", route => route.fulfill({ json: status }));
  await page.route("**/api/v1/admin/cluster", route => route.fulfill({ json: { status, capacity: {} } }));
  await page.route("**/api/v1/admin/settings", async route => {
    await state.settingsReady;
    return state.refreshFailure === "settings"
      ? route.fulfill({ status: 503, headers: { "X-Request-Id": "settings-503" }, json: {} })
      : route.fulfill({ json: {
        placement: { disk_overcommit: state.ratio }, pools: { warn_pct: 80, block_pct: 90 },
      } });
  });
  await page.route("**/api/v1/admin/storage-pools?*", route => state.refreshFailure === "pools"
    ? route.fulfill({ status: 503, json: {} })
    : route.fulfill({ json: state.list?.(new URL(route.request().url()).searchParams.get("page_token"))
      ?? { items: state.rows, total_size: state.rows.length } }));
  await page.route("**/api/v1/admin/storage-pools/*", route => {
    const request = route.request();
    const headers = request.headers();
    state.writes.push({ method: request.method(), etag: headers["if-match"],
      contentType: headers["content-type"], body: request.postDataJSON() });
    return state.save ? state.save(route) : route.fulfill({ status: 500, json: {} });
  });
}

function editor(page) {
  const dialog = page.getByRole("dialog", { name: "Pool limits" });
  return {
    dialog, warn: dialog.getByLabel("Warn at (%)"), block: dialog.getByLabel("Block new disks at (%)"),
    ratio: dialog.getByLabel("Disk overcommit (×)"), save: dialog.getByRole("button", { name: "Save limits" }),
  };
}

async function capture(page, name) {
  if (!process.env.POOL_LIMITS_SCREENSHOTS) return;
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(process.env.POOL_LIMITS_SCREENSHOTS, `A46-${name}.png`), animations: "disabled" });
}

for (const { name, theme, width, height } of [
  { name: "light", theme: "light", width: 1444, height: 904 },
  { name: "dark", theme: "dark", width: 1444, height: 904 },
  { name: "narrow", theme: "light", width: 320, height: 904 },
]) {
  test(`U13-A46 opens, previews and exits with keyboard access in ${name}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    const state = { admin: true, rows: fixtures, ratio: 2, writes: [] };
    await mockApi(page, state);
    await page.goto("/admin/pools/");
    const entry = page.getByRole("button", { name: "Edit pool limits for amber-thin on forge-1" });
    await expect(entry).toBeVisible();
    await expect(page.getByRole("button", { name: /Edit pool limits for zinc-thin/ })).toHaveCount(0);
    await entry.focus();
    await page.keyboard.press("Enter");

    const { dialog, warn, block, ratio, save } = editor(page);
    await expect(dialog.getByText("amber-thin · forge-1")).toBeVisible();
    await expect(dialog.getByText("62%", { exact: true })).toBeVisible();
    await expect(dialog.getByText("Minimum 1×. Clear to use the cluster default of 2×.")).toBeVisible();
    await expect(warn).toBeFocused();
    await expect(warn).toHaveCSS("outline-style", "solid");
    await expect(warn).toHaveValue("80");
    await expect(save).toBeDisabled();
    await warn.fill("75");
    await page.keyboard.press("Tab");
    await expect(block).toBeFocused();
    await block.fill("88");
    await page.keyboard.press("Tab");
    await expect(ratio).toBeFocused();
    await ratio.fill("1.5");
    await expect(dialog.getByText("2.6 of 3 TiB", { exact: true })).toBeVisible();
    await expect(dialog.getByText("0.4 TiB left under the proposed limit")).toBeInViewport();
    await expect(save).toBeEnabled();
    await expect(page.locator("html")).toHaveCSS("background-color", theme === "dark" ? "rgb(19, 20, 22)" : "rgb(244, 245, 247)");
    expect(await dialog.evaluate(element => {
      const { left, right } = element.getBoundingClientRect();
      return left >= 0 && right <= globalThis.innerWidth && element.scrollWidth <= element.clientWidth &&
        element.querySelector(".pool-limits-body").scrollWidth <= element.clientWidth;
    })).toBe(true);
    await expect(save).toBeInViewport();
    await page.evaluate(() => globalThis.document.fonts.ready);
    if (process.env.POOL_LIMITS_SCREENSHOTS) {
      const devtools = await page.context().newCDPSession(page);
      await devtools.send("DOM.enable");
      await devtools.send("CSS.enable");
      const { root } = await devtools.send("DOM.getDocument");
      const { nodeId } = await devtools.send("DOM.querySelector", {
        nodeId: root.nodeId, selector: ".pool-limits .form-field-label",
      });
      const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.familyName.startsWith("Inter") && font.glyphCount > 0)).toBe(true);
      await page.screenshot({ path: join(process.env.POOL_LIMITS_SCREENSHOTS, `A46-${name}.png`), animations: "disabled" });
    }

    const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
    await page.keyboard.press("Tab");
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(save).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(entry).toBeFocused();
    // Reload with an open edited drawer, without submitting it.
    await page.keyboard.press("Enter");
    await ratio.fill("1.2");
    await page.reload();
    await expect(entry).toBeVisible();
    await expect(dialog).toBeHidden();
    expect(state.writes).toEqual([]);
  });

  test(`U13-A46 retries the initial defaults read with the same draft in ${name}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    const initial = Promise.withResolvers();
    const state = { admin: true, rows: fixtures, ratio: 2, writes: [],
      settingsReady: initial.promise, refreshFailure: "settings" };
    await mockApi(page, state);
    await page.goto("/admin/pools/");
    await page.getByRole("button", { name: /Edit pool limits for amber-thin/ }).click();
    const { dialog, warn, block, ratio, save } = editor(page);
    await expect(dialog.getByText("Loading pool defaults…")).toBeVisible();
    await warn.fill("75");
    await expect(save).toBeDisabled();
    initial.resolve();

    await expect(dialog.getByRole("alert")).toContainText("Request ID settings-503");
    await expect(warn).toHaveValue("75");
    await block.fill("88");
    await expect(save).toBeDisabled();
    await capture(page, `defaults-failed-${name}`);

    const retry = Promise.withResolvers();
    state.settingsReady = retry.promise;
    state.refreshFailure = undefined;
    const retryButton = dialog.getByRole("button", { name: "Retry loading defaults" });
    await retryButton.focus();
    await page.keyboard.press("Enter");
    await expect(warn).toBeFocused();
    await expect(dialog.getByText("Loading pool defaults…")).toBeVisible();
    await ratio.fill("1.5");
    await expect(save).toBeDisabled();
    retry.resolve();
    await expect(save).toBeEnabled();
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    await expect(warn).toHaveValue("75");
    await expect(block).toHaveValue("88");
    await expect(ratio).toHaveValue("1.5");
    expect(state.writes).toEqual([]);
  });

  test(`U13-A46 finds a pool that moved to another page after a conflict in ${name}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    const startsOnSecondPage = theme === "dark";
    const fresh = { ...primary, etag: '"pool-v2"', block_pct: 85, effective_block_pct: 85 };
    const decoy = { ...fixtures[1], name: primary.name, etag: '"other-pool"' };
    const reads = [];
    let moved = false;
    const state = { admin: true, ratio: 2, writes: [], list(token) {
      reads.push(token);
      const poolOnSecondPage = startsOnSecondPage !== moved;
      const currentPool = moved ? fresh : primary;
      return { items: [poolOnSecondPage === Boolean(token) ? currentPool : decoy], total_size: 2,
        next_page_token: token ? null : moved ? "after-change" : "original" };
    }, save(route) {
      if (this.writes.length === 1) {
        moved = true;
        return route.fulfill({ status: 412, json: {} });
      }
      return route.fulfill({ json: { ...fresh, warn_pct: 75, effective_warn_pct: 75 }, headers: { etag: '"pool-v3"' } });
    } };
    await mockApi(page, state);
    await page.goto("/admin/pools/");
    const next = page.getByRole("button", { name: "Next page" });
    const previous = page.getByRole("button", { name: "Previous page" });
    if (startsOnSecondPage) await next.click();
    const entry = page.getByRole("button", { name: "Edit pool limits for amber-thin on forge-1" });
    await entry.click();
    const { dialog, warn, block, save } = editor(page);
    await warn.fill("75");
    const readCount = reads.length;
    await save.click();
    await expect(dialog.getByText("This pool changed. Review the current limits and your draft before saving again.")).toBeVisible();
    await expect(warn).toHaveValue("75");
    await expect(block).toHaveValue("85");
    await expect(save).toBeEnabled();
    expect(reads.slice(readCount)).toEqual(startsOnSecondPage ? [null] : [null, "after-change"]);
    expect(state.writes.map(({ etag }) => etag)).toEqual(['"pool-v1"']);
    await capture(page, `moved-pool-review-${name}`);

    await save.click();
    await expect(dialog).toBeHidden();
    await expect(entry).toBeFocused();
    if (startsOnSecondPage) await expect(previous).toBeEnabled();
    else await expect(previous).toBeDisabled();
    expect(state.writes.map(({ etag, body }) => ({ etag, body }))).toEqual([
      { etag: '"pool-v1"', body: { warn_pct: 75 } },
      { etag: '"pool-v2"', body: { warn_pct: 75 } },
    ]);
  });
}

test("U13-A46 preserves the draft through failed conflict refreshes and saves with the reviewed tag", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1444, height: 904 });
  const state = { admin: true, rows: [primary], ratio: 2, writes: [], save(route) {
    if (this.writes.length === 1) return route.fulfill({
      status: 422, contentType: "application/problem+json", body: JSON.stringify({
        violations: [{ field: "/disk_overcommit", code: "invalid", message: "Review the disk ratio." }],
      }),
    });
    if (this.writes.length === 2) {
      this.rows = [{ ...primary, etag: '"pool-v2"', block_pct: 85, effective_block_pct: 85,
        promised_bytes: 3.5 * tib, used_bytes: 0.5 * tib, usage: 0.25 }];
      this.ratio = 1.75;
      this.refreshFailure = "pools";
      return route.fulfill({ status: 412, json: {} });
    }
    const updated = { ...this.rows[0], warn_pct: 77, effective_warn_pct: 77, disk_overcommit: null,
      effective_disk_overcommit: 1.75, disk_limit_gib: 3584 };
    return route.fulfill({ json: updated, headers: { etag: '"pool-v3"' } });
  } };
  await mockApi(page, state);
  await page.goto("/admin/pools/");
  const entry = page.getByRole("button", { name: /Edit pool limits for amber-thin/ });
  await entry.click();
  const { dialog, warn, block, ratio, save } = editor(page);
  await warn.fill("91");
  await expect(block).toHaveAttribute("aria-invalid", "true");
  await expect(save).toBeDisabled();
  await warn.fill("78");
  await ratio.fill("0.9");
  await expect(ratio).toHaveAttribute("aria-invalid", "true");
  await expect(save).toBeDisabled();
  expect(state.writes).toEqual([]);

  await ratio.fill("1.5");
  await save.click();
  await expect(dialog.getByText("Review the disk ratio.")).toBeVisible();
  await expect(warn).toHaveValue("78");
  await expect(ratio).toHaveValue("1.5");
  await ratio.clear();
  await save.click();
  const refresh = dialog.getByRole("button", { name: "Refresh current limits" });
  const refreshError = dialog.getByRole("alert").filter({ hasText: "Current pool limits could not be refreshed." });
  await expect(refreshError).toBeVisible();
  await expect(refresh).toBeEnabled();
  await expect(save).toBeDisabled();
  await expect(warn).toHaveValue("78");
  await expect(ratio).toHaveValue("");

  state.refreshFailure = "settings";
  await expect(dialog.locator('[tabindex="-1"]').filter({ hasText: "Current pool limits could not be refreshed." })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(refresh).toBeFocused();
  await Promise.all([
    page.waitForResponse(response => response.url().endsWith("/admin/settings") && response.status() === 503),
    page.keyboard.press("Enter"),
  ]);
  await expect(refreshError).toBeVisible();
  await expect(refresh).toBeEnabled();
  await expect(save).toBeDisabled();
  await expect(block).toHaveValue("90");
  await expect(ratio).toHaveValue("");
  expect(state.writes).toHaveLength(2);
  if (process.env.POOL_LIMITS_SCREENSHOTS) {
    await page.evaluate(() => globalThis.document.fonts.ready);
    await page.screenshot({ path: join(process.env.POOL_LIMITS_SCREENSHOTS, "A46-refresh-failed.png"), animations: "disabled" });
  }

  await warn.fill("77");
  await warn.press("Enter");
  expect(state.writes).toHaveLength(2);
  state.refreshFailure = undefined;
  await refresh.click();
  const notice = dialog.getByText("This pool changed. Review the current limits and your draft before saving again.");
  await expect(notice).toBeVisible();
  await expect(dialog.locator('[tabindex="-1"]').filter({ hasText: "This pool changed." })).toBeFocused();
  await expect(warn).toHaveValue("77");
  await expect(block).toHaveValue("85");
  await expect(ratio).toHaveValue("");
  await expect(ratio).toHaveAttribute("placeholder", "1.75");
  await expect(dialog.getByText("25%", { exact: true })).toBeVisible();
  await expect(dialog.getByText("3.5 of 3.5 TiB")).toBeVisible();
  await expect(refresh).toHaveCount(0);
  await expect(save).toBeEnabled();
  expect(state.writes).toHaveLength(2);
  if (process.env.POOL_LIMITS_SCREENSHOTS) {
    await page.screenshot({ path: join(process.env.POOL_LIMITS_SCREENSHOTS, "A46-refresh-review.png"), animations: "disabled" });
  }
  await save.click();
  await expect(dialog).toBeHidden();
  await expect(entry).toBeFocused();
  await expect(page.getByRole("row", { name: /amber-thin/ }).getByText("77%")).toBeVisible();
  const request = (etag, body) => ({ method: "PATCH", etag, contentType: "application/merge-patch+json", body });
  expect(state.writes).toEqual([
    request('"pool-v1"', { warn_pct: 78, disk_overcommit: 1.5 }),
    request('"pool-v1"', { warn_pct: 78, disk_overcommit: null }),
    request('"pool-v2"', { warn_pct: 77, disk_overcommit: null }),
  ]);
});

test("U13-A46 rechecks permission at save and preserves the rejected draft", async ({ page }) => {
  const state = { admin: true, rows: [{ ...fixtures[2], promised_bytes: 5.5 * tib }], ratio: 2.5, writes: [] };
  await mockApi(page, state);
  await page.goto("/admin/pools/");
  await page.getByRole("button", { name: /Edit pool limits for iron-thin/ }).click();
  const { dialog, ratio, save } = editor(page);
  await expect(dialog.getByText("iron-thin · hestia")).toBeVisible();
  await expect(dialog.getByText("41%", { exact: true })).toBeVisible();
  await expect(dialog.getByText("5.5 of 12 TiB")).toBeVisible();
  await ratio.clear();
  await expect(dialog.getByText("5.5 of 10 TiB")).toBeVisible();
  await ratio.fill("1.25");
  await expect(dialog.getByText("0.5 TiB over the proposed limit")).toBeVisible();
  state.admin = false;
  await save.click();
  await expect(dialog.getByRole("alert")).toHaveText("Administrator access is required to save pool limits.");
  await expect(ratio).toHaveValue("1.25");
  await expect(save).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("Storage pool access was refused.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Storage pool access was refused.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Edit pool limits/ })).toHaveCount(0);
  expect(state.writes).toEqual([]);
});
