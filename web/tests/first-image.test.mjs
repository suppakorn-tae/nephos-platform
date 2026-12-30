/* global document, getComputedStyle, innerWidth */
import { chooseOption } from "./choose-option.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { URL, fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../app/admin/images/images-view.tsx", import.meta.url))],
  bundle: true, jsx: "automatic", platform: "node", format: "cjs", write: false, loader: { ".css": "empty" },
  packages: "external",
});
const module = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)(require, module, module.exports);
const { ImagesView } = module.exports;

const id = number => `0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b${String(number).padStart(2, "0")}`;
const releases = [
  ["ubuntu", "24.04 LTS", 612], ["ubuntu", "22.04 LTS", 598], ["debian", "13", 402],
  ["rocky", "10", 540], ["alpine", "3.22", 58], ["fedora", "43", 470], ["almalinux", "9", 515],
].map(([family, version, mib], index) => ({
  id: id(index + 1), family, version, size_bytes: mib * 1048576, architecture: "x86_64", cloud_init: true,
  source_url: "https://example.invalid/image", sha256: "a".repeat(64), refreshed_at: "2026-12-26T12:00:00Z",
  image_id: null, enabled: false, state: null, retired: false,
}));
const changedRelease = { ...releases[4], id: id(8), version: "3.25", size_bytes: 71 * 1048576, retired: true };
const inert = () => assert.fail("Mounting A23 cannot invoke a callback");

function render(overrides) {
  return renderToStaticMarkup(createElement(ImagesView, { owner: {
    releases, images: [], notice: {}, busy: {}, draft: {}, operations: {}, load: inert,
    refresh: inert, enable: inert, toggle: inert, ...overrides,
  } }));
}

test("A23 renders the observed releases and empty library with explicit controls", () => {
  const markup = render();
  assert.match(markup, /Images <span>\(7\)/);
  assert.match(markup, /No images downloaded yet/);
  assert.match(markup, /24\.04 LTS/);
  assert.match(markup, /612 MiB/);
  assert.match(markup, /aria-label="Filter images"/);
  assert.match(markup, /aria-label="Filter by status"/);
  assert.match(markup, /Refresh catalog/);
  assert.match(markup, /Rows per page/);
  assert.match(markup, /1–7 of 7/);
  assert.match(markup, /<button[^>]*disabled[^>]*><span[^>]*>Import URL/);
  assert.match(markup, /<button[^>]*disabled[^>]*><span[^>]*>Upload image/);
});

test("A23 follows changed release values and suppresses refused actions", () => {
  const markup = render({ releases: [changedRelease], deniedEnable: true, deniedRefresh: true });
  assert.match(markup, /Images <span>\(1\)/);
  assert.match(markup, /Alpine Linux/);
  assert.match(markup, /3\.25/);
  assert.match(markup, /71 MiB/);
  assert.match(markup, /Retired/);
  assert.doesNotMatch(markup, /Ubuntu Server|>Enable<\/span>/);
  assert.match(markup, /<button[^>]*aria-disabled="true"[^>]*><span[^>]*>Refresh catalog/);
  assert.doesNotMatch(render({ releases: undefined, deniedRead: true }), /Refresh catalog|Image catalog/);
  const installed = render({ releases: [], images: [{
    id: id(10), name: "Course image", version: "2027.1", size_bytes: 23 * 1048576,
    enabled: true, state: "ready", etag: '"v1"', cached_on: [{ id: id(9), name: "cedar" }], linked_orbs: 3,
  }] });
  assert.match(installed, /Course image/);
  assert.match(installed, /cedar/);
  assert.match(installed, /aria-checked="true"[^>]*aria-label="Enabled Course image 2027.1"/);
  assert.doesNotMatch(installed, /No images downloaded yet/);
});

// The default unit suite runs before the static build and browser installation in CI.
const evidence = process.env.A23_EVIDENCE_DIR;
test("A23 through the exported Images entry, including keyboard, reload and recovery", {
  skip: !evidence && "Set A23_EVIDENCE_DIR after building the export and installing Chromium.",
}, async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
  const requests = [];
  let catalog = releases;
  let admin = true;
  let refreshStatus = 204;
  let readStatus = 200;
  const node = { id: id(9), name: "cedar" };
  const status = { quorum: "holds", voters_up: 1, voters: 1, nodes_up: 1, nodes: 2, status: "degraded", down: [{ node, since: "2026-12-26T12:00:00Z" }] };
  const catalogPath = "/api/v1/admin/image-catalog";
  const imagesPath = "/api/v1/admin/images";
  const out = new URL("../out/", import.meta.url);
  await mkdir(evidence, { recursive: true });
  await page.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (!path.startsWith("/api/")) {
      const file = new URL(path.endsWith("/") ? `.${path}index.html` : `.${path}`, out);
      return route.fulfill({ path: fileURLToPath(file) }).catch(() => route.fulfill({ status: 404 }));
    }

    const method = request.method();
    requests.push({ path, method, key: request.headers()["idempotency-key"], token: url.searchParams.get("page_token") });
    if (path === `${catalogPath}/refresh`) {
      return route.fulfill({ status: refreshStatus });
    }
    if (path === catalogPath || path === imagesPath) {
      if (!admin) return route.fulfill({ status: 403 });
      if (readStatus !== 200) return route.fulfill({ status: readStatus });
      if (path === imagesPath) return route.fulfill({ json: { items: [], total_size: 0 } });
      const remaining = url.searchParams.get("page_token") === "more";
      return route.fulfill({ json: {
        items: remaining ? catalog.slice(4) : catalog.slice(0, 4),
        total_size: catalog.length, next_page_token: !remaining && catalog.length > 4 ? "more" : undefined,
      } });
    }
    if (path === "/api/v1/admin/image-destinations") {
      return route.fulfill({ json: { items: [], total_size: 0 } });
    }
    if (path === "/api/v1/cluster/status") return route.fulfill({ json: status });
    if (path === "/api/v1/me") return route.fulfill({ json: {
      account: { id: id(11), kind: "local", username: "tester", display_name: "Test Operator", is_admin: admin,
        created_at: "2026-12-26T12:00:00Z", sign_in: { has_password: true, has_sso: false, sso_only: false } },
      project_limit: { created_projects: 0, over_limit: false }, can_create_projects: true,
    } });
    return route.fulfill({ status: 404 });
  });

  const writes = () => requests.filter(({ method }) => method !== "GET");
  const main = page.getByRole("main");
  const table = main.getByRole("table", { name: "Image catalog" });
  const refresh = main.getByRole("button", { name: "Refresh catalog" });
  const filter = main.getByRole("textbox", { name: "Filter images" });
  const firstRow = table.getByRole("row", { name: /Ubuntu Server 24.04 LTS/ });
  const take = name => page.screenshot({ path: join(evidence, name), animations: "disabled" });

  await page.goto("http://localhost/admin/overview/");
  const entry = page.getByRole("navigation", { name: "Administration navigation" }).getByRole("link", { name: "Images" });
  await entry.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/admin\/images\/$/);
  await expect(main.getByRole("heading", { name: "Images", level: 1 })).toBeVisible();
  await expect(main.getByRole("button", { name: "Upload image" })).toBeDisabled();
  await expect(main.getByRole("button", { name: "Import URL" })).toBeDisabled();
  await expect(table.getByRole("row")).toHaveCount(8);
  await expect(main.getByText(/No images downloaded yet/)).toBeVisible();
  await expect(main.getByRole("combobox", { name: "Rows per page" })).toHaveAttribute("data-value", "25");
  assert.deepEqual(requests.filter(({ path }) => path === catalogPath || path === imagesPath)
    .map(({ path, token }) => [path, token]), [[catalogPath, null], [catalogPath, "more"], [imagesPath, null]]);
  assert.deepEqual(writes(), []);

  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".images-heading h1" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  assert.ok(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0));

  const panel = main.getByRole("region", { name: "Images (7)" });
  const [panelBox, filterBox, tableBox] = await Promise.all([panel.boundingBox(), filter.boundingBox(), table.boundingBox()]);
  assert.ok(panelBox.x < filterBox.x && panelBox.x === tableBox.x - 1);
  assert.ok(filterBox.y + filterBox.height < tableBox.y);
  await take("light-1440.png");
  const light = await panel.evaluate(element => getComputedStyle(element).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  assert.notEqual(await panel.evaluate(element => getComputedStyle(element).backgroundColor), light);
  await take("dark-1440.png");
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `horizontal overflow at ${width}px`);
    await expect(refresh).toBeVisible();
    await expect(firstRow).toBeVisible();
  }
  await take("dark-320.png");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });

  await refresh.focus();
  await page.keyboard.press("Tab");
  await expect(filter).toBeFocused();
  assert.equal(await filter.evaluate(element => getComputedStyle(element).outlineStyle), "solid");
  await filter.fill("Debian");
  await expect(table.getByRole("row")).toHaveCount(2);
  await filter.clear();
  await chooseOption(main.getByRole("combobox", { name: "Filter by status" }), "Available");
  const enable = firstRow.getByRole("button", { name: "Enable", exact: true });
  await enable.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await expect(dialog.getByText("No image destinations are available.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(enable).toBeFocused();
  assert.deepEqual(writes(), []);

  refreshStatus = 503;
  await refresh.press("Enter");
  await expect(main.getByRole("alert")).toContainText("Showing the last verified list");
  await expect(firstRow).toBeVisible();
  await expect(refresh).toBeFocused();
  await take("refresh-failed.png");

  refreshStatus = 204;
  readStatus = 503;
  await refresh.press("Enter");
  await expect(main.getByRole("alert")).toContainText("Could not reload images");
  await expect(firstRow).toBeVisible();
  catalog = [changedRelease];
  readStatus = 200;
  await main.getByRole("button", { name: "Retry loading images" }).press("Enter");
  await expect(main.getByRole("heading", { name: "Images", level: 1 })).toBeFocused();
  const changed = table.getByRole("row", { name: /Alpine Linux 3.25/ });
  await expect(changed).toContainText("71 MiB");
  await expect(changed.getByRole("button", { name: "Enable" })).toBeDisabled();
  await expect(firstRow).toHaveCount(0);
  assert.deepEqual(writes().map(({ path, method }) => [path, method]),
    [[`${catalogPath}/refresh`, "POST"], [`${catalogPath}/refresh`, "POST"]]);
  assert.match(writes()[0].key, /^[\da-f-]{36}$/);
  assert.equal(writes()[1].key, writes()[0].key);

  catalog = [{ ...changedRelease, version: "3.26" }];
  await refresh.press("Enter");
  const refreshed = table.getByRole("row", { name: /Alpine Linux 3.26/ });
  await expect(refreshed).toBeVisible();
  assert.notEqual(writes()[2].key, writes()[1].key);

  refreshStatus = 403;
  await refresh.press("Enter");
  await expect(refresh).toBeDisabled();
  await expect(main.getByRole("alert")).toContainText("HTTP 403");
  await expect(refreshed).toBeVisible();
  await refresh.press("Enter");
  assert.equal(writes().length, 4);

  await page.reload();
  await expect(refreshed).toBeVisible();
  assert.equal(writes().length, 4);
  admin = false;
  await page.reload();
  await expect(main.getByRole("alert")).toContainText("Only administrators can manage images.");
  await expect(refresh).toHaveCount(0);
  await expect(table).toHaveCount(0);
  assert.equal(writes().length, 4);
});
