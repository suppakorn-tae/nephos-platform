// Exercises S11 with the shared dashboard shell and a test-only updateVolume owner.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-s11/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles, "the dashboard export links its compiled styles").toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/volume-edit.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s11",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

async function mount(page, { search = "", update = () => 200 } = {}) {
  const writes = [];
  const reads = [];
  const requests = [];
  await page.exposeFunction("observeVolumeUpdate", intent => { writes.push(intent); return update(); });
  await page.exposeFunction("observeVolumeRefresh", scope => { reads.push(scope); });
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });
  await page.route("**/api/**", route => route.abort());
  await page.route(`**${path}fixture.js`, route => route.fulfill({ contentType: "text/javascript", body: assets.js }));
  await page.route(`**${path}fixture.css`, route => route.fulfill({ contentType: "text/css", body: assets.css }));
  await page.route(url => url.pathname === path, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>S11 Edit volume</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"><script defer src="${path}fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>`,
  }));
  await page.goto(path + search);
  return { writes, reads, requests };
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const drawer = page => page.getByRole("dialog", { name: "Edit volume" });
const field = (page, label) => drawer(page).getByRole("textbox", { name: label, exact: true });
const deleteWithOrb = page => drawer(page).getByRole("combobox", { name: "Delete with Orb" });
const save = page => button(drawer(page), "Save changes");

for (const [capture, theme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`S11 ${capture} opens from the row Edit action and restores focus on exit`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { writes, requests } = await mount(page);
    const entry = button(page, "Edit scratch-old");
    const filter = page.getByRole("searchbox", { name: "Filter by name or Orb" });
    await entry.press("Enter");
    await expect(field(page, "Name")).toBeFocused();
    await expect(field(page, "Name")).toHaveValue("scratch-old");
    expect(await field(page, "Name").evaluate(input => [input.selectionStart, input.selectionEnd])).toEqual([0, 11]);
    await expect(field(page, "Size")).toHaveValue("50 GiB");
    await expect(field(page, "Size")).toHaveJSProperty("readOnly", true);
    await expect(field(page, "Node")).toHaveValue("hestia");
    await expect(field(page, "Node")).toHaveJSProperty("readOnly", true);
    await expect(deleteWithOrb(page)).toHaveText("No");
    await expect(drawer(page).getByText("A detached data volume stays on its current node and storage pool.")).toBeVisible();
    await expect(save(page)).toBeDisabled();
    await expect(drawer(page)).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    const bounds = await drawer(page).boundingBox();
    expect(bounds).toEqual(width === 320
      ? { x: 0, y: 0, width: 320, height: 900 }
      : { x: 920, y: 48, width: 520, height: 852 });
    await expect(save(page)).toBeInViewport();

    if (env.U31_S11_EVIDENCE_DIR) {
      await mkdir(env.U31_S11_EVIDENCE_DIR, { recursive: true });
      await page.evaluate(() => globalThis.document.fonts.ready);
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".volume-edit-drawer h2" });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts).toContainEqual(expect.objectContaining({ familyName: "Inter Variable", isCustomFont: true }));
      await session.detach();
      await page.screenshot({ path: join(env.U31_S11_EVIDENCE_DIR, `S11-edit-volume-${capture}.png`) });
    }

    await page.keyboard.press("Tab");
    await expect(field(page, "Size")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(field(page, "Node")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(deleteWithOrb(page)).toBeFocused();
    await deleteWithOrb(page).press("Enter");
    await page.getByRole("option", { name: "Yes" }).press("Enter");
    await expect(deleteWithOrb(page)).toHaveText("Yes");
    await expect(deleteWithOrb(page)).toBeFocused();
    await expect(save(page)).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(drawer(page)).toHaveCount(0);
    await expect(entry).toBeFocused();

    await filter.fill("scratch");
    await entry.press("Enter");
    await expect(deleteWithOrb(page)).toHaveText("No");
    await button(drawer(page), "Cancel").press("Enter");
    await expect(entry).toBeFocused();
    await expect(filter).toHaveValue("scratch");

    await entry.press("Enter");
    await field(page, "Name").fill("discard-on-reload");
    await page.reload();
    await expect(entry).toBeVisible();
    await expect(drawer(page)).toHaveCount(0);
    expect(writes).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("S11 preserves alternate edits after 412 and requires an explicit save with the refreshed ETag", async ({ page }) => {
  let attempts = 0;
  const { writes, reads, requests } = await mount(page, { search: "?alternate", update: () => ++attempts === 1 ? 412 : 200 });
  await button(page, "Edit archive-data").press("Enter");
  await expect(field(page, "Name")).toHaveValue("archive-data");
  await expect(field(page, "Node")).toHaveValue("recovery-node");
  await expect(field(page, "Size")).toHaveValue("384 GiB");
  await expect(deleteWithOrb(page)).toHaveText("Yes");

  await field(page, "Name").fill(" ");
  await expect(field(page, "Name")).toHaveAttribute("aria-invalid", "true");
  await expect(save(page)).toBeDisabled();
  await field(page, "Name").fill("archive-restored");
  await deleteWithOrb(page).press("Enter");
  await page.getByRole("option", { name: "No" }).press("Enter");
  await save(page).press("Enter");
  const refresh = button(drawer(page), "Refresh and review");
  await expect(refresh).toBeFocused();
  await expect(drawer(page).getByRole("alert")).toContainText("volume-update-412");
  await expect(field(page, "Name")).toHaveValue("archive-restored");
  await expect(deleteWithOrb(page)).toHaveText("No");
  await expect(save(page)).toBeDisabled();
  await field(page, "Name").press("Enter");
  expect(writes).toHaveLength(1);

  await refresh.press("Enter");
  await expect(field(page, "Size")).toHaveValue("512 GiB");
  await expect(field(page, "Name")).toBeFocused();
  await expect(field(page, "Name")).toHaveValue("archive-restored");
  await expect(save(page)).toBeEnabled();
  const scope = { projectId: "project-rescue", volumeId: "volume-archive-data" };
  expect(reads).toEqual([scope]);
  expect(writes).toHaveLength(1);
  await save(page).press("Enter");
  await expect(button(page, "Edit archive-restored")).toBeFocused();
  expect(writes).toEqual(['"revision-archive-data"', '"revision-refreshed"'].map(ifMatch => ({
    ...scope, ifMatch, patch: { name: "archive-restored", delete_with_workload: false },
  })));
  expect(requests).toEqual([]);
});

test("S11 respects denied entry and permission loss while editing", async ({ page }) => {
  const { writes, requests } = await mount(page, { search: "?alternate&viewer" });
  const entry = button(page, "Edit archive-data");
  await expect(entry).toBeHidden();
  await expect(drawer(page)).toHaveCount(0);

  await page.goto(path + "?alternate");
  await entry.press("Enter");
  await field(page, "Name").fill("unsaved");
  await page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event("revoke-volume-edit")));
  await expect(field(page, "Name")).toHaveValue("unsaved");
  await expect(field(page, "Name")).toHaveJSProperty("readOnly", true);
  await expect(deleteWithOrb(page)).toBeDisabled();
  await expect(save(page)).toBeDisabled();
  await field(page, "Name").press("Enter");
  await button(drawer(page), "Close edit volume").press("Enter");
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry).toBeHidden();
  expect(writes).toEqual([]);
  expect(requests).toEqual([]);
});
