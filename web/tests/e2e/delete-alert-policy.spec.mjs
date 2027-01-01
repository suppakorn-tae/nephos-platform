// Exercises the O24 dialog from the policy row, including keyboard, themes and stale-delete recovery.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-o24/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/delete-alert-policy.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-o24",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = { styles, ...Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text])) };
});

async function mount(page, search = "", respond = () => 204) {
  const writes = [];
  const refreshes = [];
  const requests = [];
  await page.exposeFunction("observeDeleteAlertPolicy", intent => {
    writes.push(intent);
    return respond(writes.length);
  });
  await page.exposeFunction("observeRefreshAlertPolicy", scope => { refreshes.push(scope); });
  await page.route("**/*", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push(request.url());
      return route.abort();
    }
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>U39-O24</title>
      ${assets.styles}<link rel="stylesheet" href="${path}delete-alert-policy.css">
      <script defer src="${path}delete-alert-policy.js"></script></head><body><div id="fixture"></div></body></html>` });
    const asset = pathname.slice(path.length);
    if (pathname.startsWith(path) && assets[asset]) return route.fulfill({
      contentType: asset.endsWith(".js") ? "text/javascript" : "text/css", body: assets[asset],
    });
    return route.continue();
  });
  await page.goto(path + search);
  return { writes, refreshes, requests };
}

const dialog = page => page.getByRole("alertdialog");
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const confirm = page => button(dialog(page), "Delete policy");
const cancel = page => button(dialog(page), "Cancel");
const trigger = (page, name) => button(page, `More actions for ${name}`);

async function openDelete(page, name) {
  await trigger(page, name).press("Enter");
  await page.getByRole("menuitem", { name: "Delete policy" }).press("Enter");
  await expect(cancel(page)).toBeFocused();
}

for (const [capture, width, colorScheme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320", 320, "light"]]) {
  test(`O24 opens through the row menu and returns focus (${capture})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { writes, refreshes, requests } = await mount(page);
    await openDelete(page, "High CPU");
    await expect(dialog(page)).toHaveAccessibleName("Delete the High CPU policy?");
    await expect(dialog(page)).toHaveAccessibleDescription("New CPU samples will no longer open incidents under this policy.");
    await expect(button(dialog(page), "Close")).toBeVisible();
    await expect(confirm(page)).toBeEnabled();
    await expect(confirm(page)).toBeInViewport();
    await expect(dialog(page)).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const bounds = await dialog(page).boundingBox();
    expect(bounds.width).toBe(width === 320 ? 288 : 520);
    expect(bounds.x + bounds.width / 2).toBeCloseTo(width / 2);
    expect(bounds.y + bounds.height / 2).toBeCloseTo(450);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    await page.evaluate(() => globalThis.document.fonts.ready);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument");
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".delete-alert-policy-header h2" });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts).toContainEqual(expect.objectContaining({ familyName: "Inter Variable", isCustomFont: true }));
    await cdp.detach();
    await page.screenshot({ path: testInfo.outputPath(`U39-O24-${capture}.png`), animations: "disabled" });

    await page.keyboard.press("Tab");
    await expect(confirm(page)).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(cancel(page)).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(button(dialog(page), "Close")).toBeFocused();
    if (capture === "dark") await page.keyboard.press("Escape");
    else if (capture === "320") await button(dialog(page), "Close").click();
    else await cancel(page).press("Enter");
    await expect(dialog(page)).toHaveCount(0);
    await expect(trigger(page, "High CPU")).toBeFocused();

    await openDelete(page, "High CPU");
    await page.reload();
    await expect(trigger(page, "High CPU")).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    expect(writes).toEqual([]);
    expect(refreshes).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("O24 requires a fresh review after 412 before emitting another deletion", async ({ page }) => {
  const { writes, refreshes, requests } = await mount(page, "", count => count === 1 ? 412 : 204);
  await openDelete(page, "High CPU");
  await confirm(page).press("Enter");
  await expect(dialog(page).getByRole("alert")).toContainText("Request ID policy-412");
  await expect(confirm(page)).toBeDisabled();
  const refresh = button(dialog(page), "Refresh and review");
  await expect(refresh).toBeFocused();
  await confirm(page).press("Enter");
  expect(writes).toEqual([{ projectId: "project-ml", policyId: "policy-high-cpu", ifMatch: '"policy-high-cpu-1"' }]);

  await refresh.press("Enter");
  await expect(dialog(page)).toHaveAccessibleName("Delete the Training CPU policy?");
  await expect(dialog(page)).toHaveAccessibleDescription("New CPU samples from the training pool will no longer open incidents.");
  await expect(dialog(page).getByRole("status")).toContainText("Review the updated policy");
  await expect(cancel(page)).toBeFocused();
  await expect(confirm(page)).toBeEnabled();
  expect(refreshes).toEqual([{ projectId: "project-ml", policyId: "policy-high-cpu" }]);
  expect(writes).toHaveLength(1);

  await confirm(page).press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("rowheader", { name: "Training CPU" })).toHaveCount(0);
  await expect(page.getByRole("rowheader", { name: "Low disk" })).toBeVisible();
  expect(writes[1]).toEqual({ projectId: "project-ml", policyId: "policy-high-cpu", ifMatch: '"policy-high-cpu-2"' });
  expect(writes).toHaveLength(2);
  expect(requests).toEqual([]);
});

test("O24 reviews alternate inputs and blocks confirmation when permission is revoked", async ({ page }) => {
  const { writes, refreshes, requests } = await mount(page, "?alternate");
  await expect(page.getByRole("rowheader", { name: "Reboot loop" })).toBeVisible();
  await expect(trigger(page, "Reboot loop")).toHaveCount(0);
  await openDelete(page, "Disk pressure");
  await expect(dialog(page)).toHaveAccessibleName("Delete the Disk pressure policy?");
  await expect(dialog(page)).toHaveAccessibleDescription("New disk samples will no longer open incidents for build volumes.");
  await page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event("revoke-alert-policy-delete")));
  await expect(dialog(page).getByText("You need permission to delete this policy.")).toBeVisible();
  await expect(confirm(page)).toBeDisabled();
  await confirm(page).press("Enter");
  await cancel(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(trigger(page, "Disk pressure")).toHaveCount(0);
  expect(writes).toEqual([]);
  expect(refreshes).toEqual([]);
  expect(requests).toEqual([]);
});
