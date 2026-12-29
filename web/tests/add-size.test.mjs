// Checks A57 render inputs and exercises the exported route when evidence is requested.
/* global document, getComputedStyle */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { env } from "node:process";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { chromium, expect } from "@playwright/test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const bundle = await build({
  stdin: {
    resolveDir: fileURLToPath(new URL("./fixtures/", import.meta.url)),
    contents: 'export * from "./add-size"; export * from "./sizes";',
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
const { AddSizeFixture, fractionalDraft, wholeDraft, sizes, alternateSize } = await import(source);
hooks.deregister();

test("A57 renders supplied catalog, draft, availability and action permission", () => {
  const unexpected = () => assert.fail("Rendering triggered an action");
  const render = props => renderToStaticMarkup(createElement(AddSizeFixture, { unexpected, ...props }));
  const fractional = render({ admin: true });
  assert.match(fractional, /<dialog[^>]*aria-labelledby="add-size-title"/);
  for (const [field, value] of Object.entries(fractionalDraft)) {
    const id = field === "vcpu" ? "millivcpu" : field;
    assert.ok(fractional.includes(`for="size-${id}"`));
    assert.match(fractional, new RegExp(`id="size-${id}"[^>]*value="${value}"`));
  }
  assert.ok(fractional.includes("Sparks and Cubes can use c2.slice."));
  const whole = render({ admin: true, alternate: true });
  assert.ok(whole.includes(alternateSize.full_name));
  assert.ok(whole.includes('value="8192"'));
  assert.ok(whole.includes("Orbs require a whole number of vCPUs."));
  assert.ok(!whole.includes("Sparks and Cubes can use"));

  const failure = render({ admin: true, notice: "Review your draft and submit again." });
  assert.match(failure, /<div tabindex="-1"><div class="feedback-alert" data-tone="error"><div role="alert">Review your draft and submit again\./);

  const denied = render({ admin: false, alternate: true });
  assert.ok(denied.includes(alternateSize.full_name));
  assert.match(denied, /<button[^>]*disabled=""[^>]*><span class="button-label">Add size/);
  assert.doesNotMatch(denied, /<dialog/);

  const revoked = render({ admin: false, open: true });
  assert.match(revoked, /<dialog[^>]*aria-labelledby="add-size-title"/);
  assert.ok(revoked.includes('id="size-millivcpu"'));
  assert.ok(revoked.includes('value=".125"'));
  assert.match(revoked, /<button[^>]*disabled=""[^>]*type="submit"[^>]*><span class="button-label">Add size/);
});

const evidence = env.A57_EVIDENCE_DIR;
const origin = "https://fixture.test";
const exportDir = new URL("../out/", import.meta.url);
const mime = { html: "text/html", js: "application/javascript", css: "text/css", woff2: "font/woff2",
  svg: "image/svg+xml", png: "image/png" };

async function mountCatalog(t, { beforeCreate } = {}) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const catalog = { admin: true, rows: [...sizes], dropResponse: false };
  const writes = [];
  const committed = new Map();
  const account = { id: sizes[0].id, kind: "local", username: "operator", display_name: "Test Operator" };
  const problem = (route, status, code, slug, title, fields = {}) => route.fulfill({
    status, contentType: "application/problem+json", json: {
      type: `https://nephos.dev/problems/${slug}`, title, status, code, ...fields,
    },
  });
  await page.route(`${origin}/**`, async route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" && pathname.startsWith("/api/")) {
      assert.equal(pathname, "/api/v1/admin/sizes");
      assert.equal(request.method(), "POST");
      const key = request.headers()["idempotency-key"];
      assert.match(key, /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i);
      const rawBody = request.postData();
      const body = request.postDataJSON();
      writes.push({ body, rawBody, key });
      if (!catalog.admin) return problem(route, 403, "PERMISSION_DENIED", "permission-denied", "Permission Denied");
      const replay = committed.get(key);
      if (replay) {
        if (replay.rawBody !== rawBody) {
          return problem(route, 422, "IDEMPOTENCY_KEY_REUSED", "idempotency-key-reused", "Idempotency Key Reused");
        }
        return route.fulfill({ status: 201, json: replay.size });
      }
      if (await beforeCreate?.(route, body, problem)) return;
      const full_name = `${body.series}.${body.name}`;
      if (catalog.rows.some(size => size.full_name === full_name)) {
        return problem(route, 409, "ALREADY_EXISTS", "already-exists", "Already Exists");
      }
      const created = { ...body, id: randomUUID(), full_name, workload_count: 0, etag: '"v1"' };
      committed.set(key, { rawBody, size: created });
      catalog.rows.push(created);
      if (catalog.dropResponse) {
        catalog.dropResponse = false;
        return route.abort("connectionreset");
      }
      return route.fulfill({ status: 201, json: created });
    }
    if (pathname === "/api/v1/auth/session") {
      return route.fulfill({ json: { auth: "session", is_admin: catalog.admin, expires_at: "2029-01-01T00:00:00Z", account } });
    }
    if (pathname === "/api/v1/me") return route.fulfill({ json: { account } });
    if (pathname === "/api/v1/projects") return route.fulfill({ json: { items: [], total_size: 0 } });
    if (pathname === "/api/v1/sizes") return route.fulfill({ json: { items: catalog.rows, total_size: catalog.rows.length } });
    const file = pathname.endsWith("/") ? pathname + "index.html" : pathname;
    const contentType = mime[file.split(".").at(-1)];
    const body = contentType && await readFile(new URL(file.slice(1), exportDir)).catch(() => undefined);
    return body ? route.fulfill({ contentType, body }) : route.fulfill({ status: 404 });
  });
  const capture = async name => {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${evidence}/${name}.png` });
  };
  const trigger = page.getByRole("button", { name: "Add size", exact: true });
  const drawer = page.getByRole("dialog", { name: "Add size" });
  const close = drawer.getByRole("button", { name: "Close" });
  const cancel = drawer.getByRole("button", { name: "Cancel" });
  const add = drawer.getByRole("button", { name: "Add size" });
  const controls = [
    drawer.getByLabel("Series", { exact: true }), drawer.getByLabel("Name", { exact: true }),
    drawer.getByLabel(/vCPU · up to 3 decimal places/), drawer.getByLabel("RAM (MiB)"),
  ];
  const fillDraft = async draft => {
    for (const [index, value] of Object.values(draft).entries()) await controls[index].fill(value);
  };
  const expectDraft = async draft => {
    for (const [index, value] of Object.values(draft).entries()) await expect(controls[index]).toHaveValue(value);
  };
  await page.goto(`${origin}/admin/sizes/`);
  await expect(page.getByText(sizes[0].full_name, { exact: true })).toBeVisible();
  await expect(trigger).toBeEnabled();
  return { page, catalog, writes, capture, trigger, drawer, close, cancel, add, controls, fillDraft, expectDraft };
}

test("A57 opens from A15, handles keyboard, layout, rejection, success and reload", { skip: !evidence }, async t => {
  const { promise: holdResponse, resolve: releaseResponse } = Promise.withResolvers();
  t.after(releaseResponse);
  const { page, catalog, writes, capture, trigger, drawer, close, cancel, add, controls, fillDraft, expectDraft } =
    await mountCatalog(t, { async beforeCreate(route, body, problem) {
      if (body.ram_mib !== 8192) return false;
      await holdResponse;
      await problem(route, 422, "FAILED_PRECONDITION", "failed-precondition", "Failed Precondition", {
        violations: [{ field: "/ram_mib", code: "FAILED_PRECONDITION", message: "RAM is unavailable." }],
      });
      return true;
    } });
  const filter = page.getByPlaceholder("Filter sizes");
  await filter.fill("c2");
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(close).toBeFocused();
  for (const input of controls) {
    await page.keyboard.press("Tab");
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("");
  }
  await page.keyboard.press("Tab");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(add).toBeFocused();
  await expect(drawer).toBeVisible();
  await fillDraft(fractionalDraft);
  await expect(drawer.getByText(/Sparks and Cubes can use c2.slice/)).toBeVisible();

  const bounds = await drawer.boundingBox();
  assert.deepEqual(bounds, { x: 920, y: 48, width: 520, height: 852 });
  const field = await controls[0].boundingBox();
  assert.equal(field.x, bounds.x + 25);
  assert.equal(field.height, 32);
  assert.ok((await add.boundingBox()).y >= 840);
  await capture("light-1440");
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("DOM.enable");
  await devtools.send("CSS.enable");
  const { root } = await devtools.send("DOM.getDocument");
  const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#add-size-title" });
  const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
  assert.ok(fonts.some(font => /^Inter(?: Variable)?$/.test(font.familyName) && font.isCustomFont && font.glyphCount > 0));
  await devtools.detach();
  const light = await drawer.evaluate(element => getComputedStyle(element).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => drawer.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(light);
  await capture("dark-1440");
  await page.setViewportSize({ width: 320, height: 800 });
  assert.deepEqual(await drawer.boundingBox(), { x: 0, y: 48, width: 320, height: 752 });
  assert.ok(await drawer.evaluate(element => element.scrollWidth <= element.clientWidth));
  for (const button of [cancel, add]) {
    const box = await button.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 320 && box.y + box.height <= 800);
  }
  await capture("dark-320");
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(() => drawer.evaluate(element => getComputedStyle(element).backgroundColor)).toBe(light);
  await capture("light-320");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(filter).toHaveValue("c2");
  await trigger.click();
  await cancel.click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await controls[0].fill(wholeDraft.series);

  catalog.rows = [alternateSize];
  catalog.admin = false;
  await page.reload();
  await expect(page.getByText(alternateSize.full_name, { exact: true })).toBeVisible();
  await expect(trigger).toBeDisabled();
  await expect(drawer).toHaveCount(0);
  assert.deepEqual(writes, []);

  catalog.admin = true;
  await page.reload();
  await expect(trigger).toBeEnabled();
  await trigger.click();
  await fillDraft(wholeDraft);
  await expect(drawer.getByText("Orbs require a whole number of vCPUs.")).toBeVisible();
  await controls[2].fill("4.0001");
  await add.click();
  await expect(controls[2]).toBeFocused();
  await expect(controls[2]).toHaveAttribute("aria-invalid", "true");
  assert.deepEqual(writes, []);
  await controls[2].fill(wholeDraft.vcpu);
  await add.click();
  await expect(drawer.getByRole("button", { name: "Adding…" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await capture("pending-dark-1440");
  releaseResponse();
  await expect(drawer.getByText("RAM is unavailable.")).toBeVisible();
  await expect(controls[3]).toBeFocused();
  await expectDraft(wholeDraft);
  await capture("rejection-dark-1440");

  await controls[3].fill("4096");
  await add.click();
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.getByText("edge3.worker", { exact: true })).toBeVisible();
  assert.equal(writes.length, 2);
  for (const [index, ram_mib] of [8192, 4096].entries()) {
    assert.deepEqual(writes[index].body, { series: "edge3", name: "worker", millivcpu: 4000, ram_mib });
  }
  assert.notEqual(writes[0].key, writes[1].key);
  await page.reload();
  await expect(page.getByText("edge3.worker", { exact: true })).toBeVisible();
  await expect(drawer).toHaveCount(0);
  assert.equal(writes.length, 2);
});

test("A57 keeps the original request replayable after an edited submission conflicts", { skip: !evidence }, async t => {
  const { page, catalog, writes, capture, trigger, drawer, add, controls, fillDraft, expectDraft } = await mountCatalog(t);
  const alert = drawer.getByRole("alert");
  const wasLost = /The request could not be completed\. Your draft is preserved\./;
  const getSize = name => catalog.rows.find(size => size.full_name === name);

  await trigger.click();
  await fillDraft(fractionalDraft);
  catalog.dropResponse = true;
  await add.click();
  await expect(alert).toHaveText(wasLost);
  await expectDraft(fractionalDraft);
  await page.setViewportSize({ width: 320, height: 800 });
  await capture("lost-response-light-320");
  const original = getSize("c2.slice");
  assert.ok(original);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].body.millivcpu, 125);

  await controls[2].fill("00.125");
  await controls[3].fill("0768");
  assert.equal(writes.length, 1);
  await add.click();
  await expect(drawer).toHaveCount(0);
  await expect(page.getByText("c2.slice", { exact: true })).toBeVisible();
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[1], writes[0]);
  assert.deepEqual(catalog.rows.filter(size => size.full_name === "c2.slice"), [original]);

  await page.setViewportSize({ width: 1440, height: 900 });
  await trigger.click();
  await fillDraft(wholeDraft);
  catalog.dropResponse = true;
  await add.click();
  await expect(alert).toHaveText(wasLost);
  await expectDraft(wholeDraft);
  assert.equal(writes.length, 3);
  assert.notEqual(writes[2].key, writes[0].key);

  const edited = { ...wholeDraft, ram_mib: "4096" };
  await fillDraft(edited);
  assert.equal(writes.length, 3);
  await add.click();
  await expect(alert).toHaveText(/This size conflicts with an existing resource/);
  await expectDraft(edited);
  await capture("edited-retry-conflict-light-1440");
  assert.equal(writes.length, 4);
  assert.notEqual(writes[3].key, writes[2].key);
  assert.deepEqual(writes[3].body, { ...writes[2].body, ram_mib: 4096 });
  assert.equal(getSize("edge3.worker").ram_mib, 8192);

  await controls[3].fill(wholeDraft.ram_mib);
  assert.equal(writes.length, 4);
  await add.click();
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();
  assert.equal(writes.length, 5);
  assert.deepEqual(writes[4], writes[2]);
  assert.equal(catalog.rows.filter(size => size.full_name === "edge3.worker").length, 1);

  await page.reload();
  await expect(page.getByText("edge3.worker", { exact: true })).toBeVisible();
  await expect(drawer).toHaveCount(0);
  assert.equal(writes.length, 5);

  await trigger.click();
  const collisionDraft = { ...wholeDraft, name: "worker3" };
  await fillDraft(collisionDraft);
  // Force the next generated UUID to match an earlier committed request.
  await page.evaluate(key => {
    const generate = globalThis.crypto.randomUUID;
    globalThis.crypto.randomUUID = () => {
      globalThis.crypto.randomUUID = generate;
      return key;
    };
  }, writes[2].key);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 320, height: 800 });
  await add.click();
  await expect(alert).toHaveText("This request key was already used for different values. Review your draft and submit again.");
  await expect(drawer.locator('[tabindex="-1"]').filter({ hasText: "This request key was already used" })).toBeFocused();
  await expect(drawer.locator('[aria-invalid="true"]')).toHaveCount(0);
  await expectDraft(collisionDraft);
  await expect(add).toBeEnabled();
  await capture("key-reuse-dark-320");
  assert.equal(writes.length, 6);
  assert.equal(writes[5].key, writes[2].key);
  assert.equal(getSize("edge3.worker3"), undefined);
  await page.keyboard.press("Tab");
  await expect(controls[0]).toBeFocused();

  await add.click();
  await expect(drawer).toHaveCount(0);
  await expect(page.getByText("edge3.worker3", { exact: true })).toBeVisible();
  assert.equal(writes.length, 7);
  assert.equal(writes[6].rawBody, writes[5].rawBody);
  assert.notEqual(writes[6].key, writes[5].key);

  await trigger.click();
  await fillDraft({ ...wholeDraft, name: "worker4" });
  catalog.dropResponse = true;
  await add.click();
  await expect(alert).toHaveText(wasLost);
  assert.equal(writes.length, 8);
  await page.reload();
  await expect(page.getByText("edge3.worker4", { exact: true })).toBeVisible();
  await expect(drawer).toHaveCount(0);
  assert.equal(writes.length, 8);
});

test("A57 preserves the draft on 403 and requires fresh permission before another explicit submit", { skip: !evidence }, async t => {
  const { page, catalog, writes, capture, trigger, drawer, add, controls, fillDraft, expectDraft } = await mountCatalog(t);
  const check = drawer.getByRole("button", { name: "Check permission", exact: true });
  await trigger.click();
  await fillDraft(wholeDraft);
  catalog.admin = false;
  await add.click();

  await expect(drawer.getByRole("alert")).toHaveText("Only administrators can change sizes.");
  await expect(drawer.locator('[tabindex="-1"]').filter({ hasText: "Only administrators can change sizes." })).toBeFocused();
  await expectDraft(wholeDraft);
  await expect(add).toBeDisabled();
  await controls[2].press("Enter");
  await expect(add).toBeDisabled();
  assert.equal(writes.length, 1);

  const recheck = () => page.waitForResponse(response => new URL(response.url()).pathname === "/api/v1/auth/session");
  await Promise.all([recheck(), check.click()]);
  await expect(check).toBeEnabled();
  await expect(add).toBeDisabled();
  await expectDraft(wholeDraft);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 320, height: 800 });
  await capture("permission-rejection-dark-320");
  assert.equal(writes.length, 1);

  catalog.admin = true;
  await Promise.all([recheck(), check.click()]);
  await expect(add).toBeEnabled();
  await expect(add).toBeFocused();
  await expectDraft(wholeDraft);
  assert.equal(writes.length, 1);
  await add.press("Enter");
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.getByText("edge3.worker", { exact: true })).toBeVisible();
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[1], writes[0]);
});

test("A57 keeps page 2 rows after a 403 aborts Previous", { skip: !evidence }, async t => {
  const { promise: holdPrevious, resolve: releasePrevious } = Promise.withResolvers();
  t.after(releasePrevious);
  const { page, catalog, writes, trigger, drawer, add, fillDraft } = await mountCatalog(t);
  const listUrl = `${origin}/api/v1/sizes?*`;
  let delayFirstPage = false;
  await page.route(listUrl, async route => {
    const token = new URL(route.request().url()).searchParams.get("page_token");
    if (token === "page-2") return route.fulfill({ json: { items: [alternateSize], total_size: 3 } });
    if (delayFirstPage) {
      delayFirstPage = false;
      await holdPrevious;
      return route.abort();
    }
    return route.fulfill({ json: { items: sizes, total_size: 3, next_page_token: "page-2" } });
  });
  await page.reload();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("Page 2 · 3 total")).toBeVisible();
  await expect(page.getByRole("rowheader", { name: alternateSize.full_name })).toBeVisible();

  delayFirstPage = true;
  await Promise.all([
    page.waitForRequest(listUrl),
    page.getByRole("button", { name: "Previous", exact: true }).click(),
  ]);
  await expect(page.getByText("Loading sizes…")).toBeVisible();
  await trigger.click();
  await fillDraft(wholeDraft);
  catalog.admin = false;
  await add.click();
  await expect(drawer.getByRole("alert")).toHaveText("Only administrators can change sizes.");
  releasePrevious();

  const check = drawer.getByRole("button", { name: "Check permission" });
  await check.click();
  await expect(check).toBeEnabled();
  await drawer.getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("Page 2 · 3 total")).toBeVisible();
  await expect(page.getByRole("rowheader", { name: alternateSize.full_name })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: sizes[0].full_name })).toHaveCount(0);
  await expect(trigger).toBeDisabled();
  assert.equal(writes.length, 1);
});
