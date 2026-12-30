import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { catalog, debianImage, fixtureId, release, ubuntuImage } from "../fixtures/disable-image.mjs";

const image = {
  ...ubuntuImage, id: fixtureId(7), release_id: fixtureId(8), name: "ubuntu-22.04", version: "22.04 LTS",
  enabled: false, size_bytes: 598 * 1048576, linked_orbs: 0, usage_by_node: [], cached_on: [],
};
const custom = { ...debianImage, name: "lab-image", release_id: null, enabled: false, linked_orbs: 0, usage_by_node: [] };
const evidence = process.env.A33_EVIDENCE_DIR;

test.use({ colorScheme: "light", reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });

async function openFixture(page) {
  const html = await readFile(new URL("../../out/admin/images/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g).join("");
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/delete-image.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"' },
    banner: { js: "globalThis.process = globalThis.process || { env: {} };" },
  });
  const submits = [];
  const writes = [];
  await page.exposeFunction("recordA33", request => { submits.push(request); });
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET") writes.push({ method: request.method(), path });
    if (path === "/api/v1/auth/session") return route.fulfill({ json: {
      auth: "session", is_admin: true, expires_at: "2027-12-01T00:00:00Z",
      account: { id: fixtureId(21), username: "tk", display_name: "T K", kind: "local" },
    } });
    if (path === catalog) return route.fulfill({ json: { items: [
      release, { ...release, id: image.release_id, version: image.version, size_bytes: image.size_bytes },
    ], total_size: 2 } });
    if (path === "/api/v1/admin/images" && request.method() === "GET") {
      return route.fulfill({ json: { items: [ubuntuImage, image, custom], total_size: 3 } });
    }
    return route.fulfill({ status: 404, json: { title: "Not found" } });
  });
  await page.route("**/test-a33.js", route => route.fulfill({
    contentType: "text/javascript", body: bundle.outputFiles[0].text,
  }));
  await page.route("**/test-a33/", route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Images</title>${styles}<div id="fixture"></div><script defer src="/test-a33.js"></script>`,
  }));
  await page.goto("/test-a33/");
  return { submits, writes };
}

async function capture(page, state) {
  if (!evidence) return;
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(evidence, `U16-A33-${state}.png`) });
}

const selectedEntry = page => page.getByRole("button", { name: "Delete ubuntu-22.04 22.04 LTS" });

test("U16-A33 opens from its row, follows the reference layout, and returns focus without submitting", async ({ page }) => {
  const { submits, writes } = await openFixture(page);
  const entry = selectedEntry(page);
  await entry.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Delete Ubuntu Server 22.04 LTS?" });
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  const dismiss = dialog.getByRole("button", { name: "Close" });
  const confirm = dialog.getByRole("button", { name: "Delete image" });
  const input = dialog.getByRole("textbox", { name: "Type ubuntu-22.04 to confirm" });
  await expect(cancel).toBeFocused();
  await expect(dismiss).toBeVisible();
  await expect(confirm).toBeDisabled();
  await expect(input).toHaveValue("");
  const impact = dialog.getByText("This removes the 598 MiB original", { exact: false });
  await expect(impact).toContainText("No disks use this version. You can download it again from the catalog.");

  const box = await dialog.boundingBox();
  expect(box.width).toBeCloseTo(520, 0);
  expect(box.x + box.width / 2).toBeCloseTo(720, 0);
  expect(box.y + box.height / 2).toBeCloseTo(450, 0);
  expect((await impact.boundingBox()).y).toBeLessThan((await input.boundingBox()).y);
  expect((await input.boundingBox()).y).toBeLessThan((await confirm.boundingBox()).y);

  await page.evaluate(() => globalThis.document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".delete-image-dialog h2" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBe(true);
  await cdp.detach();

  for (const [colorScheme, surface] of [["light", "rgb(255, 255, 255)"], ["dark", "rgb(28, 30, 33)"]]) {
    await page.emulateMedia({ colorScheme });
    await expect(dialog).toHaveCSS("background-color", surface);
    await capture(page, `${colorScheme}-1440`);
    await page.setViewportSize({ width: 320, height: 640 });
    for (const control of [dismiss, input, cancel, confirm]) await expect(control).toBeInViewport();
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth &&
      element.getBoundingClientRect().right <= globalThis.innerWidth)).toBe(true);
    await capture(page, `${colorScheme}-320`);
    await page.setViewportSize({ width: 1440, height: 900 });
  }

  await page.keyboard.press("Shift+Tab");
  await expect(input).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dismiss).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(entry).toBeFocused();
  await entry.press("Enter");
  await cancel.click();
  await expect(entry).toBeFocused();
  await entry.press("Enter");
  await dismiss.click();
  await expect(entry).toBeFocused();
  await entry.press("Enter");
  await expect(dialog).toBeVisible();
  await page.reload();
  await expect(entry).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(submits).toEqual([]);
  expect(writes).toEqual([]);
});

test("U16-A33 submits only a freshly reviewed image and handles changed permission and failures", async ({ page }) => {
  const { submits, writes } = await openFixture(page);
  const entry = page.getByRole("button", { name: "Delete lab-image 13" });
  await entry.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Delete lab-image 13?" });
  const confirm = dialog.getByRole("button", { name: "Delete image" });
  const input = dialog.getByRole("textbox", { name: "Type lab-image to confirm" });
  const observe = (kind, image = custom, permitted = true, message) =>
    page.evaluate(value => globalThis.observeA33(value), {
      permitted, image, state: kind ? { imageId: image.id, kind, message } : undefined,
    });

  await expect(dialog.getByText(/402 MiB original from the shared image library/)).toBeVisible();
  await input.fill("Lab-image");
  await expect(confirm).toBeDisabled();
  await input.press("Enter");
  expect(submits).toEqual([]);

  await input.fill(custom.name);
  await observe(undefined, custom, false);
  await expect(dialog.getByRole("alert")).toContainText("Deletion is unavailable");
  await expect(confirm).toHaveCount(0);
  await observe(undefined);
  await expect(input).toHaveValue("");
  await input.fill(custom.name);
  await confirm.press("Enter");
  await expect.poll(() => submits).toEqual([{ imageId: custom.id, ifMatch: custom.etag }]);

  await observe("pending");
  await expect(dialog.getByRole("status")).toHaveText("Deleting image…");
  await expect(confirm).toHaveCount(0);
  await observe("refreshing");
  await expect(dialog.getByRole("status")).toContainText("Refreshing the image");
  const fresh = { ...custom, etag: '"reviewed"', location: "node", node: ubuntuImage.node, size_bytes: 310 * 1048576 };
  await observe("review", fresh);
  await expect(dialog.getByRole("status")).toContainText("Review the updated impact");
  await expect(dialog.getByText(/310 MiB original from forge-1/)).toBeVisible();
  await expect(input).toHaveValue("");
  await expect(confirm).toBeDisabled();
  expect(submits).toHaveLength(1);
  await input.fill(fresh.name);
  await confirm.click();
  await expect.poll(() => submits).toEqual([
    { imageId: custom.id, ifMatch: custom.etag }, { imageId: fresh.id, ifMatch: fresh.etag },
  ]);

  await observe("failure", fresh, false, "Could not reload image usage.");
  const error = dialog.getByRole("alert");
  await expect(error).toHaveText("Could not reload image usage.");
  await expect(error.locator("../..")).toBeFocused();
  await expect(confirm).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(entry).toBeFocused();
  expect(submits).toHaveLength(2);
  expect(writes).toEqual([]);
});
