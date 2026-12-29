// Exercises the G15 SSH keys route in a real browser against stubbed API reads.
import { join } from "node:path";
import process from "node:process";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";

// Freeze the browser clock so relative "Today/Yesterday" labels do not depend on when CI runs.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-26T12:00:00Z") });
});

const KEYS = [
  {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", name: "laptop",
    public_key: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIK7v9mQ2 tae@laptop",
    fingerprint: "SHA256:q3Vt…8fPz", type: "ed25519",
    created_at: "2026-10-02T09:00:00Z", last_used_at: "2026-12-26T09:00:00Z", etag: '"key-1"',
  },
  {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", name: "desktop",
    public_key: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIK7v9mQ2 tae@desktop",
    fingerprint: "SHA256:Lk2a…0QwE", type: "ed25519",
    created_at: "2026-09-14T09:00:00Z", last_used_at: "2026-12-25T10:00:00Z", etag: '"key-2"',
  },
  {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b03", name: "ci-bot",
    public_key: "ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABgQD ci-bot",
    fingerprint: "SHA256:7hYc…mR1s", type: "rsa 4096",
    created_at: "2026-09-01T09:00:00Z", last_used_at: null, etag: '"key-3"',
  },
];
const ALTERNATE = [
  {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b04", name: "tablet",
    public_key: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIK7v9mQ2 tae@tablet",
    fingerprint: "SHA256:Zx11…ab22", type: "ed25519",
    created_at: "2026-12-20T09:00:00Z", last_used_at: "2026-12-23T09:00:00Z", etag: '"key-4"',
  },
  {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b05", name: "backup",
    public_key: "ecdsa-sha2-nistp256 AAAAE2VjZHNhLXNoYTItbmlzdHAyNTY backup",
    fingerprint: "SHA256:Cd33…ef44", type: "ecdsa-sha2-nistp256",
    created_at: "2026-08-02T09:00:00Z", last_used_at: null, etag: '"key-5"',
  },
];

const rowOf = (page, name) => page.getByRole("list", { name: "SSH keys" }).getByRole("listitem")
  .filter({ hasText: name });
const focusedLabel = page => page.evaluate(() => {
  const el = globalThis.document.activeElement;
  return el?.id || el?.getAttribute("aria-label") || el?.innerText || "";
});

// Stubs the whole API surface the G15 owner layer calls and records every read and mutation.
async function openRoutedSshKeys(page, { rows, readStatus = 200 } = {}) {
  const control = { readStatus, failDelete: undefined };
  const state = { rows: rows.map(row => ({ ...row })), deletes: [], reads: 0, details: [], queries: [], writes: [] };
  // The clipboard is stubbed so the copy announcement stays deterministic in headless Chromium.
  await page.addInitScript(() => {
    globalThis.__copied = [];
    Object.defineProperty(globalThis.navigator, "clipboard", {
      configurable: true,
      value: { writeText: async text => { globalThis.__copied.push(text); } },
    });
  });
  await page.route("**/api/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const { pathname } = url;
    if (pathname.startsWith("/api/v1/me/ssh-keys") && request.method() !== "GET") {
      state.writes.push(request.method());
    }
    if (pathname === "/api/v1/me/ssh-keys" && request.method() === "GET") {
      state.reads++;
      state.queries.push(url.searchParams);
      if (control.readStatus !== 200) {
        return route.fulfill({ status: control.readStatus, contentType: "application/json", body: "{}" });
      }
      const order = url.searchParams.get("order_by") === "name desc" ? -1 : 1;
      const sorted = [...state.rows].sort((a, b) => order * a.name.localeCompare(b.name));
      const size = Number(url.searchParams.get("page_size") ?? 50);
      const start = Number(url.searchParams.get("page_token") ?? 0);
      const items = sorted.slice(start, start + size);
      const next = start + size < sorted.length ? String(start + size) : null;
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ items, total_size: sorted.length, next_page_token: next }),
      });
    }
    if (pathname.startsWith("/api/v1/me/ssh-keys/") && request.method() === "GET") {
      const id = decodeURIComponent(pathname.split("/").pop());
      state.details.push(id);
      await control.detailGate;
      if (control.detailStatus) {
        return route.fulfill({
          status: control.detailStatus, headers: { "X-Request-Id": "req-g20" }, json: {},
        });
      }
      const row = control.detailResponse ?? state.rows.find(entry => entry.id === id);
      if (!row) {
        return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
      }
      return route.fulfill({
        contentType: "application/json", headers: { ETag: row.etag }, body: JSON.stringify(row),
      });
    }
    if (pathname.startsWith("/api/v1/me/ssh-keys/") && request.method() === "DELETE") {
      const id = decodeURIComponent(pathname.split("/").pop());
      const row = state.rows.find(entry => entry.id === id);
      const headers = request.headers();
      state.deletes.push({ id, headers });
      // Honest optimistic concurrency: a stale If-Match or a forced refusal loses with 412.
      const mismatched = headers["if-match"] !== undefined && row !== undefined && headers["if-match"] !== row.etag;
      if (control.failDelete !== undefined || mismatched) {
        return route.fulfill({
          status: control.failDelete ?? 412,
          headers: { "Content-Type": "application/problem+json" },
          body: JSON.stringify({ type: "about:blank", status: control.failDelete ?? 412 }),
        });
      }
      state.rows = state.rows.filter(entry => entry.id !== id);
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
  await page.goto("/account/ssh-keys/");
  // The panel heading also reads "SSH keys" while loading; the page title is level 1.
  await expect(page.getByRole("heading", { name: "SSH keys", exact: true, level: 1 })).toBeVisible();
  return { state, control };
}

test("the routed screen renders the directory from stubbed reads and never mutates on reload", async ({ page }) => {
  const { state } = await openRoutedSshKeys(page, { rows: KEYS });
  await expect(page.getByRole("heading", { name: /SSH keys \(3\)/ })).toBeVisible();
  await expect(page.getByText("Public keys you can put on new Orbs. Nephos never stores a private key.")).toBeVisible();
  const laptop = rowOf(page, "laptop");
  await expect(laptop.getByText("ed25519", { exact: true })).toBeVisible();
  await expect(laptop.getByText("SHA256:q3Vt…8fPz")).toBeVisible();
  await expect(laptop.getByText("2 Oct 2026")).toBeVisible();
  await expect(laptop.getByText("Today")).toBeVisible();
  await expect(rowOf(page, "desktop").getByText("Yesterday")).toBeVisible();
  await expect(rowOf(page, "ci-bot").getByText("Never")).toBeVisible();
  await expect(rowOf(page, "ci-bot").getByText("rsa 4096")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "1–3 of 3 · Page 1" })).toBeVisible();
  // G16 owns the add-key flow and createSshKey; the entry is enabled and opens the drawer.
  await expect(page.getByRole("button", { name: "+ Add SSH key" })).toBeEnabled();
  expect(state.deletes).toEqual([]);
  await page.reload();
  await expect(page.getByRole("heading", { name: /SSH keys \(3\)/ })).toBeVisible();
  expect(state.deletes).toEqual([]);
});

test("a different dataset changes every row, reading and count", async ({ page }) => {
  await openRoutedSshKeys(page, { rows: ALTERNATE });
  await expect(page.getByRole("heading", { name: /SSH keys \(2\)/ })).toBeVisible();
  const tablet = rowOf(page, "tablet");
  await expect(tablet.getByText("ed25519", { exact: true })).toBeVisible();
  await expect(tablet.getByText("20 Dec 2026")).toBeVisible();
  await expect(tablet.getByText("3 days ago")).toBeVisible();
  await expect(rowOf(page, "backup").getByText("ecdsa-sha2-nistp256")).toBeVisible();
  await expect(rowOf(page, "backup").getByText("Never")).toBeVisible();
  await expect(rowOf(page, "backup").getByText("2 Aug 2026")).toBeVisible();
});

test("filter narrows the loaded page and distinguishes no-match from empty", async ({ page }) => {
  await openRoutedSshKeys(page, { rows: KEYS });
  const filter = page.getByPlaceholder("Filter keys");
  await filter.fill("desk");
  await expect(page.getByRole("list", { name: "SSH keys" }).getByRole("listitem")).toHaveCount(1);
  await expect(rowOf(page, "desktop")).toBeVisible();
  await filter.fill("zz");
  await expect(page.getByRole("status").filter({ hasText: "No keys match this filter." })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(filter).toHaveValue("");
  await expect(page.getByRole("list", { name: "SSH keys" }).getByRole("listitem")).toHaveCount(3);
});

test("sort toggles the name order and re-reads with order_by", async ({ page }) => {
  const { state } = await openRoutedSshKeys(page, { rows: KEYS });
  await expect(page.getByRole("heading", { name: /SSH keys \(3\)/ })).toBeVisible();
  expect(state.queries.at(-1).get("order_by")).toBe("name asc");
  await page.getByRole("button", { name: "Sort by name, ascending" }).click();
  await expect(page.getByRole("button", { name: "Sort by name, descending" })).toBeVisible();
  await expect.poll(() => state.queries.at(-1).get("order_by")).toBe("name desc");
  // Descending name order puts laptop first; ci-bot moves to the end.
  const first = page.getByRole("list", { name: "SSH keys" }).getByRole("listitem").first();
  await expect(first).toContainText("laptop");
  await expect(page.getByRole("list", { name: "SSH keys" }).getByRole("listitem").last()).toContainText("ci-bot");
});

test("rows per page and cursor paging emit their owner callbacks", async ({ page }) => {
  const many = Array.from({ length: 12 }, (_, index) => ({
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a20" + String(index).padStart(2, "0"),
    name: "key-" + String(index).padStart(2, "0"),
    public_key: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIK7v9mQ2 key-" + index,
    fingerprint: "SHA256:aa" + String(index).padStart(2, "0") + "bb…cc",
    type: "ed25519",
    created_at: "2026-10-02T09:00:00Z",
    last_used_at: null,
    etag: '"key-' + index + '"',
  }));
  await openRoutedSshKeys(page, { rows: many });
  await expect(page.getByRole("status").filter({ hasText: "1–12 of 12 · Page 1" })).toBeVisible();
  await page.getByLabel("Rows per page").selectOption("10");
  await expect(page.getByRole("status").filter({ hasText: "1–10 of 12 · Page 1" })).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("status").filter({ hasText: "11–12 of 12 · Page 2" })).toBeVisible();
  await expect(page.getByRole("list", { name: "SSH keys" }).getByRole("listitem")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Next" })).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("button", { name: "Previous" }).click();
  await expect(page.getByRole("status").filter({ hasText: "1–10 of 12 · Page 1" })).toBeVisible();
});

test("View key opens the G20 drawer from getSshKey and Escape restores focus", async ({ page }) => {
  const { state } = await openRoutedSshKeys(page, { rows: KEYS });
  const trigger = page.getByRole("button", { name: "Actions for laptop" });
  await trigger.press("Enter");
  const menu = page.getByRole("menu", { name: "Actions for laptop" });
  await expect(menu.getByRole("menuitem", { name: "View key" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Copy public key" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Remove key" })).toBeVisible();
  const entry = menu.getByRole("menuitem", { name: "View key" });
  await expect(entry).toBeFocused();
  await entry.press("Enter");
  const drawer = page.getByRole("dialog", { name: "SSH key details" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("heading", { name: "SSH key details" })).toBeVisible();
  await expect(drawer.getByText("Personal SSH keys")).toBeVisible();
  await expect.poll(() => state.details).toEqual([KEYS[0].id]);
  await expect(drawer.getByText("laptop", { exact: true })).toBeVisible();
  await expect(drawer.getByText("ed25519", { exact: true })).toBeVisible();
  await expect(drawer.getByText("SHA256:q3Vt…8fPz")).toBeVisible();
  await expect(drawer.getByText("2 Oct 2026")).toBeVisible();
  await expect(drawer.getByText("Today")).toBeVisible();
  await expect(drawer.getByText("This key is available when you create an Orb. Nephos keeps only the public key.")).toBeVisible();
  const headerClose = drawer.getByRole("button", { name: "Close details" });
  const footerClose = drawer.getByRole("button", { name: "Close", exact: true });
  await expect(headerClose).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(footerClose).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(headerClose).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(footerClose).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await entry.click();
  await expect(drawer.getByText("laptop", { exact: true })).toBeVisible();
  await page.reload();
  await expect(trigger).toBeVisible();
  await expect(drawer).toBeHidden();
  expect(state.details).toEqual([KEYS[0].id, KEYS[0].id]);
  expect(state.writes).toEqual([]);
});

test("G20 follows the detail read through loading, retry, updated values and denied access", async ({ page }) => {
  const { state, control } = await openRoutedSshKeys(page, { rows: ALTERNATE });
  const trigger = page.getByRole("button", { name: "Actions for backup" });
  const entry = page.getByRole("menuitem", { name: "View key" });
  const drawer = page.getByRole("dialog", { name: "SSH key details" });
  const footerClose = drawer.getByRole("button", { name: "Close", exact: true });
  const retry = drawer.getByRole("button", { name: "Retry" });
  const gate = Promise.withResolvers();
  control.detailGate = gate.promise;
  control.detailStatus = 500;
  await trigger.click();
  await entry.click();
  await expect(drawer.getByRole("status")).toHaveText("Loading SSH key…");
  await expect(drawer.locator("dl")).toBeHidden();
  gate.resolve();
  await expect(drawer.getByRole("alert")).toContainText("Couldn’t load SSH key details.");
  await expect(drawer.getByText("req-g20")).toBeVisible();
  await expect(retry).toBeVisible();
  control.detailStatus = undefined;
  control.detailResponse = { ...ALTERNATE[1], name: "backup-updated", fingerprint: "SHA256:updated",
    type: "rsa 4096", created_at: "2026-09-10T09:00:00Z", last_used_at: null };
  await retry.click();
  await expect(drawer.getByRole("button", { name: "Close details" })).toBeFocused();
  for (const value of ["backup-updated", "SHA256:updated", "rsa 4096", "10 Sep 2026", "Never"]) {
    await expect(drawer.getByText(value, { exact: true })).toBeVisible();
  }
  await footerClose.click();
  await expect(trigger).toBeFocused();
  for (const status of [403, 404]) {
    control.detailStatus = status;
    await trigger.click();
    await entry.click();
    await expect(drawer.getByRole("alert")).toContainText("This SSH key is unavailable.");
    await expect(drawer.locator("dl")).toBeHidden();
    await expect(retry).toBeHidden();
    await footerClose.click();
    await expect(trigger).toBeFocused();
  }
  expect(state.details).toEqual(Array(4).fill(ALTERNATE[1].id));
  expect(state.writes).toEqual([]);
});

for (const colorScheme of ["light", "dark"]) {
  test("G20 fits desktop and 320px in " + colorScheme, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    const { control } = await openRoutedSshKeys(page, { rows: KEYS });
    const fingerprint = "SHA256:" + "u".repeat(43);
    control.detailResponse = { ...KEYS[0], fingerprint };
    await page.getByRole("button", { name: "Actions for laptop" }).click();
    await page.getByRole("menuitem", { name: "View key" }).click();
    const drawer = page.getByRole("dialog", { name: "SSH key details" });
    const fingerprintValue = drawer.getByText(fingerprint, { exact: true });
    await expect(fingerprintValue).toBeVisible();
    await expect(drawer).toHaveCSS("background-color",
      colorScheme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 640 });
      await expect(drawer).toHaveCSS("width", Math.min(520, width) + "px");
      const bounds = await drawer.boundingBox();
      expect(bounds.y + bounds.height).toBe(640);
      expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(width);
      expect(await fingerprintValue.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(
        await fingerprintValue.evaluate(el => el.clientWidth),
      );
      await expect(drawer.getByRole("button", { name: "Close", exact: true })).toBeInViewport();
    }
  });
}

test("Copy public key writes to the clipboard and announces once", async ({ page }) => {
  await openRoutedSshKeys(page, { rows: KEYS });
  await page.getByRole("button", { name: "Actions for laptop" }).click();
  await page.getByRole("menu", { name: "Actions for laptop" })
    .getByRole("menuitem", { name: "Copy public key" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Public key copied." })).toBeVisible();
  expect(await page.evaluate(() => globalThis.__copied)).toEqual([KEYS[0].public_key]);
});

async function captureRemove(page, name) {
  const directory = process.env.G21_SCREENSHOTS_DIR;
  if (directory) await page.screenshot({ path: join(directory, name + ".png"), animations: "disabled" });
}

test("remove confirms with impact, cancels on Escape and deletes with If-Match", async ({ page }) => {
  const { state } = await openRoutedSshKeys(page, { rows: KEYS });
  const kebab = page.getByRole("button", { name: "Actions for laptop" });
  await kebab.click();
  await page.getByRole("menu", { name: "Actions for laptop" })
    .getByRole("menuitem", { name: "Remove key" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("heading", { name: "Remove laptop from saved keys?" })).toBeVisible();
  await expect(dialog).toContainText("New Orbs will no longer offer this key.");
  await expect(dialog).toContainText("Remove it from existing guests separately");
  await expect(dialog.getByRole("button", { name: "Close confirmation" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Remove key" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Close confirmation" })).toBeFocused();
  await captureRemove(page, "G21-confirmation");
  await expect(dialog.getByRole("button", { name: "Remove key" })).toHaveAttribute("data-variant", "destructive");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect.poll(() => focusedLabel(page)).toBe("Actions for laptop");
  expect(state.deletes).toEqual([]);

  await kebab.click();
  await page.getByRole("menu", { name: "Actions for laptop" })
    .getByRole("menuitem", { name: "Remove key" }).click();
  await dialog.getByRole("button", { name: "Remove key" }).click();
  await expect.poll(() => state.deletes.length).toBe(1);
  expect(state.deletes[0].headers["if-match"]).toBe('"key-1"');
  await expect(page.getByRole("heading", { name: /SSH keys \(2\)/ })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "SSH key removed." })).toBeVisible();
});

test("a 412 refreshes the list and reviews before the retry", async ({ page }) => {
  const { state } = await openRoutedSshKeys(page, { rows: KEYS });
  // Wait for the first read to land so the UI holds the original tag before the race.
  await expect(page.getByRole("heading", { name: /SSH keys \(3\)/ })).toBeVisible();
  // The stored key moved on elsewhere: the stale If-Match loses the race with a 412.
  state.rows[0].etag = '"key-9"';
  state.rows[0].name = "travel laptop";
  await page.getByRole("button", { name: "Actions for laptop" }).click();
  await page.getByRole("menu", { name: "Actions for laptop" })
    .getByRole("menuitem", { name: "Remove key" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove key" }).click();
  const notice = page.getByRole("status").filter({ hasText: "Your SSH keys changed since you loaded this page." });
  await expect(notice).toBeVisible();
  await expect(page.getByRole("alertdialog")).toBeHidden();
  expect(state.deletes).toHaveLength(1);
  expect(state.deletes[0].headers["if-match"]).toBe('"key-1"');
  await expect(page.getByRole("heading", { name: /SSH keys \(3\)/ })).toBeVisible();
  await expect(rowOf(page, "travel laptop")).toBeVisible();
  await captureRemove(page, "G21-412-review");
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(notice).toBeHidden();
  // The refreshed row carries the new name and tag, so a fresh confirmation can succeed.
  await page.getByRole("button", { name: "Actions for travel laptop" }).click();
  await page.getByRole("menu", { name: "Actions for travel laptop" })
    .getByRole("menuitem", { name: "Remove key" }).click();
  await page.getByRole("alertdialog", { name: "Remove travel laptop from saved keys?" })
    .getByRole("button", { name: "Remove key" }).click();
  await expect.poll(() => state.deletes.length).toBe(2);
  expect(state.deletes[1].headers["if-match"]).toBe('"key-9"');
  await expect(page.getByRole("heading", { name: /SSH keys \(2\)/ })).toBeVisible();
});

test("G21 preserves the selected key after failure and reload discards confirmation", async ({ page }) => {
  const { state, control } = await openRoutedSshKeys(page, { rows: ALTERNATE });
  control.failDelete = 503;
  const trigger = page.getByRole("button", { name: "Actions for tablet" });
  const dialog = page.getByRole("alertdialog", { name: "Remove tablet from saved keys?" });
  const confirm = dialog.getByRole("button", { name: "Remove key" });
  await trigger.click();
  await page.getByRole("menuitem", { name: "Remove key" }).click();
  expect(state.writes).toEqual([]);
  await confirm.click();
  await expect(dialog.getByRole("alert")).toContainText("The SSH key could not be removed. Try again.");
  await expect(confirm).toBeEnabled();
  expect(state.deletes.map(deleteRequest => deleteRequest.id)).toEqual([ALTERNATE[0].id]);
  await captureRemove(page, "G21-failure");

  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByRole("menuitem", { name: "Remove key" }).click();
  await expect(dialog).toBeVisible();
  await page.reload();
  await expect(trigger).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(state.writes).toEqual(["DELETE"]);
});

test("G21 shows a permission refusal and disables removal for the affected key", async ({ page }) => {
  const { state, control } = await openRoutedSshKeys(page, { rows: ALTERNATE });
  control.failDelete = 403;
  const trigger = page.getByRole("button", { name: "Actions for tablet" });
  await trigger.click();
  await page.getByRole("menuitem", { name: "Remove key" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Remove key" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("alert").filter({ hasText: "You don’t have permission to remove this SSH key." })).toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  const menu = page.getByRole("menu", { name: "Actions for tablet" });
  await expect(menu.getByRole("menuitem", { name: "View key" })).toBeEnabled();
  const remove = menu.getByRole("menuitem", { name: "Remove key" });
  await expect(remove).toBeDisabled();
  await remove.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  expect(state.deletes).toHaveLength(1);
  await captureRemove(page, "G21-permission");
});

for (const [stateName, scheme, width, height] of [
  ["light", "light", 1440, 900],
  ["dark", "dark", 1440, 900],
  ["narrow", "light", 320, 640],
]) {
  test(`G21 renders the ${stateName} confirmation within the viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme });
    const narrowName = "travel-laptop-key-with-a-long-name-for-a-narrow-confirmation";
    const rows = width === 320 ? [{ ...KEYS[0], name: narrowName }] : KEYS;
    const { state } = await openRoutedSshKeys(page, { rows });
    const trigger = page.getByRole("button", { name: "Actions for " + rows[0].name });
    await trigger.click();
    await page.getByRole("menuitem", { name: "Remove key" }).click();
    const dialog = page.getByRole("alertdialog", { name: `Remove ${rows[0].name} from saved keys?` });
    await expect(dialog).toHaveCSS("background-color",
      scheme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
    const bounds = await dialog.boundingBox();
    expect(bounds.x).toBeGreaterThan(0);
    expect(bounds.x + bounds.width).toBeLessThan(width);
    expect(await dialog.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(bounds.width);
    for (const name of ["Cancel", "Remove key", "Close confirmation"]) {
      await expect(dialog.getByRole("button", { name })).toBeInViewport();
    }
    if (stateName === "light") {
      await page.evaluate(() => globalThis.document.fonts.ready);
      const devTools = await page.context().newCDPSession(page);
      await devTools.send("DOM.enable");
      await devTools.send("CSS.enable");
      const { root } = await devTools.send("DOM.getDocument");
      for (const [selector, family] of [
        [".ssh-key-remove-impact", "Inter Variable"],
        [".ssh-keys-fingerprint", "IBM Plex Mono"],
      ]) {
        const { nodeId } = await devTools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await devTools.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.some(font => font.familyName === family && font.isCustomFont && font.glyphCount > 0), JSON.stringify({ selector, fonts })).toBe(true);
      }
      await devTools.detach();
    }
    await captureRemove(page, "G21-" + stateName);
    await dialog.getByRole("button", { name: "Close confirmation" }).click();
    await expect(trigger).toBeFocused();
    expect(state.deletes).toEqual([]);
  });
}

test("a routed read failure shows the error state and Retry reads again", async ({ page }) => {
  const { control } = await openRoutedSshKeys(page, { rows: KEYS, readStatus: 500 });
  await expect(page.getByRole("alert").filter({ hasText: "The SSH key list is unavailable." })).toBeVisible();
  control.readStatus = 200;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("heading", { name: /SSH keys \(3\)/ })).toBeVisible();
});

test("a confirmed empty collection stays distinct from the filter", async ({ page }) => {
  await openRoutedSshKeys(page, { rows: [] });
  await expect(page.getByRole("status").filter({ hasText: "No SSH keys yet." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Clear filters" })).toHaveCount(0);
});

test("keyboard walks the controls and the row menu restores focus", async ({ page }) => {
  await openRoutedSshKeys(page, { rows: KEYS });
  // The row controls only exist once the first read lands; tabbing earlier skips them.
  await expect(page.getByRole("heading", { name: /SSH keys \(3\)/ })).toBeVisible();
  // The shared bar now precedes the page, so start the walk on the page's own entry control.
  await page.getByRole("button", { name: "+ Add SSH key" }).focus();
  // Rows sort by name, so ci-bot leads the row order after the header controls.
  const order = ["+ Add SSH key", "ssh-keys-filter", "Sort by name, ascending", "Actions for ci-bot"];
  for (const stop of order) {
    await expect.poll(() => focusedLabel(page)).toBe(stop);
    await page.keyboard.press("Tab");
  }
  const kebab = page.getByRole("button", { name: "Actions for laptop" });
  await kebab.focus();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu", { name: "Actions for laptop" });
  await expect(menu).toBeVisible();
  await expect.poll(() => focusedLabel(page)).toBe("View key");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect.poll(() => focusedLabel(page)).toBe("Actions for laptop");
});

for (const scheme of ["light", "dark"]) {
  test(`the screen renders in the ${scheme} theme without overflow`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openRoutedSshKeys(page, { rows: KEYS });
    const section = page.getByRole("region", { name: "SSH keys" });
    await expect(section).toBeVisible();
    const background = await section.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
    expect(background).toBe(scheme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
    await page.setViewportSize({ width: 1440, height: 900 });
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(1440);
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
    const kebab = page.getByRole("button", { name: "Actions for laptop" });
    await expect(kebab).toBeVisible();
    await kebab.click();
    const menu = page.getByRole("menu", { name: "Actions for laptop" });
    await expect(menu).toBeVisible();
    const bounds = await menu.boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
  });
}
