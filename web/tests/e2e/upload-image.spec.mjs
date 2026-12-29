// Verifies U16-A29 through the Images entry with the exported dashboard styles.
import { Buffer } from "node:buffer";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const evidence = process.env.A29_EVIDENCE_DIR;
const mib = 1048576;

test("A29 renders the owner draft, guards submission and preserves it after rejection", async ({ page }) => {
  const html = await readFile(new URL("../../out/admin/images/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const fixture = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/upload-image.tsx", import.meta.url))],
    bundle: true, write: false, jsx: "automatic", loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{
      name: "fixture-router",
      setup(bundle) {
        bundle.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "navigation", namespace: "fixture" }));
        bundle.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          contents: "export const usePathname = () => '/admin/images/'; export const useRouter = () => ({}); export const useSearchParams = () => new URLSearchParams();",
        }));
      },
    }],
  });
  await page.route("**/a29-fixture.js", route => route.fulfill({
    contentType: "text/javascript", body: fixture.outputFiles[0].text,
  }));
  await page.route("**/a29-fixture/**", route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>A29 Upload image fixture</title>${styles.join("")}
      <script defer src="/a29-fixture.js"></script></head><body><div id="fixture"></div></body></html>`,
  }));
  const requests = [];
  await page.route("**/api/**", route => {
    requests.push(route.request().method());
    return route.abort();
  });
  const submissions = [];
  const first = Promise.withResolvers();
  await page.exposeFunction("submitImage", (metadata, file) => {
    submissions.push({ metadata, file });
    return submissions.length === 1 ? first.promise : null;
  });
  if (evidence) await mkdir(evidence, { recursive: true });
  const screenshot = async name => {
    if (evidence) await page.screenshot({ path: join(evidence, name), animations: "disabled" });
  };

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const browserErrors = [];
  page.on("pageerror", error => browserErrors.push(error.message));
  await page.goto("/a29-fixture/");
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
  await entry.press("Enter");
  await expect(choose).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(name).toBeFocused();
  expect(await name.evaluate(element => globalThis.getComputedStyle(element).outlineStyle)).toBe("solid");
  await expect(upload).toBeDisabled();
  await expect(cancel).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Close", exact: true })).toBeVisible();
  await expect(destination).toHaveValue("auto");
  await expect(destination).toHaveAccessibleDescription("No NAS configured. forge-1: 318 GiB free.");
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(entry).toBeFocused();
  expect(submissions).toEqual([]);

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
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".upload-image-drawer h2" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBe(true);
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
  await guidance.scrollIntoViewIfNeeded();
  await expect(guidance).toBeInViewport({ ratio: 1 });
  await expect(upload).toBeInViewport({ ratio: 1 });

  await upload.press("Enter");
  const pending = drawer.getByRole("button", { name: "Uploading…" });
  await expect(pending).toHaveAttribute("aria-busy", "true");
  await expect(pending).toBeFocused();
  await pending.press("Enter");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeVisible();
  expect(submissions).toEqual([{
    metadata: { name: "lab-base-1", family: "lab-base", version: "1.0", default_user: "lab", location: "node" },
    file: { name: "lab.raw", size: 8 * mib },
  }]);
  first.resolve("That image name is already in use.");
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("lab-base-1");
  await expect(name).toHaveAccessibleDescription(/That image name is already in use/);
  await expect(drawer.getByText("lab.raw")).toBeVisible();
  await cancel.click();
  await expect(entry).toBeFocused();
  await page.reload();
  await expect(entry).toBeEnabled();
  await expect(drawer).toHaveCount(0);
  expect(submissions).toHaveLength(1);

  await page.goto("/a29-fixture/?alternate");
  await entry.click();
  await expect(destination).toHaveValue("nas");
  await expect(destination).toHaveAccessibleDescription("82 GiB free");
  await expect(destination.getByRole("option", { name: "cedar · Offline" })).toBeDisabled();
  await drawer.locator('input[type="file"]').setInputFiles({
    name: "seed.qcow2", mimeType: "application/octet-stream", buffer: Buffer.alloc(mib),
  });
  await name.fill("research seed");
  await upload.click();
  await expect(page.getByRole("status").filter({ hasText: "Import operation accepted" })).toBeVisible();
  expect(submissions[1]).toEqual({
    metadata: { name: "research seed", location: "nas" },
    file: { name: "seed.qcow2", size: mib },
  });

  await page.goto("/a29-fixture/?alternate&denied");
  await expect(entry).toBeDisabled();
  await expect(drawer).toHaveCount(0);
  expect(submissions).toHaveLength(2);
  expect(requests).toEqual([]);
  expect(browserErrors).toEqual([]);
});
