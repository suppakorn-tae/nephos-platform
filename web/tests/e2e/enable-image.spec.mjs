/* global document, getComputedStyle, innerWidth, URL */
import process from "node:process";
import { expect, test } from "@playwright/test";
import { cedar, changedRelease, debian, destinations, fixtureId, releases } from "../fixtures/enable-image.mjs";

const evidence = process.env.A25_EVIDENCE_DIR;
const catalog = "/api/v1/admin/image-catalog";
const operationId = fixtureId(20);
const account = { id: fixtureId(21), username: "tk", display_name: "T K", kind: "local" };

async function openPage(page, options = {}) {
  const writes = [];
  const polls = [];
  const destinationPages = [];
  let admin = true;
  const rows = options.releases ?? releases;
  const operation = state => ({
    id: operationId, kind: "image.enable", state, steps: [],
    target: { type: "image", id: rows.includes(debian) ? debian.id : changedRelease.id },
    created_by: { id: account.id, name: account.display_name }, created_at: "2026-12-26T08:01:00Z",
    progress_pct: state === "running" ? 62 : undefined,
    error: state === "failed" ? { title: "Download failed", detail: options.failure, status: 500 } : undefined,
  });
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (request.method() !== "GET") {
      writes.push({ path, body: request.postDataJSON(), key: request.headers()["idempotency-key"] });
      if (path === `${catalog}/refresh`) return route.fulfill({ status: 503, json: { title: "Catalog offline" } });
      if (path.endsWith("/enable")) return route.fulfill({ status: 202, json: operation("queued") });
      return route.fulfill({ status: 405 });
    }
    if (path === "/api/v1/auth/session") return route.fulfill({ json: { auth: "session", is_admin: admin,
      expires_at: "2027-12-01T00:00:00Z", account } });
    if (path === "/api/v1/me") return route.fulfill({ json: {
      account: { ...account, is_admin: admin, created_at: "2026-12-26T08:00:00Z",
        sign_in: { has_password: true, has_sso: false, sso_only: false } },
      project_limit: { created_projects: 0, over_limit: false }, can_create_projects: true,
    } });
    if (path === "/api/v1/cluster/status") return route.fulfill({ json: {
      quorum: "holds", voters_up: 1, voters: 1, nodes_up: 2, nodes: 3, status: "degraded",
      down: [{ node: destinations[2].node, since: "2026-12-26T08:00:00Z" }],
    } });
    if (path === catalog) return route.fulfill({ json: { items: rows, total_size: rows.length } });
    if (path === "/api/v1/admin/images") return route.fulfill({ json: { items: [], total_size: 0 } });
    if (path === "/api/v1/admin/image-destinations") {
      const token = url.searchParams.get("page_token");
      destinationPages.push(token);
      return route.fulfill({ json: { items: token ? destinations.slice(1) : destinations.slice(0, 1),
        total_size: destinations.length, next_page_token: token ? undefined : "more" } });
    }
    if (path.startsWith("/api/v1/operations/")) {
      polls.push(path);
      const state = await (options.poll?.(polls.length) ?? (polls.length === 1 ? "running" : "failed"));
      if (state === "unavailable") return route.fulfill({ status: 503, json: { title: "Operation temporarily unavailable" } });
      return route.fulfill({ json: operation(state) });
    }
    return route.fulfill({ status: 404 });
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/admin/images/");
  return { writes, polls, destinationPages, revoke: () => { admin = false; } };
}

async function screenshot(page, name) {
  if (!evidence) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${evidence}/${name}.png` });
}

const triggerFor = (page, title) => page.getByRole("row", { name: title }).getByRole("button", { name: "Enable", exact: true });
const storageFor = drawer => drawer.getByRole("combobox", { name: "Store the original on" });
const defaultUserFor = drawer => drawer.locator("dt:text-is('Default user') + dd");

test("A25 opens from the catalog with keyboard focus, both themes and a narrow layout", async ({ page }) => {
  const data = await openPage(page);
  const trigger = triggerFor(page, /Debian 13/);
  await trigger.press("Enter");
  const drawer = page.getByRole("alertdialog", { name: "Enable Debian 13" });
  const storage = storageFor(drawer);
  const cancel = drawer.getByRole("button", { name: "Cancel" });
  const enable = drawer.getByRole("button", { name: "Enable" });
  await expect(cancel).toBeFocused();
  await expect(storage).toHaveValue("auto");
  await expect(defaultUserFor(drawer)).toHaveText("debian");
  expect(data.destinationPages).toEqual([null, "more"]);
  for (const text of ["cloud.debian.example", "x86-64", "402 MiB", "Supported", "318 GiB",
    "Before the image becomes available"]) {
    await expect(drawer.getByText(text, { exact: true })).toBeVisible();
  }
  await expect(drawer.getByRole("option", { name: "atlas · Offline" })).toBeDisabled();
  await expect(enable).toBeEnabled();
  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".enable-image dt" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBe(true);
  await screenshot(page, "A25-light-1440");

  const light = await drawer.evaluate(element => getComputedStyle(element).backgroundColor);
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  expect(await drawer.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(light);
  await screenshot(page, "A25-dark-1440");

  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await drawer.evaluate(element => element.scrollWidth <= element.clientWidth &&
      element.getBoundingClientRect().right <= innerWidth)).toBe(true);
    await expect(enable).toBeInViewport();
  }
  await screenshot(page, "A25-dark-320");
  await page.setViewportSize({ width: 320, height: 568 });
  await page.keyboard.press("Shift+Tab");
  await expect(storage).toBeFocused();
  await expect(storage).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.press("Enter");
  await expect(drawer).toBeVisible();
  await drawer.getByRole("button", { name: "Close", exact: true }).click();
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await expect(drawer).toBeVisible();
  await page.reload();
  await expect(trigger).toBeVisible();
  await expect(drawer).toHaveCount(0);
  await triggerFor(page, /Ubuntu Server 24\.04 LTS/).click();
  await expect(defaultUserFor(page.getByRole("alertdialog"))).toHaveText("Unavailable");
  expect(data.writes).toEqual([]);
});

test("offline catalog retains the verified release list", async ({ page }) => {
  const data = await openPage(page);
  await page.getByRole("button", { name: "Refresh catalog" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Showing the last verified list");
  await expect(triggerFor(page, /Debian 13/)).toBeVisible();
  expect(data.writes.map(write => write.path)).toEqual([`${catalog}/refresh`]);
  await screenshot(page, "A34-offline-catalog");
});

for (const [name, failure] of [
  ["failed-download", "The publisher stopped responding during the download."],
  ["bad-digest", "SHA-256 checksum did not match. The staged image was discarded."],
]) {
  test(`A25 follows the accepted operation to ${name}`, async ({ page }) => {
    const data = await openPage(page, { failure });
    const row = page.getByRole("row", { name: /Debian 13/ });
    await triggerFor(page, /Debian 13/).click();
    const drawer = page.getByRole("alertdialog", { name: "Enable Debian 13" });
    await drawer.getByRole("button", { name: "Enable" }).click();
    await expect(drawer).toHaveCount(0);
    await expect(row).toContainText("Downloading 62%");
    await expect(row).toContainText("Download failed");
    await expect(row).toContainText(failure);
    await expect(row.getByRole("button", { name: "Retry enable" })).toBeEnabled();
    expect(data.writes).toEqual([{ path: `${catalog}/${debian.id}/enable`, body: {}, key: expect.any(String) }]);
    expect(data.polls).toEqual(Array(2).fill(`/api/v1/operations/${operationId}`));
    await screenshot(page, `A28-${name}`);
    await page.reload();
    await expect(triggerFor(page, /Debian 13/)).toBeVisible();
    expect(data.writes).toHaveLength(1);
  });
}

test("A25 keeps tracking the accepted operation after a transient read failure", async ({ page }) => {
  const running = Promise.withResolvers();
  const terminal = Promise.withResolvers();
  const data = await openPage(page, {
    failure: "The publisher stopped responding during the download.",
    poll: attempt => attempt === 1 ? "unavailable" : attempt === 2 ? running.promise : terminal.promise,
  });
  const row = page.getByRole("row", { name: /Debian 13/ });
  const trigger = row.getByRole("button", { name: /enable/i });
  await trigger.click();
  const drawer = page.getByRole("alertdialog", { name: "Enable Debian 13" });
  await drawer.getByRole("button", { name: "Enable" }).click();
  await expect(drawer).toHaveCount(0);
  await expect(row).toContainText("Could not follow operation");
  await expect(row).toContainText("Queued");
  await expect(trigger).toBeDisabled({ timeout: 1500 });
  await trigger.click({ force: true });
  await expect(drawer).toHaveCount(0);
  expect(data.writes).toHaveLength(1);

  await row.getByRole("button", { name: "Debian 13" }).click();
  const details = page.getByRole("dialog", { name: "Debian 13" });
  await expect(details.getByText("Queued", { exact: true })).toBeVisible();
  await screenshot(page, "A25-tracking-queued");
  running.resolve("running");
  await expect(details.getByText("Downloading 62%", { exact: true })).toBeVisible();
  await screenshot(page, "A25-tracking-downloading");
  await details.getByRole("button", { name: "Done" }).click();
  await expect(trigger).toBeDisabled();
  await expect(row).not.toContainText("Could not follow operation");

  terminal.resolve("failed");
  await expect(row).toContainText("Download failed");
  await expect(trigger).toBeEnabled();
  expect(data.polls).toEqual(Array(3).fill(`/api/v1/operations/${operationId}`));
  expect(data.writes).toEqual([{ path: `${catalog}/${debian.id}/enable`, body: {}, key: expect.any(String) }]);
});

test("A25 preserves changed input when the owner's permission recheck denies the action", async ({ page }) => {
  const data = await openPage(page, { releases: [changedRelease] });
  await triggerFor(page, /Alpine Linux 3\.25/).click();
  const drawer = page.getByRole("alertdialog", { name: "Enable Alpine Linux 3.25" });
  const storage = storageFor(drawer);
  await expect(defaultUserFor(drawer)).toHaveText("alpine-ci");
  await expect(drawer.getByText("arm64", { exact: true })).toBeVisible();
  await expect(drawer.getByText("Not supported", { exact: true })).toBeVisible();
  await expect(drawer.getByText("71 MiB", { exact: true })).toBeVisible();
  await storage.selectOption(cedar.id);
  await expect(drawer.getByText("122 GiB", { exact: true })).toBeVisible();
  data.revoke();
  await drawer.getByRole("button", { name: "Enable" }).click();
  await expect(drawer.getByRole("alert")).toHaveText("Only administrators can enable images.");
  await expect(storage).toHaveValue(cedar.id);
  await expect(storage).toBeDisabled();
  await expect(drawer.getByRole("button", { name: "Enable" })).toHaveCount(0);
  expect(data.writes).toEqual([]);
  await screenshot(page, "A25-permission-denied");
  await drawer.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Refresh catalog" })).toBeFocused();
  await expect(triggerFor(page, /Alpine Linux 3\.25/)).toHaveCount(0);
});
