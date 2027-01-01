// Exercises O20 from each custom row's entry action: menu, focus return, intents and both themes.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-o20/";
const fixture = "custom-alert-actions";
const project = "project-ml";
const all = ["updateAlertPolicy", "previewAlertPolicy", "deleteAlertPolicy"];
// The policy rows from O20-custom-alert-actions.png.
const policies = [
  { id: "policy-high-cpu", name: "High CPU", enabled: true, built_in: null },
  { id: "policy-quota-cap", name: "Quota near cap", enabled: true, built_in: null },
  { id: "policy-network", name: "Network conflict", enabled: true, built_in: "range_reserved" },
  { id: "policy-node-down", name: "Node down", enabled: true, built_in: "node_down" },
  { id: "policy-backup", name: "Backup failed", enabled: true, built_in: "backup_failed" },
  { id: "policy-low-disk", name: "Low disk", enabled: false, built_in: null },
];
const reference = {
  projectId: project,
  policies,
  allowedByPolicy: {
    "policy-high-cpu": all, "policy-quota-cap": all, "policy-low-disk": all,
    // Built-ins are protected even when the owner holds write commands.
    "policy-network": all, "policy-node-down": all, "policy-backup": all,
  },
};

let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL(`../fixtures/${fixture}.tsx`, import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-o20-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname === "/api" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>O20 Custom alert actions</title>
      ${styles}<link rel="stylesheet" href="${path}${fixture}.css">
      <div id="fixture"></div>
      <script>globalThis.o20Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}${fixture}.js"></script>` });
    const asset = pathname.slice(path.length);
    if (pathname.startsWith(path) && assets[asset]) {
      return route.fulfill({ contentType: asset.endsWith(".js") ? "text/javascript" : "text/css", body: assets[asset] });
    }
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const row = (page, id) => page.locator(`[data-policy="${id}"]`);
const edit = (page, name) => page.getByRole("button", { name: `Edit ${name}`, exact: true });
const preview = (page, name) => page.getByRole("button", { name: `Preview ${name}`, exact: true });
const more = (page, name) => page.getByRole("button", { name: `More actions for ${name}`, exact: true });
const deleteItem = page => page.getByRole("menuitem", { name: "Delete policy", exact: true });
const menu = page => page.locator('[data-slot="dropdown-menu-content"]');
const intents = page => page.evaluate(() => globalThis.o20Intents);

for (const [name, width, colorScheme] of [["light", 1444, "light"], ["dark", 1444, "dark"], ["320", 320, "light"]]) {
  test(`O20 displays and hands off the custom row actions (${name})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    const quota = row(page, "policy-quota-cap");
    await expect(quota.getByText("Quota near cap", { exact: true })).toBeVisible();
    await expect(edit(page, "Quota near cap")).toBeVisible();
    await expect(preview(page, "Quota near cap")).toBeVisible();
    await expect(more(page, "Quota near cap")).toBeVisible();
    // Built-in rows keep only O21's commands, which this component never renders.
    for (const id of ["policy-network", "policy-node-down", "policy-backup"]) {
      await expect(row(page, id).locator("button")).toHaveCount(0);
    }
    await expect(page.getByRole("listitem")).toHaveCount(policies.length);

    const trigger = more(page, "Quota near cap");
    await trigger.focus();
    await expect(trigger).toBeFocused();
    await trigger.press("Enter");
    const item = deleteItem(page);
    await expect(item).toBeFocused();
    await expect(item).toBeVisible();
    await expect(item).toHaveCSS("color", colorScheme === "dark" ? "rgb(242, 139, 130)" : "rgb(201, 48, 44)");
    await expect(menu(page)).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const box = await item.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    if (name === "320") expect(box.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    expect(await intents(page)).toEqual([]);

    // Dismissal returns focus to the entry action without emitting anything.
    await page.keyboard.press("Escape");
    await expect(item).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await trigger.press("Enter");
    await expect(item).toBeFocused();
    await item.press("Enter");
    await expect(item).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(await intents(page)).toEqual([
      { command: "deleteAlertPolicy", projectId: project, policyId: "policy-quota-cap" },
    ]);

    await edit(page, "Quota near cap").press("Enter");
    await preview(page, "Quota near cap").press("Enter");
    expect(await intents(page)).toEqual([
      { command: "deleteAlertPolicy", projectId: project, policyId: "policy-quota-cap" },
      { command: "updateAlertPolicy", projectId: project, policyId: "policy-quota-cap" },
      { command: "previewAlertPolicy", projectId: project, policyId: "policy-quota-cap" },
    ]);

    await page.evaluate(() => globalThis.document.fonts.ready);
    await page.screenshot({ fullPage: true, path: testInfo.outputPath(`O20-${name}.png`) });

    // Reload keeps the read-only render: no mutation, no requests, menu closed.
    await page.reload();
    await expect(edit(page, "Quota near cap")).toBeVisible();
    await expect(item).toHaveCount(0);
    expect(await intents(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("O20 follows the owner's permissions and never offers commands on built-ins", async ({ page }) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const requests = await mount(page, {
    projectId: "project-art",
    policies: [
      { id: "policy-disk-pressure", name: "Disk pressure", enabled: false, built_in: null },
      { id: "policy-cold-storage", name: "Cold storage", enabled: true, built_in: null },
      { id: "policy-reboot-loop", name: "Reboot loop", enabled: true, built_in: "workload_crashed" },
    ],
    allowedByPolicy: {
      // A viewer may preview but not edit or delete; a denied row offers nothing.
      "policy-disk-pressure": ["previewAlertPolicy"],
      "policy-cold-storage": [],
      "policy-reboot-loop": all,
    },
  });
  await expect(preview(page, "Disk pressure")).toBeVisible();
  await expect(edit(page, "Disk pressure")).toHaveCount(0);
  await expect(more(page, "Disk pressure")).toHaveCount(0);
  await expect(row(page, "policy-cold-storage").locator("button")).toHaveCount(0);
  await expect(row(page, "policy-reboot-loop").locator("button")).toHaveCount(0);
  expect(await intents(page)).toEqual([]);
  expect(requests).toEqual([]);
});
