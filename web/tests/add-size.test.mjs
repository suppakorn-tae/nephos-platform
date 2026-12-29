// Checks A57 render inputs and exercises the exported route when evidence is requested.
/* global document, getComputedStyle */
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

  const denied = render({ admin: false, alternate: true });
  assert.ok(denied.includes(alternateSize.full_name));
  assert.match(denied, /<button[^>]*disabled=""[^>]*><span class="button-label">Add size/);
  assert.doesNotMatch(denied, /<dialog/);
});

const evidence = env.A57_EVIDENCE_DIR;
const origin = "https://fixture.test";
const exportDir = new URL("../out/", import.meta.url);
const mime = { html: "text/html", js: "application/javascript", css: "text/css", woff2: "font/woff2",
  svg: "image/svg+xml", png: "image/png" };

test("A57 opens from A15, handles keyboard, layout, rejection, success and reload", { skip: !evidence }, async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  let admin = true;
  let rows = sizes;
  const writes = [];
  const account = { id: sizes[0].id, kind: "local", username: "operator", display_name: "Test Operator" };
  let releaseResponse;
  const holdResponse = new Promise(resolve => { releaseResponse = resolve; });
  t.after(releaseResponse);
  await page.route(`${origin}/**`, async route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" && pathname.startsWith("/api/")) {
      const body = request.postDataJSON();
      writes.push({ pathname, method: request.method(), body, key: request.headers()["idempotency-key"] });
      if (writes.length === 1) {
        await holdResponse;
        return route.fulfill({ status: 422, contentType: "application/problem+json", json: {
          violations: [{ field: "/ram_mib", code: "invalid", message: "RAM is unavailable." }],
        } });
      }
      const created = { ...sizes[0], ...body, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b04",
        full_name: `${body.series}.${body.name}` };
      rows = [...rows, created];
      return route.fulfill({ status: 201, json: created });
    }
    if (pathname === "/api/v1/auth/session") {
      return route.fulfill({ json: { auth: "session", is_admin: admin, expires_at: "2029-01-01T00:00:00Z", account } });
    }
    if (pathname === "/api/v1/me") return route.fulfill({ json: { account } });
    if (pathname === "/api/v1/projects") return route.fulfill({ json: { items: [], total_size: 0 } });
    if (pathname === "/api/v1/sizes") return route.fulfill({ json: { items: rows, total_size: rows.length } });
    const file = pathname.endsWith("/") ? pathname + "index.html" : pathname;
    const contentType = mime[file.split(".").at(-1)];
    const body = contentType && await readFile(new URL(file.slice(1), exportDir)).catch(() => undefined);
    return body ? route.fulfill({ contentType, body }) : route.fulfill({ status: 404 });
  });
  const capture = async name => {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${evidence}/${name}.png` });
  };
  await page.goto(`${origin}/admin/sizes/`);
  await expect(page.getByText(sizes[0].full_name, { exact: true })).toBeVisible();
  const trigger = page.getByRole("button", { name: "Add size", exact: true });
  await expect(trigger).toBeEnabled();
  const filter = page.getByPlaceholder("Filter sizes");
  await filter.fill("c2");
  await trigger.focus();
  await page.keyboard.press("Enter");

  const drawer = page.getByRole("dialog", { name: "Add size" });
  const close = drawer.getByRole("button", { name: "Close" });
  const cancel = drawer.getByRole("button", { name: "Cancel" });
  const add = drawer.getByRole("button", { name: "Add size" });
  const controls = [
    drawer.getByLabel("Series", { exact: true }), drawer.getByLabel("Name", { exact: true }),
    drawer.getByLabel(/vCPU · up to 3 decimal places/), drawer.getByLabel("RAM (MiB)"),
  ];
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
  for (const [index, value] of Object.values(fractionalDraft).entries()) await controls[index].fill(value);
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

  rows = [alternateSize];
  admin = false;
  await page.reload();
  await expect(page.getByText(alternateSize.full_name, { exact: true })).toBeVisible();
  await expect(trigger).toBeDisabled();
  await expect(drawer).toHaveCount(0);
  assert.deepEqual(writes, []);

  admin = true;
  await page.reload();
  await expect(trigger).toBeEnabled();
  await trigger.click();
  for (const [index, value] of Object.values(wholeDraft).entries()) await controls[index].fill(value);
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
  for (const [index, value] of Object.values(wholeDraft).entries()) await expect(controls[index]).toHaveValue(value);
  await capture("rejection-dark-1440");

  await controls[3].fill("4096");
  await add.click();
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.getByText("edge3.worker", { exact: true })).toBeVisible();
  assert.equal(writes.length, 2);
  for (const [index, ram_mib] of [8192, 4096].entries()) {
    assert.equal(writes[index].pathname, "/api/v1/admin/sizes");
    assert.equal(writes[index].method, "POST");
    assert.ok(writes[index].key);
    assert.deepEqual(writes[index].body, { series: "edge3", name: "worker", millivcpu: 4000, ram_mib });
  }
  await page.reload();
  await expect(page.getByText("edge3.worker", { exact: true })).toBeVisible();
  await expect(drawer).toHaveCount(0);
  assert.equal(writes.length, 2);
});
