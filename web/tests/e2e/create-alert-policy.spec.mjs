// Exercises the O7 drawer through its Alerts toolbar entry.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-o7/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/create-alert-policy.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-o7",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = { styles, ...Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text])) };
});

async function mount(page, search = "") {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push(request.url());
      return route.abort();
    }
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>U39-O7</title>
      ${assets.styles}<link rel="stylesheet" href="${path}create-alert-policy.css">
      <script defer src="${path}create-alert-policy.js"></script></head><body><div id="fixture"></div></body></html>` });
    const asset = pathname.slice(path.length);
    if (pathname.startsWith(path) && assets[asset]) return route.fulfill({
      contentType: asset.endsWith(".js") ? "text/javascript" : "text/css", body: assets[asset],
    });
    return route.continue();
  });
  await page.goto(path + search);
  return requests;
}

const drawer = page => page.getByRole("dialog", { name: "Create alert policy" });
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const nameField = page => drawer(page).getByRole("textbox", { name: "Name" });
const threshold = page => drawer(page).getByRole("spinbutton", { name: "Threshold" });
const select = (page, name) => drawer(page).getByRole("combobox", { name, exact: true });

for (const [capture, width] of [["light", 1440], ["dark", 1440], ["320", 320], ["390", 390], ["768", 768], ["1024", 1024]]) {
  test(`U39-O7 opens from Create policy and returns focus on exit (${capture})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: capture === "dark" ? "dark" : "light", reducedMotion: "reduce" });
    const requests = await mount(page);
    const entry = button(page, "Create policy");
    const filter = page.getByRole("searchbox", { name: "Filter policies" });
    await entry.press("Enter");
    const dialog = drawer(page);
    await expect(nameField(page)).toBeFocused();
    await expect(nameField(page)).toHaveValue("Memory pressure");
    for (const [label, value] of [
      ["Metric", "Orb · Memory used"], ["Applies to", "All Orbs in ml"], ["Aggregation", "Mean per Orb"],
      ["Comparison", "Above"], ["Duration", "10 minutes"],
    ]) await expect(select(page, label)).toHaveText(value);
    await expect(threshold(page)).toHaveValue("90");
    await expect(dialog.getByRole("region", { name: "Preview · last 1 day" })).toContainText("Would have tripped 2 times");
    await expect(dialog.getByRole("list", { name: "Metric series" })).toContainText("train-3");
    await expect(dialog.getByRole("checkbox", { name: /Bell, for every member of ml/ })).toBeChecked();
    await expect(dialog.getByRole("checkbox", { name: /Email, Discord, webhook/ })).toBeDisabled();
    await expect(button(dialog, "Create policy")).toBeInViewport();
    await expect(dialog).toHaveCSS("background-color", capture === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await dialog.boundingBox()).toEqual(width < 768
      ? { x: 0, y: 0, width, height: 900 }
      : { x: width - 600, y: 48, width: 600, height: 852 });
    expect(await dialog.evaluate(element => element.scrollWidth)).toBe(Math.min(width, 600) - 1);
    expect(await dialog.locator(".o7-body").evaluate(element => element.scrollWidth)).toBe(
      await dialog.locator(".o7-body").evaluate(element => element.clientWidth),
    );

    if (width === 1440 || width === 320) {
      await page.evaluate(() => globalThis.document.fonts.ready);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".o7-drawer .form-field-label" });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts).toContainEqual(expect.objectContaining({ familyName: "Inter Variable", isCustomFont: true }));
      await cdp.detach();
      await page.screenshot({ path: testInfo.outputPath(`U39-O7-${capture}.png`) });
    }

    await page.keyboard.press("Tab");
    await expect(select(page, "Metric")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("option", { name: "Orb · Memory used" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(select(page, "Metric")).toBeFocused();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(entry).toBeFocused();
    await filter.fill("High");
    await entry.press("Enter");
    await button(dialog, "Cancel").click();
    await expect(filter).toHaveValue("High");
    await expect(entry).toBeFocused();
    await entry.press("Enter");
    await nameField(page).fill("Unsaved alert");
    expect(await page.evaluate(() => globalThis.o7Creates)).toEqual([]);
    await page.reload();
    await expect(entry).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => globalThis.o7Creates)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("U39-O7 preserves a rejected draft and follows changing per-action permissions", async ({ page }) => {
  const requests = await mount(page, "?alternate");
  await button(page, "Create policy").press("Enter");
  const dialog = drawer(page);
  await expect(nameField(page)).toHaveValue("Disk reserve");
  await expect(select(page, "Metric")).toHaveText("Disk · Free space");
  await expect(select(page, "Applies to")).toHaveText("Build cache");
  await expect(select(page, "Aggregation")).toHaveText("Minimum");
  await expect(select(page, "Comparison")).toHaveText("Below");
  await expect(select(page, "Duration")).toHaveText("30 minutes");
  await expect(threshold(page)).toHaveAccessibleDescription("GiB");
  await expect(threshold(page)).toHaveValue("12.5");
  await nameField(page).fill("Cache floor");
  await button(dialog, "Increase threshold").click();
  await expect(threshold(page)).toHaveValue("13.5");
  await button(dialog, "Create policy").click();
  const rejection = dialog.getByRole("alert").filter({ hasText: "policy-422" });
  await expect(rejection).toBeVisible();
  await expect(rejection.locator("../..")).toBeFocused();
  await expect(nameField(page)).toHaveValue("Cache floor");
  await expect(threshold(page)).toHaveValue("13.5");
  await expect(button(dialog, "Create policy")).toBeDisabled();
  await button(dialog, "Create policy").press("Enter");

  await button(dialog, "Preview condition").click();
  await expect(dialog.getByRole("alert").filter({ hasText: "Policy preview failed" })).toBeVisible();
  await button(dialog, "Retry preview").click();
  await expect(dialog.getByText("Preview is unavailable for your current access.")).toBeVisible();
  await expect(threshold(page)).toHaveJSProperty("readOnly", true);
  const condition = { metric: "disk.free", scope: "build-cache", aggregation: "min",
    comparison: "below", threshold: "13.5", duration: "1800" };
  expect(await page.evaluate(() => globalThis.o7Creates)).toEqual([
    { projectId: "build", draft: { name: "Cache floor", condition } },
  ]);
  expect(await page.evaluate(() => globalThis.o7Previews)).toEqual(Array(2).fill({ projectId: "build", condition }));
  await button(dialog, "Close create alert policy").click();
  await expect(dialog).toHaveCount(0);
  await expect(button(page, "Create policy")).toBeDisabled();
  expect(requests).toEqual([]);
});
