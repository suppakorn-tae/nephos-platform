/* global document, getComputedStyle, innerWidth */
import { env } from "node:process";
import { expect, test } from "@playwright/test";

const account = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", username: "operator", display_name: "Operator", kind: "local" };
const recipe = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", name: "quartz", title: "Quartz",
  versions: ["9"], offered_versions: ["9"], works_on: ["Debian"], etag: '"v1"',
};
const draft = { name: "runtime", title: "Runtime tools", file: 'versions:\n  - "2.0"\nimages: [debian]', suggest_pci_vendor: "1002" };

async function screenshot(page, name) {
  if (env.A60_EVIDENCE_DIR) {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${env.A60_EVIDENCE_DIR}/${name}.png` });
  }
}

async function expectFont(page, selector, family) {
  await page.evaluate(() => document.fonts.ready);
  const devtools = await page.context().newCDPSession(page);
  try {
    await devtools.send("DOM.enable");
    await devtools.send("CSS.enable");
    const { root } = await devtools.send("DOM.getDocument");
    let { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { node } = await devtools.send("DOM.describeNode", { nodeId, depth: 2, pierce: true });
    // The textarea's glyphs belong to Chromium's inner editor.
    const editor = node.shadowRoots?.[0]?.children?.[0];
    if (editor) {
      const { nodeIds } = await devtools.send("DOM.pushNodesByBackendIdsToFrontend", { backendNodeIds: [editor.backendNodeId] });
      [nodeId] = nodeIds;
    }
    const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts.filter(font => font.glyphCount > 0).map(font => font.familyName)).toEqual([family]);
  } finally {
    await devtools.detach();
  }
}

async function mount(page) {
  const state = { admin: true, rows: [recipe], writes: [], reject: true };
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.route("**/api/v1/auth/session", route => route.fulfill({
    json: { auth: "session", is_admin: state.admin, expires_at: "2029-01-01T00:00:00Z", account },
  }));
  await page.route("**/api/v1/recipes**", route => route.fulfill({
    json: { items: state.rows, total_size: state.rows.length },
  }));
  await page.route("**/api/v1/admin/recipes", route => {
    const request = route.request();
    expect(request.method()).toBe("POST");
    const body = request.postDataJSON();
    state.writes.push({ key: request.headers()["idempotency-key"], body });
    if (state.reject) return route.fulfill({
      status: 422, contentType: "application/problem+json",
      json: {
        type: "https://nephos.dev/problems/invalid-argument", title: "Invalid recipe", status: 422,
        code: "INVALID_ARGUMENT",
        violations: [{ code: "INVALID_ARGUMENT", field: "/file", message: "Check the version list." }],
      },
    });
    const created = { ...recipe, ...body, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b03" };
    state.rows.push(created);
    return route.fulfill({ status: 201, json: created });
  });
  await page.goto("/admin/recipes/");
  await expect(page.getByRole("rowheader", { name: "Quartz" })).toBeVisible();
  const trigger = page.locator(".recipes-title").getByRole("button", { name: "Add recipe" });
  const drawer = page.getByRole("dialog", { name: "Add recipe" });
  return {
    state, trigger, drawer,
    submit: drawer.getByRole("button", { name: "Add recipe", exact: true }),
    name: drawer.getByRole("textbox", { name: "Name", exact: true }),
    title: drawer.getByRole("textbox", { name: "Display name" }),
    file: drawer.getByRole("textbox", { name: "Recipe file" }),
    vendor: drawer.getByRole("textbox", { name: "Suggested PCI vendor (optional)" }),
  };
}

test("A60 opens with keyboard focus, adapts to themes and narrow layout, and reloads without a write", async ({ page }) => {
  const { state, trigger, drawer, submit, name, title, file, vendor } = await mount(page);
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(drawer).toBeVisible();
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("");
  await page.keyboard.press("Tab");
  await expect(title).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(file).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(vendor).toBeFocused();
  await name.focus();
  await screenshot(page, "light-1444");

  const lightSurface = await drawer.evaluate(element => getComputedStyle(element).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => drawer.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(lightSurface);
  await screenshot(page, "dark-1444");
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(drawer).toHaveCSS("width", "320px");
  await expect(submit).toBeInViewport();
  expect(await drawer.evaluate(element => element.scrollWidth === element.clientWidth &&
    document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await screenshot(page, "narrow-320");

  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await name.fill("unsaved-recipe");
  await page.reload();
  await expect(trigger).toBeEnabled();
  await expect(drawer).toHaveCount(0);
  expect(state.writes).toEqual([]);
});

test("A60 retains rejected values, retries identical requests and rechecks permission before a write", async ({ page }) => {
  const { state, trigger, drawer, submit, name, title, file, vendor } = await mount(page);
  await trigger.click();
  await submit.click();
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  expect(state.writes).toEqual([]);

  await name.fill(draft.name);
  await title.fill(draft.title);
  await file.fill(draft.file);
  await vendor.fill(draft.suggest_pci_vendor);
  await screenshot(page, "draft-1444");
  await expectFont(page, ".add-recipe-drawer h2", "Inter Variable");
  await expectFont(page, "#recipe-file", "IBM Plex Mono");

  await submit.click();
  await expect(drawer.getByText("Check the version list.")).toBeVisible();
  await expect(file).toBeFocused();
  await expect(name).toHaveValue(draft.name);
  await expect(title).toHaveValue(draft.title);
  await expect(file).toHaveValue(draft.file);
  await expect(vendor).toHaveValue(draft.suggest_pci_vendor);
  await screenshot(page, "rejected-1444");
  expect(state.writes[0].key).toMatch(/^[\da-f-]{36}$/i);
  expect(state.writes[0].body).toEqual(draft);

  await submit.click();
  await expect(file).toBeFocused();
  expect(state.writes).toEqual([state.writes[0], state.writes[0]]);

  const updated = { name: "data-tools", title: "Data tools", file: "versions: [3]" };
  await name.fill(updated.name);
  await title.fill(updated.title);
  await file.fill(updated.file);
  await vendor.clear();
  state.reject = false;
  await submit.click();
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.getByRole("rowheader", { name: updated.title })).toBeVisible();
  expect(state.writes[2].body).toEqual(updated);
  expect(state.writes[2].key).not.toBe(state.writes[0].key);

  await trigger.click();
  await name.fill("another-recipe");
  await title.fill("Another recipe");
  await file.fill("versions: [4]");
  state.admin = false;
  await submit.click();
  await expect(drawer.getByRole("alert")).toHaveText("Only administrators can change recipes.");
  await expect(submit).toBeDisabled();
  await expect(name).toHaveValue("another-recipe");
  await expect(title).toHaveValue("Another recipe");
  await expect(file).toHaveValue("versions: [4]");
  await expect(vendor).toHaveValue("");
  await screenshot(page, "permission-1444");

  await drawer.getByRole("button", { name: "Cancel" }).click();
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(trigger).toBeDisabled();
  expect(state.writes).toHaveLength(3);
});
