// Exercises A37 with observed listAdminImages and updateImage responses.
import { readFile } from "node:fs/promises";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { alternateImage, catalogImages, referenceImage } from "../fixtures/custom-image.mjs";
import { releases } from "../fixtures/enable-image.mjs";

test.use({ viewport: { width: 1440, height: 904 }, colorScheme: "light", reducedMotion: "reduce" });

async function mount(page, initial, { conflict = false, permitted = true } = {}) {
  const html = await readFile("out/admin/images/index.html", "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g).join("");
  const bundle = await build({
    entryPoints: ["tests/fixtures/custom-image.tsx"],
    bundle: true, jsx: "automatic", write: false, loader: { ".css": "empty" }, globalName: "customImageFixture",
    define: { "process.env.NODE_ENV": '"production"' },
    banner: { js: "globalThis.process = globalThis.process || { env: {} };" },
  });
  let image = initial;
  const mutations = [];
  const list = items => ({ items, total_size: items.length });
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (method === "GET") {
      if (path === "/api/v1/admin/image-catalog") return route.fulfill({ json: list(releases) });
      if (path === "/api/v1/admin/images") return permitted
        ? route.fulfill({ json: list([...catalogImages, image]) })
        : route.fulfill({ status: 403, json: { title: "Admin only" } });
      return route.fulfill({ status: 404 });
    }
    mutations.push({ path, method, body: request.postDataJSON(), etag: request.headers()["if-match"] });
    if (method !== "PATCH" || path !== `/api/v1/admin/images/${image.id}`) return route.fulfill({ status: 405 });
    if (conflict && mutations.length === 1) {
      image = { ...image, etag: '"research-current"' };
      return route.fulfill({ status: 412, json: { title: "Image changed" } });
    }
    image = { ...image, enabled: request.postDataJSON().enabled, etag: '"enabled"' };
    return route.fulfill({ json: image });
  });
  await page.route("**/test-a37.js", route => route.fulfill({
    contentType: "text/javascript",
    body: `${bundle.outputFiles[0].text}\ncustomImageFixture.mountCustomImage(${JSON.stringify(initial)});`,
  }));
  await page.route("**/test-a37/", route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Images</title>${styles}<div id="fixture"></div><script defer src="/test-a37.js"></script>`,
  }));
  await page.goto("/test-a37/");
  await expect(page.getByRole("heading", { name: "Images", level: 1 })).toBeVisible();
  return mutations;
}

function controls(page, image) {
  const title = `${image.name} ${image.version}`;
  const row = page.getByRole("row").filter({ has: page.getByRole("button", { name: title, exact: true }) });
  return {
    row, details: row.getByRole("button", { name: title, exact: true }),
    enabled: row.getByRole("switch", { name: `Enabled ${title}`, exact: true }),
  };
}

async function review(page, details) {
  await expect(page.getByRole("button", { name: "Import URL" })).toBeEnabled();
  await page.getByRole("button", { name: "Import URL" }).press("Enter");
  const drawer = page.getByRole("dialog", { name: "Import from URL" });
  const entry = drawer.getByRole("button", { name: "Review image" });
  await expect(entry).toBeFocused();
  await entry.press("Enter");
  await expect(drawer).toHaveCount(0);
  await expect(details).toBeFocused();
}

test("A37 opens the catalog review, supports keyboard use and never writes on reload", async ({ page }) => {
  const mutations = await mount(page, referenceImage);
  const { row, details, enabled } = controls(page, referenceImage);
  const filter = page.getByRole("textbox", { name: "Filter images" });
  await filter.fill("Debian");
  await expect(row).toHaveCount(0);
  await review(page, details);
  await expect(filter).toHaveValue("");
  await expect(page.getByRole("table", { name: "Image catalog" }).getByRole("row")).toHaveCount(9);
  await expect(page.getByRole("button", { name: "Upload image" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Filter by status" })).toBeVisible();
  await expect(page.getByText("1–8 of 8")).toBeVisible();
  await expect(row.getByText("Disabled", { exact: true })).toBeVisible();
  await expect(row.getByText("720 MiB")).toBeVisible();
  await expect(enabled).toBeEnabled();
  await expect(enabled).not.toBeChecked();
  await page.keyboard.press("Tab");
  await expect(enabled).toBeFocused();

  await page.evaluate(() => globalThis.document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".images-heading h1" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBe(true);
  await cdp.detach();

  const panel = page.locator(".images-panel");
  await expect(panel).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.screenshot({ path: "/tmp/U16-A37-evidence/light-1440.png" });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(panel).toHaveCSS("background-color", "rgb(28, 30, 33)");
  await page.screenshot({ path: "/tmp/U16-A37-evidence/dark-1440.png" });
  await page.setViewportSize({ width: 320, height: 700 });
  await enabled.scrollIntoViewIfNeeded();
  await expect(enabled).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
  await page.screenshot({ path: "/tmp/U16-A37-evidence/dark-320.png" });

  await details.press("Enter");
  const dialog = page.getByRole("dialog", { name: "lab-base 1.0" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(details).toBeFocused();
  await page.reload();
  await expect(enabled).not.toBeChecked();
  expect(mutations).toEqual([]);
});

test("A37 uses changed values, reports stale updates and waits for explicit retry", async ({ page }) => {
  const mutations = await mount(page, alternateImage, { conflict: true });
  const { row, details, enabled } = controls(page, alternateImage);
  await review(page, details);
  await expect(row.getByText("936 MiB", { exact: true })).toBeVisible();
  await expect(row.getByText("cedar", { exact: true })).toBeVisible();
  await expect(row.getByText("3", { exact: true })).toBeVisible();
  await enabled.press("Space");
  await expect(row.getByRole("status").filter({ hasText: "This image changed" })).toBeVisible();
  await expect(enabled).not.toBeChecked();
  const request = { path: `/api/v1/admin/images/${alternateImage.id}`, method: "PATCH", body: { enabled: true } };
  expect(mutations).toEqual([{ ...request, etag: alternateImage.etag }]);
  await row.getByRole("button", { name: "Save intended setting" }).press("Enter");
  await expect(enabled).toBeChecked();
  await expect(row.getByText("Ready", { exact: true })).toBeVisible();
  expect(mutations).toEqual([{ ...request, etag: alternateImage.etag }, { ...request, etag: '"research-current"' }]);
});

test("A37 leaves review and publication unavailable when admin permission is denied", async ({ page }) => {
  const mutations = await mount(page, alternateImage, { permitted: false });
  await expect(page.getByRole("alert")).toContainText("Only administrators can manage images.");
  await expect(page.getByRole("button", { name: "Import URL" })).toBeDisabled();
  await expect(page.getByRole("switch")).toHaveCount(0);
  expect(mutations).toEqual([]);
});
