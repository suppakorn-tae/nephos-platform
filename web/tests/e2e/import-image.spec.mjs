/* global document, getComputedStyle, innerWidth, sessionStorage */
import { chooseOption } from "../choose-option.mjs";
import process from "node:process";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";
import { destinations, forge, releases } from "../fixtures/enable-image.mjs";
import { account, alternateDraft, image, nas, operation, referenceDraft, timestamp } from "../fixtures/import-image.mjs";

const evidence = process.env.A30_EVIDENCE_DIR;
const entry = page => page.getByRole("button", { name: "Import URL", exact: true });
const drawer = page => page.getByRole("dialog", { name: "Import from URL" });
const importedRow = page => page.getByRole("button", { name: alternateDraft.name, exact: true });

async function expectImportedImageReview(page) {
  await expect(drawer(page)).toHaveCount(0);
  await expect(importedRow(page)).toBeFocused();
  await expect(page.getByRole("switch", { name: `Enabled ${alternateDraft.name}` })).toBeVisible();
  await expect(page.getByRole("switch", { name: `Enabled ${alternateDraft.name}` })).not.toBeChecked();
  await importedRow(page).press("Enter");
  await expect(page.getByRole("dialog", { name: alternateDraft.name })).toBeVisible();
}
const source = page => drawer(page).getByRole("textbox", { name: "Source URL" });
const submit = page => drawer(page).locator('button[type="submit"]');
const storage = page => drawer(page).getByRole("combobox", { name: "Store the original on" });

async function openPage(page, { items = destinations, create, poll, readImages } = {}) {
  let admin = true;
  let installed = false;
  const writes = [];
  const polls = [];
  const destinationPages = [];
  const browserErrors = [];
  page.on("pageerror", error => browserErrors.push(error.message));
  const cluster = { quorum: "holds", voters_up: 1, voters: 1, nodes_up: 2, nodes: 3, status: "degraded",
    down: [{ node: destinations[2].node, since: timestamp }] };
  const list = items => ({ items, total_size: items.length });
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/api/v1", "");
    const method = request.method();
    const json = (value, status = 200) => route.fulfill({ status, json: value });
    if (method === "GET") {
      if (path === "/auth/session") return json({
        account, is_admin: admin, expires_at: "2027-12-01T00:00:00Z", csrf_token: "test-csrf", auth: "session",
      });
      if (path === "/me") return json({
        account: { ...account, is_admin: admin, created_at: timestamp },
        can_create_projects: true, project_limit: { created_projects: 0, over_limit: false },
      });
      if (path === "/cluster/status") return json(cluster);
      if (path === "/admin/cluster") return json({ status: cluster, capacity: {} });
      if (!admin && path.startsWith("/admin/")) return json({ title: "Admin only" }, 403);
      if (path === "/admin/image-catalog") return json(list(releases));
      if (path === "/admin/images") {
        if (readImages?.(installed) === "unavailable") return json({ title: "Image list temporarily unavailable" }, 503);
        return json(list(installed ? [image] : []));
      }
      if (path === "/admin/image-destinations") {
        const token = url.searchParams.get("page_token");
        destinationPages.push(token);
        return json({ items: token ? items.slice(1) : items.slice(0, 1), total_size: items.length,
          next_page_token: !token && items.length > 1 ? "more" : undefined });
      }
      if (path.startsWith("/operations/")) {
        polls.push(path);
        const state = await poll?.(polls.length);
        if (state === "unavailable") return json({ title: "Operation temporarily unavailable" }, 503);
        if (state === "succeeded") installed = true;
        return json({ ...operation, state, progress_pct: state === "running" ? 62 : undefined,
          error: state === "failed" ? { title: "Download failed", detail: "The source stopped responding.",
            request_id: "req-import", status: 502, type: "about:blank", code: "internal" } : undefined });
      }
    } else {
      writes.push({ method, path, body: request.postDataJSON(), key: request.headers()["idempotency-key"] });
      if (method === "POST" && path === "/admin/images" && create) {
        const rejection = await create(writes.length);
        if (rejection === "lost") return route.abort("connectionreset");
        if (rejection) return route.fulfill({
          status: 422, contentType: "application/problem+json", body: JSON.stringify(rejection),
        });
        return json({ operation, resource: image }, 202);
      }
    }
    return route.fulfill({ status: 404 });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/admin/images/");
  await expect(entry(page)).toBeEnabled();
  return { writes, polls, destinationPages, browserErrors, revoke: () => { admin = false; } };
}

async function screenshot(page, name) {
  if (!evidence) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${evidence}/A30-${name}.png`, animations: "disabled" });
}

async function expectFont(page, selector, family) {
  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", {
    nodeId: root.nodeId, selector,
  });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
  await cdp.detach();
}

async function fill(page, draft) {
  await source(page).fill(draft.source_url);
  for (const [label, value] of [["Image name", draft.name], ["Family", draft.family], ["Version", draft.version],
    ["Default user (optional)", draft.default_user]]) {
    await drawer(page).getByRole("textbox", { name: label, exact: true }).fill(value);
  }
  await chooseOption(storage(page), draft.destination);
}

test("A30 opens from Images with keyboard focus and fits both themes and narrow viewports", async ({ page }) => {
  const data = await openPage(page);
  await entry(page).press("Enter");
  await expect(source(page)).toBeFocused();
  await expect(source(page)).toHaveValue("");
  await expect(storage(page)).toHaveAttribute("data-value", "auto");
  expect(data.destinationPages).toEqual([null, "more"]);
  await expect(drawer(page).getByText("forge-1 has 318 GiB free.", { exact: false })).toBeVisible();
  await expect(submit(page)).toBeDisabled();
  await screenshot(page, "draft");
  await page.keyboard.press("Tab");
  await expect(drawer(page).getByRole("textbox", { name: "Image name" })).toBeFocused();
  await storage(page).click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await expect(page.getByRole("option", { name: "atlas · Offline" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(storage(page)).toBeFocused();
  await fill(page, referenceDraft);
  await expect(submit(page)).toBeEnabled();
  await page.keyboard.press("Tab");
  const guidance = drawer(page).getByText("Only import files from a source you trust.", { exact: false });
  const footerTop = (await drawer(page).locator("footer").boundingBox()).y;
  const guidanceBox = await guidance.boundingBox();
  expect(guidanceBox.y + guidanceBox.height).toBeLessThan(footerTop);
  await expectFont(page, ".import-image-drawer .form-field-label", "Inter");
  await screenshot(page, "light-1440");

  const light = await drawer(page).evaluate(element => getComputedStyle(element).backgroundColor);
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  expect(await drawer(page).evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(light);
  await screenshot(page, "dark-1440");

  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await drawer(page).evaluate(element => element.scrollWidth <= element.clientWidth &&
      element.getBoundingClientRect().right <= innerWidth)).toBe(true);
    await expect(submit(page)).toBeInViewport();
  }
  await guidance.scrollIntoViewIfNeeded();
  await expect(guidance).toBeInViewport({ ratio: 1 });
  await expect(submit(page)).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 320, height: 960 });
  await screenshot(page, "narrow-320");
  await page.setViewportSize({ width: 320, height: 568 });
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toBeFocused();
  await entry(page).press("Enter");
  await expect(source(page)).toBeFocused();
  await page.reload();
  await expect(entry(page)).toBeEnabled();
  await expect(drawer(page)).toHaveCount(0);
  expect(data.writes).toEqual([]);
  expect(data.browserErrors).toEqual([]);
});

test("A30 retains rejected values and retries operation reads before opening the disabled image for review", async ({ page }) => {
  const finish = Promise.withResolvers();
  const data = await openPage(page, {
    items: [nas, ...destinations],
    create: attempt => attempt === 1 ? { violations: [{ field: "/name", code: "conflict",
      message: "That image name is already in use." }] } : undefined,
    poll: attempt => attempt === 1 ? "unavailable" : attempt === 2 ? "running" : finish.promise,
  });
  await entry(page).click();
  await fill(page, { ...alternateDraft, destination: forge.id });
  await submit(page).click();
  const name = drawer(page).getByRole("textbox", { name: "Image name" });
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(source(page)).toHaveValue(alternateDraft.source_url);
  await expect(storage(page)).toHaveAttribute("data-value", forge.id);
  await screenshot(page, "rejection");

  await name.fill(`${alternateDraft.name}-v2`);
  await chooseOption(storage(page), "nas");
  await expect(drawer(page).getByText("Shared image library · 82 GiB free")).toBeVisible();
  await submit(page).click();
  await expect(drawer(page).getByText("Could not follow the import operation. Retrying automatically.")).toBeVisible();
  await expect(submit(page)).toBeDisabled();
  await expect(drawer(page).getByText("Image import progress · 62%")).toBeVisible();
  await expect(drawer(page).getByText(operation.id)).toBeVisible();
  await expectFont(page, ".import-image-drawer .upload-image-progress code", "IBM Plex Mono");
  await screenshot(page, "tracking");
  await drawer(page).getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(entry(page)).toBeFocused();
  await entry(page).click();
  await expect(submit(page)).toBeDisabled();

  // Reload after acceptance may resume GET polling, but cannot send another POST.
  await page.reload();
  await expect(entry(page)).toBeEnabled();
  await entry(page).click();
  await expect(submit(page)).toBeDisabled();
  await expect.poll(() => data.polls.length).toBeGreaterThanOrEqual(3);
  finish.resolve("succeeded");
  await drawer(page).getByRole("button", { name: "Review image" }).click();
  await expectImportedImageReview(page);
  const details = page.getByRole("dialog", { name: alternateDraft.name });
  await details.getByRole("button", { name: "Done" }).click();
  await expect(importedRow(page)).toBeFocused();
  await expect(page.getByRole("switch", { name: `Enabled ${alternateDraft.name}` })).not.toBeChecked();
  await page.reload();
  await expect(entry(page)).toBeEnabled();
  expect(data.writes).toEqual([
    { method: "POST", path: "/admin/images", key: expect.stringMatching(/^[a-f0-9-]{36}$/), body: {
      location: "node", node_id: forge.id, name: alternateDraft.name, source_url: alternateDraft.source_url,
      family: alternateDraft.family, version: alternateDraft.version, default_user: alternateDraft.default_user,
    } },
    { method: "POST", path: "/admin/images", key: expect.stringMatching(/^[a-f0-9-]{36}$/), body: {
      location: "nas", name: `${alternateDraft.name}-v2`, source_url: alternateDraft.source_url,
      family: alternateDraft.family, version: alternateDraft.version, default_user: alternateDraft.default_user,
    } },
  ]);
  expect(data.writes[0].key).not.toBe(data.writes[1].key);
  expect(new Set(data.polls)).toEqual(new Set([`/operations/${operation.id}`]));
  expect(data.browserErrors).toEqual([]);
});

test("A30 reconciles a lost acceptance after reload with the original request", async ({ page }) => {
  const data = await openPage(page, {
    items: [nas, ...destinations],
    create: attempt => attempt === 1 ? "lost" : undefined,
    poll: () => "succeeded",
  });
  await entry(page).click();
  await fill(page, { ...alternateDraft, destination: forge.id });
  await submit(page).click();
  const retry = drawer(page).getByRole("button", { name: "Retry import request" });
  await expect(retry).toBeEnabled();
  await page.reload();
  await expect(entry(page)).toBeEnabled();
  await entry(page).click();
  await expect(retry).toBeEnabled();
  await expect(source(page)).toHaveValue(alternateDraft.source_url);
  await expect(source(page)).toBeDisabled();
  await expect(retry).toBeFocused();
  expect(data.writes).toHaveLength(1);
  expect(data.polls).toEqual([]);
  await screenshot(page, "reconciliation");

  await retry.press("Enter");
  await drawer(page).getByRole("button", { name: "Review image" }).click();
  await expectImportedImageReview(page);
  expect(data.writes[0].key).toMatch(/^[a-f0-9-]{36}$/);
  expect(data.writes[0].body).toMatchObject({ location: "node", node_id: forge.id });
  expect(data.writes).toEqual([data.writes[0], data.writes[0]]);
  expect(data.polls).toEqual([`/operations/${operation.id}`]);
  expect(data.browserErrors).toEqual([]);
});

test("A30 keeps successful completion across a failed image list refresh and reload", async ({ page }) => {
  let unavailable = true;
  const data = await openPage(page, {
    items: [nas],
    create: () => undefined,
    poll: () => "succeeded",
    readImages: installed => installed && unavailable ? "unavailable" : undefined,
  });
  await entry(page).click();
  await fill(page, alternateDraft);
  await submit(page).click();
  const retry = drawer(page).getByRole("button", { name: "Retry loading image" });
  const review = drawer(page).getByRole("button", { name: "Review image" });
  await expect(retry).toBeEnabled();
  await expect(drawer(page).getByText("Image imported. Could not load it for review.")).toBeVisible();
  await expect(drawer(page).getByText(operation.id)).toBeVisible();
  await expect(review).toHaveCount(0);
  await expectFont(page, ".import-image-drawer .upload-image-progress code", "IBM Plex Mono");
  await screenshot(page, "completion-with-retry");
  await drawer(page).getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(entry(page)).toBeFocused();
  await entry(page).click();
  await expect(retry).toBeEnabled();

  await page.reload();
  await expect(entry(page)).toBeEnabled();
  await entry(page).click();
  await expect(retry).toBeEnabled();
  await expect(drawer(page).getByText(operation.id)).toBeVisible();
  expect(data.writes).toHaveLength(1);
  const polls = data.polls.length;
  unavailable = false;
  await retry.press("Enter");
  await expect(review).toBeFocused();
  await review.click();
  await expectImportedImageReview(page);
  expect(data.writes).toHaveLength(1);
  expect(data.polls).toHaveLength(polls);
  expect(data.browserErrors).toEqual([]);
});

test("A30 saves a pending POST across reload and blocks retry after the replay window", async ({ page }) => {
  const firstResponse = Promise.withResolvers();
  const submittedAt = Date.now();
  await page.clock.setFixedTime(submittedAt);
  const data = await openPage(page, {
    items: [nas],
    create: attempt => attempt === 1 ? firstResponse.promise : undefined,
    poll: () => "succeeded",
  });
  await entry(page).click();
  await fill(page, alternateDraft);
  await submit(page).click();
  await expect.poll(() => data.writes.length).toBe(1);
  try {
    await page.reload();
  } finally {
    firstResponse.resolve("lost");
  }
  await expect(entry(page)).toBeEnabled();
  await entry(page).click();
  const retry = drawer(page).getByRole("button", { name: "Retry import request" });
  await expect(retry).toBeEnabled();
  expect(data.writes).toHaveLength(1);
  await expect(storage(page)).toHaveAttribute("data-value", alternateDraft.destination);
  await page.clock.setFixedTime(submittedAt + 24 * 60 * 60 * 1000);
  await retry.click();
  await expect(drawer(page).getByText(/retry window has expired/)).toBeVisible();
  await expect(retry).toHaveCount(0);
  await expect(submit(page)).toHaveCount(0);
  expect(data.writes).toHaveLength(1);
});

test("A30 keeps expired recovery until explicitly cleared and then accepts a fresh import", async ({ page }) => {
  await page.clock.install();
  const data = await openPage(page, {
    items: [nas],
    create: attempt => attempt === 1 ? "lost" : undefined,
    poll: () => "succeeded",
  });
  await entry(page).click();
  await fill(page, alternateDraft);
  await submit(page).click();
  const retry = drawer(page).getByRole("button", { name: "Retry import request" });
  const clear = drawer(page).getByRole("button", { name: "Clear expired request" });
  const readSaved = () => page.evaluate(key => sessionStorage.getItem(key), `nephos.image-import.${account.id}`);
  await expect(retry).toBeFocused();
  await expect(clear).toHaveCount(0);
  const saved = await readSaved();
  expect(JSON.parse(saved)).toMatchObject({ key: data.writes[0].key, body: data.writes[0].body });

  await page.clock.fastForward(24 * 60 * 60 * 1000);
  await expect(clear).toBeEnabled();
  await expect(retry).toHaveCount(0);
  await expect(submit(page)).toHaveCount(0);
  await expect(source(page)).toBeDisabled();
  await expect(drawer(page).getByText(/retry window has expired/)).toBeVisible();
  await expectFont(page, ".import-image-drawer .edit-user-footer .upload-image-progress p", "Inter");
  await screenshot(page, "expired-recovery-light-1440");

  const light = await drawer(page).evaluate(element => getComputedStyle(element).backgroundColor);
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  expect(await drawer(page).evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(light);
  await screenshot(page, "expired-recovery-dark-1440");
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(clear).toBeInViewport({ ratio: 1 });
  await expect(drawer(page).getByText(/retry window has expired/)).toBeInViewport({ ratio: 1 });
  expect(await drawer(page).evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await screenshot(page, "expired-recovery-dark-320");
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Images", exact: true })).toBeVisible();
  await expect(entry(page)).toBeFocused();
  await entry(page).press("Enter");
  await expect(clear).toBeEnabled();
  await expect(source(page)).toHaveValue(alternateDraft.source_url);
  expect(await readSaved()).toBe(saved);

  await page.reload();
  await expect(entry(page)).toBeEnabled();
  await entry(page).click();
  await expect(clear).toBeEnabled();
  await expect(source(page)).toHaveValue(alternateDraft.source_url);
  await expect(source(page)).toBeDisabled();
  expect(await readSaved()).toBe(saved);

  await clear.press("Enter");
  await expect(clear).toHaveCount(0);
  await expect(source(page)).toHaveValue("");
  await expect(source(page)).toBeFocused();
  await expect(submit(page)).toBeDisabled();
  expect(await readSaved()).toBeNull();
  expect(data.writes).toHaveLength(1);
  expect(data.polls).toEqual([]);
  await screenshot(page, "after-clearing-expired-recovery");

  await fill(page, { ...alternateDraft, source_url: referenceDraft.source_url });
  await submit(page).click();
  await expect(drawer(page).getByRole("button", { name: "Review image" })).toBeEnabled();
  expect(data.writes).toHaveLength(2);
  expect(data.writes[1]).toMatchObject({ method: "POST", path: "/admin/images",
    key: expect.stringMatching(/^[a-f0-9-]{36}$/), body: { source_url: referenceDraft.source_url } });
  expect(data.writes[1].key).not.toBe(data.writes[0].key);
  expect(data.browserErrors).toEqual([]);
});

test("A30 shows terminal failure, keeps the draft visible and never resubmits", async ({ page }) => {
  const data = await openPage(page, { create: () => undefined, poll: () => "failed" });
  await entry(page).click();
  await fill(page, referenceDraft);
  await submit(page).click();
  await expect(drawer(page).getByText("The source stopped responding.")).toBeVisible();
  await expect(drawer(page).getByText("req-import")).toBeVisible();
  await expect(source(page)).toHaveValue(referenceDraft.source_url);
  await expect(submit(page)).toBeDisabled();
  expect(data.writes).toHaveLength(1);
  expect(data.writes[0].body).toMatchObject({ source_url: referenceDraft.source_url, location: "node" });
  expect(data.writes[0].body).not.toHaveProperty("node_id");
});

test("A30 preserves changed inputs when the owner's permission recheck denies import", async ({ page }) => {
  const data = await openPage(page, { items: [nas] });
  await entry(page).click();
  await fill(page, alternateDraft);
  data.revoke();
  await submit(page).click();
  await expect(drawer(page).getByText("Only administrators can import images.")).toBeVisible();
  await expect(storage(page)).toHaveAttribute("data-value", "nas");
  await expect(source(page)).toHaveValue(alternateDraft.source_url);
  await expect(source(page)).toBeDisabled();
  await expect(submit(page)).toBeDisabled();
  await screenshot(page, "permission");
  await drawer(page).getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Images", exact: true })).toBeFocused();
  await expect(entry(page)).toBeDisabled();
  await page.reload();
  await expect(page.getByText("Only administrators can manage images.")).toBeVisible();
  expect(data.writes).toEqual([]);
});
