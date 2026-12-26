// Exercises O11 through the exported Members route against scoped API fixtures.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";

const projectId = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01";
const date = "2026-10-02T09:00:00Z";
const now = new Date("2026-11-04T12:00:00Z");
const account = (suffix, display_name, username, kind = "local") => ({
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b" + suffix, display_name, username, kind,
});
const guest = account("10", "Guest", "guest");
const gun = account("11", "Gun", "gun@example.test", "sso");
const grace = account("12", "Grace", "grace@example.test", "sso");
const alternate = account("13", "Orchid", "orchid@example.test", "sso");
const members = [
  { account: account("20", "Tae", "tae"), role: "owner", added_at: date, last_active_at: now.toISOString() },
  { account: account("21", "Mai", "mai@example.test", "sso"), role: "member", added_at: date, last_active_at: null },
  { account: account("22", "Pim", "pim"), role: "member", added_at: date, last_active_at: null },
  { account: account("23", "Nok", "nok@example.test", "sso"), role: "viewer", added_at: date, last_active_at: null },
];
const listing = items => ({ items, total_size: items.length, next_page_token: null });

async function openMembers(page, { role = "owner", projectName = "ml", candidates = [guest, gun, grace] } = {}) {
  await page.clock.setFixedTime(now);
  const state = { searches: [], writes: [], reads: 0, searchStatus: 200, writeStatus: 201, holdWrite: undefined };
  const rows = [...members];
  const conflict = account("24", "Gale", "gale");
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === `/api/v1/projects/${projectId}/summary`) return route.fulfill({
      json: { project: { id: projectId, name: projectName, created_at: date, my_role: role },
        counts: {}, quotas: { project_id: projectId, lines: [] } },
    });
    if (url.pathname === "/api/v1/accounts") {
      const q = url.searchParams.get("q");
      state.searches.push(q);
      if (state.searchStatus !== 200) return route.fulfill({
        status: state.searchStatus, headers: { "X-Request-Id": "search-42" }, json: {},
      });
      return route.fulfill({ json: listing([...candidates, conflict].filter(person =>
        person.display_name.toLowerCase().includes(q.toLowerCase()) && (person !== conflict || q === "gale"))) });
    }
    if (url.pathname === `/api/v1/projects/${projectId}/members`) {
      if (request.method() === "GET") {
        state.reads++;
        return route.fulfill({ json: listing(rows) });
      }
      const draft = request.postDataJSON();
      state.writes.push({ draft, key: request.headers()["idempotency-key"] });
      await state.holdWrite;
      if (draft.account_id === conflict.id || state.writeStatus !== 201) return route.fulfill({
        status: draft.account_id === conflict.id ? 409 : state.writeStatus,
        headers: { "X-Request-Id": "write-42" },
        json: {},
      });
      const added = { account: candidates.find(person => person.id === draft.account_id), role: draft.role, added_at: date };
      rows.push(added);
      return route.fulfill({ status: 201, json: added });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/project/members/?project=" + projectId);
  await expect(page.getByRole("heading", { name: "Members (4)" })).toBeVisible();
  return state;
}

const entry = page => page.getByRole("button", { name: "Add member", exact: true });
const drawer = page => page.getByRole("dialog");
const person = page => drawer(page).getByRole("searchbox", { name: "Person" });
const submit = page => drawer(page).getByRole("button", { name: "Add member", exact: true });

test("opens from O10 with keyboard focus, cancels, and starts closed after reload", async ({ page }) => {
  const state = await openMembers(page);
  await expect(entry(page)).toBeEnabled();
  await entry(page).focus();
  await page.keyboard.press("Enter");
  await expect(drawer(page)).toHaveAccessibleName("Add member to ml");
  await expect(person(page)).toBeFocused();
  await expect(person(page)).toHaveCSS("outline-style", "solid");
  await expect(drawer(page).getByRole("radio", { name: "Member" })).toBeChecked();
  await expect(drawer(page).getByRole("radio", { name: "Owner" })).toHaveAccessibleDescription("Can also manage people and quotas.");
  await expect(drawer(page).getByRole("radio", { name: "Viewer" })).toHaveAccessibleDescription("Read only.");
  await expect(drawer(page).getByText(/An admin adds local users/)).toBeVisible();
  await expect(submit(page)).toBeDisabled();
  await person(page).fill(" g ");
  await expect(drawer(page).getByRole("button", { name: /Guest.*Local/ })).toBeVisible();
  await expect(drawer(page).getByRole("button", { name: /Gun.*SSO/ })).toBeVisible();
  await expect.poll(() => state.searches).toEqual(["g"]);
  await page.keyboard.press("Tab");
  const guestResult = drawer(page).getByRole("button", { name: /Guest.*Local/ });
  await expect(guestResult).toBeFocused();
  await page.keyboard.press("Space");
  await expect(guestResult).toHaveAttribute("aria-pressed", "true");
  await expect(submit(page)).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toBeFocused();
  await entry(page).click();
  await drawer(page).getByRole("button", { name: "Cancel" }).click();
  await expect(entry(page)).toBeFocused();
  await entry(page).click();
  await page.reload();
  await expect(entry(page)).toBeEnabled();
  await expect(drawer(page)).toHaveCount(0);
  expect(state.writes).toEqual([]);
});

test("rejects duplicates, recovers from a search failure and explains empty results", async ({ page }) => {
  const state = await openMembers(page);
  await entry(page).click();
  await person(page).fill("gale");
  await drawer(page).getByRole("button", { name: /Gale.*Local/ }).click();
  await submit(page).click();
  await expect(drawer(page).getByRole("alert")).toContainText("already a member");
  await expect(person(page)).toHaveAttribute("aria-invalid", "true");
  await expect(submit(page)).toBeDisabled();
  expect(state.writes).toHaveLength(1);
  state.searchStatus = 503;
  await person(page).fill("missing");
  await expect(drawer(page).getByRole("alert")).toContainText("Couldn’t search accounts.");
  await expect(drawer(page).getByText("search-42")).toBeVisible();
  state.searchStatus = 200;
  await drawer(page).getByRole("button", { name: "Retry search" }).click();
  await expect(drawer(page).getByText("No accounts match this search.")).toBeVisible();
  await expect(submit(page)).toBeDisabled();
});

test("preserves a failed draft, reuses its key on retry and refreshes O10 after success", async ({ page }) => {
  const state = await openMembers(page, { projectName: "studio", candidates: [alternate] });
  await entry(page).click();
  await expect(drawer(page)).toHaveAccessibleName("Add member to studio");
  await person(page).fill("orchid");
  const result = drawer(page).getByRole("button", { name: /Orchid.*SSO/ });
  await result.click();
  const viewer = drawer(page).getByRole("radio", { name: "Viewer" });
  await viewer.check();
  state.writeStatus = 503;
  let settle;
  state.holdWrite = new Promise(resolve => { settle = resolve; });
  await submit(page).click();
  const pending = drawer(page).getByRole("button", { name: "Adding…" });
  await expect(pending).toHaveAttribute("aria-busy", "true");
  await expect(pending).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toBeVisible();
  settle();
  await expect(drawer(page).getByRole("alert")).toContainText("Couldn’t add the member.");
  await expect(result).toHaveAttribute("aria-pressed", "true");
  await expect(viewer).toBeChecked();
  state.writeStatus = 201;
  await submit(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Members (5)" })).toBeVisible();
  const row = page.getByRole("list", { name: "Members" }).getByRole("listitem").filter({ hasText: "Orchid" });
  await expect(row).toContainText("Viewer");
  expect(state.reads).toBe(2);
  expect(state.writes).toHaveLength(2);
  expect(state.writes[0].draft).toEqual({ account_id: alternate.id, role: "viewer" });
  expect(state.writes[0].key).toMatch(/^[0-9a-f-]{36}$/);
  expect(state.writes[1]).toEqual(state.writes[0]);
});

for (const role of ["member", "viewer"]) {
  test(`a project ${role} cannot open the drawer or send a write`, async ({ page }) => {
    const state = await openMembers(page, { role });
    await expect(entry(page)).toBeDisabled();
    await entry(page).focus();
    await page.keyboard.press("Enter");
    await expect(drawer(page)).toHaveCount(0);
    expect(state.searches).toEqual([]);
    expect(state.writes).toEqual([]);
  });
}

test("disables further writes if the API reports lost access", async ({ page }) => {
  const state = await openMembers(page);
  await entry(page).click();
  await person(page).fill("guest");
  await drawer(page).getByRole("button", { name: /Guest.*Local/ }).click();
  state.writeStatus = 403;
  await submit(page).click();
  await expect(drawer(page).getByRole("alert")).toContainText("Only project owners can add members.");
  await expect(submit(page)).toBeDisabled();
  await drawer(page).getByRole("button", { name: "Cancel" }).click();
  await expect(entry(page)).toBeDisabled();
  expect(state.writes).toHaveLength(1);
});

for (const [width, height, scheme] of [[1440, 900, "light"], [1440, 900, "dark"], [320, 720, "light"]]) {
  test(`the drawer fits ${width}px in ${scheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme });
    await openMembers(page);
    await entry(page).click();
    await person(page).fill("g");
    await expect(drawer(page).getByRole("button", { name: /Grace.*SSO/ })).toBeVisible();
    await expect(drawer(page)).toHaveCSS("background-color", scheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await expect(drawer(page)).toHaveCSS("width", width === 320 ? "320px" : "520px");
    await expect.poll(() => page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(drawer(page).getByText(/An admin adds local users/)).toBeInViewport();
    await expect(drawer(page).getByRole("button", { name: "Cancel" })).toBeInViewport();
    await expect(submit(page)).toBeInViewport();
    if (process.env.O11_SCREENSHOTS_DIR) {
      await mkdir(process.env.O11_SCREENSHOTS_DIR, { recursive: true });
      await page.evaluate(() => globalThis.document.fonts.ready);
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".add-member-header h2" });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts).toEqual(expect.arrayContaining([expect.objectContaining({ familyName: "Inter Variable", isCustomFont: true })]));
      await session.detach();
      await page.screenshot({ path: join(process.env.O11_SCREENSHOTS_DIR, `${width}-${scheme}.png`) });
    }
  });
}
