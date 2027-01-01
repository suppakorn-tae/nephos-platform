// Exercises the O22 drawer from the policy row, including keyboard, themes and stale-save recovery.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-o22/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/edit-alert-policy.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-o22",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = { styles, ...Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text])) };
});

async function mount(page, search = "", respond = () => 200) {
  const writes = [];
  const refreshes = [];
  const requests = [];
  await page.exposeFunction("observeAlertPolicySave", intent => {
    writes.push(intent);
    return respond(writes.length);
  });
  await page.exposeFunction("observeAlertPolicyRefresh", scope => { refreshes.push(scope); });
  await page.route("**/*", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push(request.url());
      return route.abort();
    }
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>U39-O22</title>
      ${assets.styles}<link rel="stylesheet" href="${path}edit-alert-policy.css">
      <script defer src="${path}edit-alert-policy.js"></script></head><body><div id="fixture"></div></body></html>` });
    const asset = pathname.slice(path.length);
    if (pathname.startsWith(path) && assets[asset]) return route.fulfill({
      contentType: asset.endsWith(".js") ? "text/javascript" : "text/css", body: assets[asset],
    });
    return route.continue();
  });
  await page.goto(path + search);
  return { writes, refreshes, requests };
}

const drawer = page => page.getByRole("dialog", { name: "Edit alert policy" });
const nameField = page => drawer(page).getByRole("textbox", { name: "Policy name" });
const field = (page, label) => drawer(page).getByRole("combobox", { name: label, exact: true });
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const save = page => button(drawer(page), "Save policy");

for (const [capture, width, colorScheme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320", 320, "light"]]) {
  test(`O22 opens from Edit and preserves the policy list on exit (${capture})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { writes, requests } = await mount(page);
    const entry = button(page, "Edit High CPU");
    const filter = page.getByRole("searchbox", { name: "Filter policies" });
    await entry.press("Enter");
    await expect(nameField(page)).toBeFocused();
    await expect(nameField(page)).toHaveValue("High CPU");
    for (const [label, value] of [
      ["Metric", "CPU utilization"], ["Condition", "Above 80%"],
      ["Duration", "15 minutes"], ["Applies to", "All Orbs in ml"],
    ]) await expect(field(page, label)).toHaveText(value);
    await expect(drawer(page).getByText(/A sustained breach opens an incident/)).toBeVisible();
    await expect(save(page)).toBeDisabled();
    await expect(save(page)).toBeInViewport();
    await expect(drawer(page)).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await drawer(page).boundingBox()).toEqual(width === 320
      ? { x: 0, y: 0, width: 320, height: 900 }
      : { x: 920, y: 48, width: 520, height: 852 });
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    await page.evaluate(() => globalThis.document.fonts.ready);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument");
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".edit-alert-policy-drawer label" });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts).toContainEqual(expect.objectContaining({ familyName: "Inter Variable", isCustomFont: true }));
    await cdp.detach();
    await page.screenshot({ path: testInfo.outputPath(`U39-O22-${capture}.png`) });

    await page.keyboard.press("Tab");
    await expect(field(page, "Metric")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("option", { name: "CPU utilization" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(field(page, "Metric")).toBeFocused();
    await expect(drawer(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(drawer(page)).toHaveCount(0);
    await expect(entry).toBeFocused();

    await filter.fill("High");
    await entry.press("Enter");
    await button(drawer(page), "Cancel").click();
    await expect(entry).toBeFocused();
    await expect(filter).toHaveValue("High");

    await entry.press("Enter");
    await nameField(page).fill("Unsaved alert");
    await page.reload();
    await expect(entry).toBeVisible();
    await expect(drawer(page)).toHaveCount(0);
    expect(writes).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("O22 preserves the draft on 412 and retries only after refresh and review", async ({ page }) => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const { writes, refreshes, requests } = await mount(page, "", count => count === 1 ? pending : 200);
  await button(page, "Edit High CPU").click();
  await nameField(page).fill("Training load");
  await field(page, "Condition").press("Enter");
  await page.getByRole("option", { name: "Below 35%" }).click();
  await save(page).click();
  await expect(button(drawer(page), "Saving…")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toBeVisible();
  expect(writes).toEqual([{
    projectId: "project-ml", policyId: "policy-high-cpu", ifMatch: '"cpu-1"',
    draft: { name: "Training load", condition: "below-35" },
  }]);
  finish(412);
  await expect(drawer(page).getByRole("alert")).toContainText("policy-412");
  await expect(nameField(page)).toHaveValue("Training load");
  await expect(field(page, "Condition")).toHaveText("Below 35%");
  await expect(save(page)).toBeDisabled();
  const refresh = button(drawer(page), "Refresh and review");
  await expect(refresh).toBeFocused();
  await refresh.press("Enter");
  await expect(drawer(page).getByRole("status")).toContainText("The policy was refreshed.");
  await expect(nameField(page)).toHaveValue("Training load");
  await expect(nameField(page)).toHaveAccessibleDescription("Saved value: CPU during training");
  await expect(field(page, "Condition")).toHaveAccessibleDescription("Saved value: Above 80%");
  await expect(field(page, "Duration")).toHaveText("30 minutes");
  expect(refreshes).toEqual([{ projectId: "project-ml", policyId: "policy-high-cpu" }]);
  expect(writes).toHaveLength(1);
  await save(page).press("Enter");
  await expect(button(page, "Edit Training load")).toBeFocused();
  expect(writes).toEqual([writes[0], { ...writes[0], ifMatch: '"cpu-2"' }]);
  expect(requests).toEqual([]);
});

test("O22 follows alternate inputs and blocks writes after permission changes", async ({ page }) => {
  const { writes, requests } = await mount(page, "?alternate", () => 422);
  await button(page, "Edit Memory reserve").press("Enter");
  await expect(drawer(page)).toContainText("Project Build engineering");
  await expect(nameField(page)).toHaveValue("Memory reserve");
  await expect(field(page, "Metric")).toHaveText("Memory used");
  await expect(field(page, "Condition")).toHaveText("Below 35%");
  await expect(field(page, "Duration")).toHaveText("30 minutes");
  await expect(field(page, "Applies to")).toHaveText("build-1");
  await nameField(page).fill(" ");
  await expect(nameField(page)).toHaveAccessibleDescription("Enter a policy name.");
  await expect(save(page)).toBeDisabled();
  await nameField(page).fill("Reserve for builds");
  await save(page).click();
  await expect(drawer(page).getByRole("alert")).toContainText("policy-422");
  await expect(nameField(page)).toHaveValue("Reserve for builds");
  await expect(save(page)).toBeEnabled();

  await page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event("revoke-alert-policy-edit")));
  await expect(drawer(page).getByRole("status")).toContainText("You need permission to edit this policy.");
  await expect(nameField(page)).toHaveJSProperty("readOnly", true);
  await expect(field(page, "Applies to")).toBeDisabled();
  await expect(save(page)).toBeDisabled();
  await save(page).press("Enter");
  await button(drawer(page), "Close edit alert policy").click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(button(page, "Edit Memory reserve")).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(requests).toEqual([]);
});
