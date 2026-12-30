// Opens A36 from Images and exercises the validation callbacks against the static export styles.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { releases } from "../fixtures/enable-image.mjs";
import { alternateValidation, referenceValidation } from "../fixtures/import-validation.mjs";

const entryFor = page => page.getByRole("button", { name: "Import URL", exact: true });
const evidence = process.env.A36_EVIDENCE_DIR;

test.use({ colorScheme: "light", reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });

async function mount(page, initial) {
  const html = await readFile("out/admin/images/index.html", "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g).join("");
  const bundle = await build({
    entryPoints: ["tests/fixtures/import-validation.tsx"],
    bundle: true, jsx: "automatic", write: false, loader: { ".css": "empty" },
    globalName: "importValidationFixture",
    define: { "process.env.NODE_ENV": '"production"' },
    banner: { js: "globalThis.process = globalThis.process || { env: {} };" },
  });
  const submits = [];
  const writes = [];
  await page.exposeFunction("recordImageImport", draft => { submits.push(draft); });
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    if (request.method() !== "GET") {
      writes.push(request.url());
      return route.fulfill({ status: 405 });
    }
    const items = request.url().includes("/admin/image-catalog?") ? releases : [];
    return route.fulfill({ json: { items, total_size: items.length } });
  });
  await page.route("**/test-a36.js", route => route.fulfill({
    contentType: "text/javascript",
    body: `${bundle.outputFiles[0].text}\nimportValidationFixture.mountImportValidation(${JSON.stringify(initial)});`,
  }));
  await page.route("**/test-a36/", route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Images</title>${styles}<div id="fixture"></div><script defer src="/test-a36.js"></script>`,
  }));
  await page.goto("/test-a36/");
  await expect(page.getByRole("table", { name: "Image catalog" })).toBeVisible();
  return { submits, writes };
}

async function capture(page, state) {
  if (evidence) await page.screenshot({ path: join(evidence, `A36-${state}.png`) });
}

test("A36 shows the rejected draft in both themes, keeps keyboard access and exits without a write", async ({ page }) => {
  const { submits, writes } = await mount(page, referenceValidation);
  const entry = entryFor(page);
  await entry.press("Enter");
  const drawer = page.getByRole("dialog", { name: "Import from URL" });
  const source = drawer.getByRole("textbox", { name: "Source URL" });
  const name = drawer.getByRole("textbox", { name: "Image name" });
  const family = drawer.getByRole("textbox", { name: "Family" });
  const version = drawer.getByRole("textbox", { name: "Version" });
  const submit = drawer.getByRole("button", { name: "Import", exact: true });
  const guidance = drawer.getByText("Custom image", { exact: true });
  await expect(source).toBeFocused();
  for (const [control, field] of [[source, "source_url"], [name, "name"], [family, "family"], [version, "version"],
    [drawer.getByRole("textbox", { name: "Default user (optional)" }), "default_user"]]) {
    await expect(control).toBeVisible();
    await expect(control).toHaveValue(referenceValidation.draft[field]);
  }
  await expect(source).toHaveAccessibleDescription(referenceValidation.fieldErrors.source_url[0]);
  await expect(name).toHaveAccessibleDescription(referenceValidation.fieldErrors.name[0]);
  await expect(drawer.getByRole("combobox", { name: "Store the original on" })).toHaveText("Automatic");
  await expect(drawer.getByText("No NAS configured. forge-1 has 318 GiB free.")).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Cancel" })).toBeVisible();
  await expect(submit).toBeDisabled();
  await expect(guidance).toBeInViewport({ ratio: 1 });

  await page.evaluate(() => globalThis.document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".import-image-drawer .form-field-label" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBe(true);
  await cdp.detach();

  await expect(drawer).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(name).toHaveCSS("border-top-color", "rgb(201, 48, 44)");
  await capture(page, "light-1440");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(drawer).toHaveCSS("background-color", "rgb(28, 30, 33)");
  await expect(name).toHaveCSS("border-top-color", "rgb(242, 139, 130)");
  await capture(page, "dark-1440");
  expect((await family.boundingBox()).y).toBe((await version.boundingBox()).y);
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 640 });
    expect(await drawer.evaluate(element => element.scrollWidth <= element.clientWidth &&
      element.getBoundingClientRect().right <= globalThis.innerWidth)).toBe(true);
    await expect(submit).toBeInViewport({ ratio: 1 });
  }
  expect((await family.boundingBox()).y).toBeLessThan((await version.boundingBox()).y);
  await capture(page, "dark-320");
  await guidance.scrollIntoViewIfNeeded();
  await expect(guidance).toBeInViewport({ ratio: 1 });
  await expect(submit).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Tab");
  await expect(name).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(entry).toBeFocused();
  await entry.press("Enter");
  await expect(source).toBeFocused();
  await page.reload();
  await expect(entry).toBeEnabled();
  await expect(drawer).toHaveCount(0);
  expect(submits).toEqual([]);
  expect(writes).toEqual([]);
});

test("A36 keeps remaining errors during edits and gates the next action on current permission", async ({ page }) => {
  const { submits, writes } = await mount(page, referenceValidation);
  const entry = entryFor(page);
  await entry.click();
  const drawer = page.getByRole("dialog", { name: "Import from URL" });
  const source = drawer.getByRole("textbox", { name: "Source URL" });
  const name = drawer.getByRole("textbox", { name: "Image name" });
  const submit = drawer.getByRole("button", { name: "Import", exact: true });
  await source.fill(alternateValidation.draft.source_url);
  await expect(source).toBeFocused();
  await expect(source).not.toHaveAttribute("aria-invalid", "true");
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(submit).toBeDisabled();
  await source.press("Enter");

  await page.evaluate(observation => globalThis.observeImageImport(observation), alternateValidation);
  await expect(name).toBeFocused();
  await expect(name).toHaveAccessibleDescription(alternateValidation.fieldErrors.name[0]);
  await expect(drawer.getByText("Shared image library · 82 GiB free")).toBeVisible();
  await name.press("Enter");
  expect(submits).toEqual([]);
  const correctedName = `${alternateValidation.draft.name}-v2`;
  await name.fill(correctedName);
  await expect(submit).toBeEnabled();
  await submit.press("Enter");
  await expect.poll(() => submits).toEqual([{ ...alternateValidation.draft, name: correctedName }]);

  await page.evaluate(observation => globalThis.observeImageImport(observation), {
    ...alternateValidation, permitted: false,
  });
  const close = drawer.getByRole("button", { name: "Close", exact: true });
  await expect(close).toBeFocused();
  await expect(drawer.getByRole("status").filter({ hasText: "Only administrators can import images." })).toBeVisible();
  await expect(source).toBeDisabled();
  await expect(submit).toBeDisabled();
  await close.press("Enter");
  await expect(drawer).toHaveCount(0);
  await expect(entry).toBeDisabled();
  await expect(page.getByRole("heading", { name: "Images", level: 1 })).toBeFocused();
  expect(submits).toHaveLength(1);
  expect(writes).toEqual([]);
});
