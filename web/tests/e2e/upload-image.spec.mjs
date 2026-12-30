// Verifies U16-A29 through the Images entry with the exported dashboard styles.
import { Buffer } from "node:buffer";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";

const evidence = process.env.A29_EVIDENCE_DIR;
const mib = 1048576;
const id = value => `0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b${String(value).padStart(2, "0")}`;
const timestamp = "2026-12-26T12:00:00Z";
const account = { id: id(10), username: "admin", display_name: "Lab Admin", kind: "local" };
const cluster = { quorum: "holds", voters_up: 1, voters: 1, nodes_up: 1, nodes: 2, status: "degraded",
  down: [{ node: { id: id(20), name: "cedar" }, since: timestamp }] };
const releases = [
  ["ubuntu", "24.04 LTS", 612], ["ubuntu", "22.04 LTS", 598], ["debian", "13", 402],
  ["rocky", "10", 540], ["alpine", "3.22", 58], ["fedora", "43", 470], ["almalinux", "9", 515],
].map(([family, version, size], index) => ({
  id: id(index + 1), family, version, size_bytes: size * mib,
  architecture: "x86_64", cloud_init: true, sha256: "a".repeat(64), refreshed_at: timestamp,
  source_url: "https://example.invalid/image", image_id: null, enabled: false, state: null, retired: false,
}));
const image = { id: id(23), name: "research seed", location: "nas", size_bytes: mib, state: "ready",
  enabled: false, uploaded_at: timestamp, etag: '"v1"', linked_orbs: 0 };
const operation = (id, kind, state) => ({ id, kind, state, target: { type: "image", id: image.id },
  steps: [], created_by: { name: account.display_name, kind: "account" }, created_at: timestamp });
const create = operation(id(24), "image.create", "queued");
const transfer = operation(id(25), "image.upload", "queued");

test("A29 on the exported Images page preserves rejected input and uploads bytes after create", async ({ page }) => {
  let alternate = false;
  let admin = true;
  let imported = false;
  const creates = [];
  const uploads = [];
  const tracked = [];
  const unexpected = [];
  const first = Promise.withResolvers();
  const startImport = Promise.withResolvers();
  const advanceImport = Promise.withResolvers();
  const finishImport = Promise.withResolvers();
  const list = items => ({ items, total_size: items.length });
  const problem = (route, status, body) => route.fulfill({
    status, contentType: "application/problem+json", body: JSON.stringify(body),
  });

  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    const method = request.method();
    const headers = request.headers();
    if (method === "GET") {
      if (path === "/auth/session") return route.fulfill({ json: {
        account, is_admin: admin, expires_at: "2027-12-01T00:00:00Z", csrf_token: "test-csrf", auth: "session",
      } });
      if (path === "/me") return route.fulfill({ json: {
        account: { ...account, is_admin: admin, created_at: timestamp },
        can_create_projects: true, project_limit: { created_projects: 0, over_limit: false },
      } });
      if (path === "/cluster/status") return route.fulfill({ json: cluster });
      if (!admin && path.startsWith("/admin/")) return problem(route, 403, { title: "Admin only" });
      if (path === "/admin/cluster") return route.fulfill({ json: { status: cluster, capacity: {} } });
      if (path === "/admin/image-catalog") return route.fulfill({ json: list(releases) });
      if (path === "/admin/images") return route.fulfill({ json: list(imported ? [image] : []) });
      if (path === "/admin/image-destinations") {
        return route.fulfill({ json: list(alternate ? [
          { location: "nas", node: null, available: true, recommended: true, free_bytes: 82 * 1073741824 },
          { location: "node", node: { id: id(20), name: "cedar" }, available: false, recommended: false, reason: "Offline" },
        ] : [
          { location: "node", node: { id: id(21), name: "forge-1" }, available: true, recommended: true,
            free_bytes: 318 * 1073741824 },
        ]) });
      }
      const op = [create, transfer].find(candidate => path === `/operations/${candidate.id}`);
      if (op) {
        const priorReads = tracked.filter(id => id === op.id).length;
        tracked.push(op.id);
        if (op.id === transfer.id) {
          if (priorReads === 0) {
            await startImport.promise;
            return route.fulfill({ json: { ...op, state: "running", progress_pct: 0 } });
          }
          if (priorReads === 1) {
            await advanceImport.promise;
            return route.fulfill({ json: { ...op, state: "running", progress_pct: 62 } });
          }
          await finishImport.promise;
          imported = true;
        }
        return route.fulfill({ json: { ...op, state: "succeeded" } });
      }
    }
    if (method === "POST" && path === "/admin/images") {
      creates.push({ body: request.postDataJSON(), key: headers["idempotency-key"], csrf: headers["x-csrf-token"] });
      if (creates.length === 1) {
        await first.promise;
        return problem(route, 422, { violations: [{ field: "/name", code: "conflict",
          message: "That image name is already in use." }] });
      }
      return route.fulfill({ status: 202, json: { operation: create, resource: { ...image, state: "uploading" } } });
    }
    if (method === "PUT" && path === `/admin/images/${image.id}/file`) {
      uploads.push({ body: request.postDataBuffer(), type: headers["content-type"], csrf: headers["x-csrf-token"] });
      return route.fulfill({ status: 202, json: transfer });
    }
    unexpected.push(`${method} ${path}`);
    return route.abort();
  });

  if (evidence) await mkdir(evidence, { recursive: true });
  const screenshot = async name => {
    if (evidence) await page.screenshot({ path: join(evidence, name), animations: "disabled" });
  };

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const browserErrors = [];
  page.on("pageerror", error => browserErrors.push(error.message));
  await page.goto("/admin/images/");
  const entry = page.getByRole("button", { name: "Upload image" });
  const drawer = page.getByRole("dialog", { name: "Upload image" });
  const choose = drawer.getByRole("button", { name: "Choose file" });
  const name = drawer.getByRole("textbox", { name: "Image name" });
  const family = drawer.getByRole("textbox", { name: "Family" });
  const version = drawer.getByRole("textbox", { name: "Version" });
  const user = drawer.getByRole("textbox", { name: "Default user (optional)" });
  const destination = drawer.getByRole("combobox", { name: "Store the original on" });
  const upload = drawer.getByRole("button", { name: "Upload", exact: true });
  const cancel = drawer.getByRole("button", { name: "Cancel" });

  await expect(entry).toBeEnabled();
  await expect(page.getByRole("table", { name: "Image catalog" })).toBeVisible();
  await entry.press("Enter");
  await expect(choose).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(name).toBeFocused();
  expect(await name.evaluate(element => globalThis.getComputedStyle(element).outlineStyle)).toBe("solid");
  await expect(upload).toBeDisabled();
  await expect(cancel).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Close", exact: true })).toBeVisible();
  await expect(destination).toHaveAttribute("data-value", "auto");
  await expect(destination).toHaveAccessibleDescription("No NAS configured. forge-1: 318 GiB free.");
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(entry).toBeFocused();
  expect(creates).toEqual([]);
  expect(uploads).toEqual([]);

  await entry.press("Enter");
  const chooser = page.waitForEvent("filechooser");
  await choose.press("Enter");
  await (await chooser).setFiles({ name: "lab.raw", mimeType: "application/octet-stream", buffer: Buffer.alloc(8 * mib) });
  await name.fill("lab-base-1");
  await family.fill("lab-base");
  await version.fill("1.0");
  await user.fill("lab");
  await expect(drawer.getByText("lab.raw")).toBeVisible();
  await expect(drawer.getByText("8 MiB", { exact: true })).toBeVisible();
  const guidance = drawer.getByText(/After import, review the image/);
  await expect(guidance).toBeInViewport({ ratio: 1 });
  await expect(upload).toBeEnabled();

  await page.evaluate(() => globalThis.document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const expectFont = async (selector, family) => {
    const { root } = await cdp.send("DOM.getDocument");
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
  };
  await expectFont(".upload-image-drawer h2", "Inter");
  const [panel, file, familyBox, versionBox, actions] = await Promise.all(
    [drawer, choose, family, version, upload].map(control => control.boundingBox()));
  expect(panel.x + panel.width).toBe(1440);
  expect(panel.width).toBe(520);
  expect(familyBox.y).toBe(versionBox.y);
  expect(file.y).toBeLessThan(familyBox.y);
  expect(actions.y).toBeGreaterThan(versionBox.y);
  await screenshot("A29-light-1440.png");
  const light = await drawer.evaluate(element => globalThis.getComputedStyle(element).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await drawer.evaluate(element => globalThis.getComputedStyle(element).backgroundColor)).not.toBe(light);
  await screenshot("A29-dark-1440.png");
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await drawer.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(upload).toBeInViewport();
  }
  expect((await version.boundingBox()).y).toBeGreaterThan((await family.boundingBox()).y);
  await screenshot("A29-dark-320.png");
  await page.emulateMedia({ colorScheme: "light" });
  await screenshot("A29-light-320.png");
  await guidance.scrollIntoViewIfNeeded();
  await expect(guidance).toBeInViewport({ ratio: 1 });
  await expect(upload).toBeInViewport({ ratio: 1 });

  await upload.press("Enter");
  const pending = drawer.getByRole("button", { name: "Uploading…" });
  await expect(pending).toHaveAttribute("aria-busy", "true");
  const progress = drawer.getByRole("progressbar");
  await expect(progress).toHaveAccessibleName("Image upload progress");
  await expect(progress).not.toHaveAttribute("value", /./);
  await expect(progress).toBeInViewport({ ratio: 1 });
  await expect(pending).toBeFocused();
  await pending.press("Enter");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeVisible();
  expect(creates).toEqual([{
    body: { name: "lab-base-1", family: "lab-base", version: "1.0", default_user: "lab", location: "node" },
    key: expect.stringMatching(/^[a-f0-9-]{36}$/), csrf: "test-csrf",
  }]);
  first.resolve();
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("lab-base-1");
  await expect(name).toHaveAccessibleDescription(/That image name is already in use/);
  await expect(drawer.getByText("lab.raw")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await drawer.locator(".upload-image-body").evaluate(element => { element.scrollTop = 0; });
  await screenshot("A29-rejected-light-1440.png");
  await cancel.click();
  await expect(entry).toBeFocused();
  expect(uploads).toEqual([]);

  alternate = true;
  await page.reload();
  await expect(entry).toBeEnabled();
  await expect(page.getByRole("table", { name: "Image catalog" })).toBeVisible();
  await expect(drawer).toHaveCount(0);
  expect(creates).toHaveLength(1);
  await entry.click();
  await expect(destination).toHaveAttribute("data-value", "nas");
  await expect(destination).toHaveAccessibleDescription("82 GiB free");
  await destination.click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await expect(page.getByRole("option", { name: "cedar · Offline" })).toBeDisabled();
  await page.keyboard.press("Escape");
  const bytes = Buffer.from([0x00, 0xff, 0x7f, 0x80]);
  await drawer.locator('input[type="file"]').setInputFiles({
    name: "seed.qcow2", mimeType: "application/octet-stream", buffer: bytes,
  });
  await name.fill(image.name);
  await upload.click();
  await expect(drawer.getByRole("status").filter({ hasText: transfer.id })).toBeVisible();
  await expect(progress).toHaveAccessibleName("Image import progress");
  await expect(progress).not.toHaveAttribute("value", /./);
  startImport.resolve();
  await expect(progress).toHaveAccessibleName("Image import progress · 0%");
  await expect(progress).toHaveAttribute("value", "0");
  advanceImport.resolve();
  await expect(progress).toHaveAccessibleName("Image import progress · 62%");
  await expect(progress).toHaveAttribute("value", "62");
  await page.evaluate(() => globalThis.document.fonts.ready);
  await expectFont(".upload-image-progress code", "IBM Plex Mono");
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(progress).toBeInViewport({ ratio: 1 });
    await expect(drawer.getByRole("button", { name: "Importing…" })).toBeInViewport({ ratio: 1 });
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      await screenshot(`A29-progress-${colorScheme}-${width}.png`);
    }
  }
  finishImport.resolve();
  await expect(drawer).toHaveCount(0);
  await expect(entry).toBeFocused();
  await expect(page.getByRole("row", { name: /research seed/ })).toBeVisible();
  const enabled = page.getByRole("switch", { name: "Enabled research seed" });
  await expect(enabled).toBeVisible();
  await expect(enabled).not.toBeChecked();
  expect(creates[1]).toEqual({
    body: { name: image.name, location: "nas" }, key: expect.stringMatching(/^[a-f0-9-]{36}$/), csrf: "test-csrf",
  });
  expect(uploads).toEqual([{ body: bytes, type: "application/octet-stream", csrf: "test-csrf" }]);
  expect(tracked.filter(id => id === create.id)).toHaveLength(1);
  expect(tracked.filter(id => id === transfer.id)).toHaveLength(3);

  admin = false;
  await page.reload();
  await expect(page.getByText("Only administrators can manage images.")).toBeVisible();
  await expect(entry).toBeDisabled();
  await expect(drawer).toHaveCount(0);
  expect(creates).toHaveLength(2);
  expect(uploads).toHaveLength(1);
  expect(unexpected).toEqual([]);
  expect(browserErrors).toEqual([]);
});
