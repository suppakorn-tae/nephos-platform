// Checks the A62 view, with static-export browser evidence when A62_EVIDENCE_DIR is set.
/* global document, getComputedStyle */
import { chooseOption } from "./choose-option.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { env } from "node:process";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { chromium, expect } from "@playwright/test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const deviceId = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02";
const nodeId = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b03";
const projects = ["research", "platform", "imaging"].map((name, index) => ({
  id: `0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0${4 + index}`,
  name,
  created_at: "2026-01-01T00:00:00Z",
}));
const device = {
  id: deviceId, node: { id: nodeId, name: "compute-west" }, pci_address: "0000:81:00.0",
  vendor_id: "10de", description: "Compute Accelerator 24 GB", class: "GPU",
  state: "assigned", project: projects[0], etag: '"v1"',
};
const second = {
  ...device, id: nodeId, node: { id: deviceId, name: "edge-south" }, pci_address: "0000:03:00.0",
  description: "Long-name PCI capture adapter for the edge cluster", class: null, state: "found", project: null,
};

const bundle = await build({
  stdin: {
    resolveDir: fileURLToPath(new URL("../app/admin/devices/", import.meta.url)),
    contents: `export { DevicesView } from "./devices-view";
      export { changes, attachedRefusal, rebaseAssignmentDraft } from "./use-devices";`,
  },
  jsx: "automatic", platform: "node", format: "esm", packages: "external", bundle: true,
  loader: { ".css": "empty" }, write: false,
});
const source = `data:text/javascript,${encodeURIComponent(bundle.outputFiles[0].text)}`;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL !== source) return nextResolve(specifier, context);
    const path = specifier === "next/navigation" ? "next/navigation.js" : specifier;
    return nextResolve(path, { ...context, parentURL: import.meta.url });
  },
});
const { DevicesView, changes, attachedRefusal, rebaseAssignmentDraft } = await import(source);
hooks.deregister();

const inert = () => assert.fail("Rendering the draft must not call an action");
function render(overrides = {}) {
  return renderToStaticMarkup(createElement(DevicesView, {
    owner: {
      nav: { number: 1, size: 25, node: "" }, nodes: [device.node], admin: true,
      page: { items: [device], total_size: 1 }, selected: device, projects,
      draft: { assignable: true, project_id: projects[1].id }, canSave: true, pending: false, fields: {},
      open: inert, submit: inert, edit: inert, close: inert, ...overrides,
    },
  }));
}

test("A62 renders A18 data, labeled controls and the supplied assignment draft", () => {
  const markup = render();
  assert.match(markup, /<dialog[^>]*aria-labelledby="device-assignment-title"/);
  assert.match(markup, /Device assignment<\/h2>/);
  assert.match(markup, /Compute Accelerator 24 GB <code>0000:81:00.0<\/code>/);
  assert.match(markup, /The selected project can attach the device to one Orb on compute-west\./);
  assert.match(markup, /for="device-assignable">Passthrough/);
  assert.match(markup, /for="device-project_id">Project/);
  assert.match(markup, /value="true"><span[^>]*>Enabled/);
  assert.match(markup, new RegExp(`value="${projects[1].id}"><span[^>]*>platform`));
  assert.match(markup, />Save assignment<\/span>/);
  assert.match(markup, />Cancel<\/span>/);
});

test("A62 follows a different device, missing options and the action permission", () => {
  const markup = render({
    selected: second, projects: [], draft: { assignable: false, project_id: "" }, canSave: false,
    notice: "Could not load projects. Close and try again.",
  });
  assert.match(markup, /edge-south/);
  assert.match(markup, /value="false"><span[^>]*>Disabled/);
  assert.match(markup, /value=""><span[^>]*>None/);
  assert.match(markup, /aria-disabled="true"[^>]*><span class="button-label">Save assignment/);
  assert.match(markup, /role="alert">.*Could not load projects/);
  const denied = render({ admin: false });
  assert.doesNotMatch(denied, /<dialog|Edit assignment|Save assignment/);
});

test("412 replay preserves explicit changes and adopts untouched refreshed values", () => {
  const attempted = changes(second, { assignable: false, project_id: projects[1].id });
  assert.deepEqual(attempted, { project_id: projects[1].id });
  const refreshed = { ...second, state: "assigned", project: projects[2], etag: '"v2"' };
  const draft = rebaseAssignmentDraft(refreshed, attempted);
  assert.deepEqual(draft, { assignable: true, project_id: projects[1].id });
  assert.deepEqual(changes(refreshed, draft), attempted);
  assert.deepEqual(rebaseAssignmentDraft(refreshed, { assignable: false, project_id: null }), {
    assignable: false, project_id: "",
  });
  assert.equal(attachedRefusal({ ...refreshed, state: "attached" }, draft), true);
});

const evidence = env.A62_EVIDENCE_DIR;
const app = "http://fixture.test/admin/devices/";
const exportDir = new URL("../out/", import.meta.url);
const mime = new Map([
  ["html", "text/html"], ["js", "application/javascript"], ["css", "text/css"],
  ["svg", "image/svg+xml"], ["woff2", "font/woff2"],
]);

async function openDashboard(t, { rows, permissions, reject }) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const account = { id: deviceId, kind: "local", username: "admin", display_name: "Test Admin", is_admin: permissions.admin };
  const patches = [];
  let reads = 0;
  await page.route("http://fixture.test/**", async route => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (pathname === "/api/v1/auth/session") {
      return route.fulfill({ json: { auth: "session", is_admin: permissions.admin, expires_at: "2029-01-01T00:00:00Z", account } });
    }
    if (pathname === "/api/v1/me") return route.fulfill({ json: { account } });
    if (pathname === "/api/v1/projects") return route.fulfill({ json: { items: projects, total_size: projects.length } });
    if (pathname === "/api/v1/admin/devices") {
      reads++;
      return route.fulfill({ json: { items: rows, total_size: rows.length } });
    }
    if (pathname.startsWith("/api/v1/admin/devices/") && req.method() === "PATCH") {
      patches.push({ id: pathname.split("/").at(-1), tag: req.headers()["if-match"], body: req.postDataJSON() });
      return reject(route, patches.length);
    }
    const path = pathname.endsWith("/") ? pathname + "index.html" : pathname;
    const type = mime.get(path.split(".").at(-1));
    if (type) {
      const body = await readFile(new URL(path.slice(1), exportDir)).catch(() => undefined);
      if (body) return route.fulfill({ contentType: type, body });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto(app);
  return { page, patches, reads: () => reads };
}

async function capture(page, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${evidence}/${name}.png` });
}

test("A62 keyboard entry, themed drawer, exit and reload on the static export", { skip: !evidence }, async t => {
  const permissions = { admin: true };
  const { page, patches, reads } = await openDashboard(t, {
    rows: [device, second], permissions,
    reject: () => assert.fail("Entry, draft edits and reload must not write"),
  });
  const trigger = page.getByRole("button", { name: `Edit assignment for ${device.description}` });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Device assignment" });
  const close = dialog.getByRole("button", { name: "Close" });
  await expect(close).toBeFocused();
  const passthrough = dialog.getByRole("combobox", { name: "Passthrough" });
  const project = dialog.getByRole("combobox", { name: "Project" });
  await page.keyboard.press("Tab");
  await expect(passthrough).toBeFocused();
  await expect(passthrough).toHaveValue("true");
  await expect(project).toHaveValue(projects[0].id);
  await chooseOption(project, projects[1].id);
  const save = dialog.getByRole("button", { name: "Save assignment" });
  await expect(save).toBeEnabled();
  await save.focus();
  await page.keyboard.press("Tab");
  // Chromium can visit the browser chrome between the last and first dialog controls.
  if (!(await close.evaluate(element => element === document.activeElement))) await page.keyboard.press("Tab");
  await expect(close).toBeFocused();

  const drawer = await dialog.boundingBox();
  assert.deepEqual(drawer, { x: 920, y: 48, width: 520, height: 852 });
  const background = () => dialog.evaluate(element => getComputedStyle(element).backgroundColor);
  const light = await background();
  await capture(page, "light-1440");
  await page.emulateMedia({ colorScheme: "dark" });
  assert.notEqual(await background(), light);
  await capture(page, "dark-1440");
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const bounds = await dialog.boundingBox();
    const footer = await save.boundingBox();
    assert.equal(bounds.x + bounds.width, width);
    assert.ok(footer.x >= 0 && footer.x + footer.width <= width);
    assert.ok(footer.y + footer.height <= 900);
    assert.ok(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth));
  }
  await capture(page, "dark-320");

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  const otherTrigger = page.getByRole("button", { name: `Edit assignment for ${second.description}` });
  await otherTrigger.click();
  await expect(dialog.getByText(second.node.name, { exact: true })).toBeVisible();
  await expect(passthrough).toHaveValue("false");
  await expect(project).toHaveValue("");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(otherTrigger).toBeFocused();

  await otherTrigger.click();
  await chooseOption(passthrough, "true");
  await chooseOption(project, projects[2].id);
  await page.reload();
  await expect(otherTrigger).toBeVisible();
  await expect(dialog).toHaveCount(0);
  assert.equal(reads(), 2);
  permissions.admin = false;
  await page.reload();
  await expect(page.getByText("Only administrators can view devices.")).toBeVisible();
  await expect(otherTrigger).toHaveCount(0);
  assert.equal(reads(), 2);
  assert.deepEqual(patches, []);
});

test("A62 keeps the draft on rejection and retries from the reviewed ETag", { skip: !evidence }, async t => {
  const rows = [{ ...device, state: "found", project: null }];
  const { page, patches, reads } = await openDashboard(t, {
    rows, permissions: { admin: true },
    reject(route, attempt) {
      if (attempt === 1) return route.fulfill({ status: 422, contentType: "application/problem+json", body: JSON.stringify({
        violations: [{ field: "/project_id", code: "invalid", message: "Review the selected project." }],
      }) });
      if (attempt === 2) {
        rows[0] = { ...rows[0], state: "assigned", project: projects[2], etag: '"v2"' };
        return route.fulfill({ status: 412, json: {} });
      }
      rows[0] = { ...rows[0], project: projects[1], etag: '"v3"' };
      return route.fulfill({ json: rows[0], headers: { etag: '"v3"' } });
    },
  });
  await page.getByRole("button", { name: `Edit assignment for ${device.description}` }).click();
  const dialog = page.getByRole("dialog", { name: "Device assignment" });
  const project = dialog.getByRole("combobox", { name: "Project" });
  const passthrough = dialog.getByRole("combobox", { name: "Passthrough" });
  const save = dialog.getByRole("button", { name: "Save assignment" });
  await chooseOption(project, projects[1].id);
  await save.click();
  await expect(dialog.getByText("Review the selected project.")).toBeVisible();
  await expect(project).toBeFocused();
  await expect(project).toHaveValue(projects[1].id);
  await expect(passthrough).toHaveValue("false");
  await save.click();
  const review = dialog.getByRole("status").filter({ hasText: "This device changed" });
  await expect(review).toContainText("Current project");
  await expect(review).toContainText(projects[2].name);
  await expect(project).toHaveValue(projects[1].id);
  await expect(passthrough).toHaveValue("true");
  assert.equal(reads(), 2);
  assert.equal(patches.length, 2);
  await capture(page, "stale-review-1440");
  await save.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("cell", { name: projects[1].name })).toBeVisible();
  assert.deepEqual(patches, ['"v1"', '"v1"', '"v2"'].map(tag => ({
    id: deviceId, tag, body: { project_id: projects[1].id },
  })));
});
