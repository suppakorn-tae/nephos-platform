/* global document, getComputedStyle, innerWidth */
// Exercises A56 through the A15 route and the existing size owner.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { chromium, expect } from "@playwright/test";
import { build } from "esbuild";

const url = "https://size-actions.test/admin/sizes/";
const account = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01",
  username: "operator", display_name: "Operator", kind: "local",
};
const standard = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02",
  series: "z2", name: "standard", full_name: "z2.standard",
  millivcpu: 2000, ram_mib: 4096, workload_count: 6, etag: '"v1"',
};
const compact = {
  ...standard, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b03",
  series: "q5", name: "compact", full_name: "q5.compact",
  millivcpu: 375, ram_mib: 768, workload_count: 0, etag: '"v4"',
};
const unversioned = {
  ...standard, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b04",
  name: "legacy", full_name: "z2.legacy", etag: undefined,
};

test("row action labels and disabled controls reflect their inputs", async () => {
  const { outputFiles } = await build({
    stdin: {
      contents: `
        import { renderToStaticMarkup } from "react-dom/server";
        import { SizeActions } from "../app/admin/sizes/size-actions";
        export const render = (props) => renderToStaticMarkup(<SizeActions {...props} />);
      `,
      resolveDir: fileURLToPath(new URL(".", import.meta.url)),
      loader: "tsx",
    },
    bundle: true, jsx: "automatic", platform: "node", format: "cjs", write: false,
  });
  const module = { exports: {} };
  new Function("module", "exports", "require", outputFiles[0].text)(module, module.exports, createRequire(import.meta.url));
  const onAction = () => assert.fail("rendering an action must not invoke it");
  const allowed = module.exports.render({ name: standard.full_name, onAction });
  assert.match(allowed, /aria-label="Edit z2\.standard".*aria-label="Delete z2\.standard"/s);
  assert.doesNotMatch(allowed, / disabled=""/);
  const denied = module.exports.render({ name: compact.full_name, disabledReason: "Unavailable", onAction });
  assert.match(denied, /aria-label="Edit q5\.compact" disabled="".*aria-label="Delete q5\.compact" disabled=""/s);
});

test("size actions follow the catalog, permissions and keyboard entry", { timeout: 30000 }, async t => {
  const browser = await chromium.launch().catch(error => {
    if (!error.message.includes("Executable doesn't exist")) throw error;
    t.skip("Playwright Chromium is not installed");
  });
  if (!browser) return;
  t.after(() => browser.close());
  const bundle = await build({
    stdin: {
      contents: `
        import { createRoot } from "react-dom/client";
        import SizesPage from "../app/admin/sizes/page";
        createRoot(document.getElementById("root")).render(<SizesPage />);
      `,
      resolveDir: fileURLToPath(new URL(".", import.meta.url)),
      loader: "tsx",
    },
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-size-actions",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  const script = bundle.outputFiles.find(file => file.path.endsWith(".js")).text;
  const featureCss = bundle.outputFiles.find(file => file.path.endsWith(".css")).text;
  const dashboardCss = await readFile(new URL("../app/dashboard.css", import.meta.url), "utf8");
  const font = await readFile(new URL("../public/fonts/inter-variable.woff2", import.meta.url));
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
  let isAdmin = true;
  let rows = [standard, compact, unversioned];
  let allowDelete = false;
  const writes = [];
  await page.route(url, route => route.fulfill({
    contentType: "text/html", body: `<!doctype html><html lang="en"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script>`,
  }));
  await page.route("**/fixture.css", route => route.fulfill({
    contentType: "text/css", body: dashboardCss.replace(/^@import .*;$/gm, "") + featureCss,
  }));
  await page.route("**/fonts/inter-variable.woff2", route => route.fulfill({ contentType: "font/woff2", body: font }));
  await page.route("**/fixture.js", route => route.fulfill({ contentType: "text/javascript", body: script }));
  await page.route("**/api/v1/auth/session", route => route.fulfill({
    json: { auth: "session", account, is_admin: isAdmin, expires_at: "2028-01-01T00:00:00Z" },
  }));
  await page.route("**/api/v1/sizes?*", route => route.fulfill({
    json: { items: rows, total_size: rows.length },
  }));
  await page.route("**/api/v1/admin/sizes**", route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    writes.push({ method: request.method(), path,
      etag: request.headers()["if-match"] });
    if (allowDelete && request.method() === "DELETE" && path === `/api/v1/admin/sizes/${compact.id}`) {
      rows = rows.filter(size => size.id !== compact.id);
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ status: 409, json: {} });
  });

  await page.goto(url);
  const filter = page.getByRole("textbox", { name: "Filter sizes" });
  const edit = page.getByRole("button", { name: "Edit z2.standard" });
  const remove = page.getByRole("button", { name: "Delete z2.standard" });
  const panel = page.getByRole("dialog", { name: "Edit size" });
  await expect(edit).toHaveText("Edit");
  await expect(remove).toHaveText("Delete");
  await expect(edit).toBeVisible();
  await expect(remove).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit z2.legacy" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Delete z2.legacy" })).toBeDisabled();

  await filter.fill("standard");
  await page.keyboard.press("Tab"); // Series
  await page.keyboard.press("Tab"); // Clear filters
  await page.keyboard.press("Tab"); // Edit
  await expect(edit).toBeFocused();
  await expect(page.getByRole("tooltip")).toHaveText("Edit size");
  await expect(page.getByRole("tooltip")).toBeVisible();
  const light = await edit.evaluate(el => getComputedStyle(el).outlineColor);
  await page.emulateMedia({ colorScheme: "dark" });
  const dark = await edit.evaluate(el => getComputedStyle(el).outlineColor);
  assert.notEqual(light, dark);
  await expect(page.getByRole("tooltip")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await expect(edit).toBeFocused();
  await page.keyboard.press("Enter");
  const close = panel.getByRole("button", { name: "Close" });
  await expect(close).toBeFocused();
  await expect(panel.getByText("z2.standard", { exact: true })).toBeVisible();
  await expect(panel.getByLabel("RAM (MiB)")).toHaveValue("4096");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(edit).toBeFocused();
  await expect(filter).toHaveValue("standard");
  assert.deepEqual(writes, []);

  rows = [compact];
  await page.setViewportSize({ width: 320, height: 900 });
  await page.reload();
  const row = page.getByRole("row").filter({ hasText: "q5.compact" });
  const compactEdit = row.getByRole("button", { name: "Edit q5.compact" });
  const compactDelete = row.getByRole("button", { name: "Delete q5.compact" });
  await expect(row.getByText("0.375", { exact: true })).toBeVisible();
  await expect(row.getByText("768 MiB", { exact: true })).toBeVisible();
  await expect(panel).toBeHidden();
  for (const action of [compactEdit, compactDelete]) {
    await expect(action).toBeInViewport({ ratio: 1 });
    assert.ok((await action.boundingBox()).height >= 44);
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(writes, []);

  await compactDelete.press("Enter");
  const confirmation = page.getByRole("alertdialog", { name: "Remove q5.compact from the picker?" });
  const confirm = confirmation.getByRole("button", { name: "Delete size" });
  await expect(confirmation.getByRole("button", { name: "Cancel" })).toBeFocused();
  assert.deepEqual(writes, []);
  await confirm.click();
  await expect(confirmation.getByText(/Cannot delete q5\.compact/)).toBeVisible();
  await confirmation.getByRole("button", { name: "Close" }).click();
  await expect(confirmation).toBeHidden();
  await expect(compactDelete).toBeFocused();
  assert.deepEqual(writes, [{ method: "DELETE", path: `/api/v1/admin/sizes/${compact.id}`, etag: compact.etag }]);

  await compactDelete.press("Enter");
  await expect(confirmation).toBeVisible();
  isAdmin = false;
  await page.reload();
  await expect(compactEdit).toBeDisabled();
  await expect(compactDelete).toBeDisabled();
  await expect(confirmation).toBeHidden();
  assert.equal(writes.length, 1);

  isAdmin = true;
  allowDelete = true;
  await page.reload();
  await compactDelete.press("Enter");
  await confirm.click();
  await expect(confirmation).toBeHidden();
  await expect(row).toHaveCount(0);
  await expect(filter).toBeFocused();
});
