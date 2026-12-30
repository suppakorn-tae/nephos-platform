// Exercises A40 from A39 on the exported route and captures its fixture states.
/* global document, getComputedStyle, innerWidth, innerHeight, localStorage */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { test, expect } from "@playwright/test";
import { session } from "../fixtures/add-node";
import { inherited, overridden, rankRejected, refreshed, settingsNodes } from "../fixtures/node-settings";

const screenshots = process.env.NODE_SETTINGS_SCREENSHOTS;

test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light", reducedMotion: "reduce" });

async function routeNodeList(page, isAdmin = () => true) {
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: session(isAdmin()) }));
  await page.route(/\/api\/v1\/admin\/nodes(?:\?.*)?$/, route => route.fulfill({ json: settingsNodes }));
}

for (const stale of [true, false]) {
  test(`A40 keeps a cleared rank after ${stale ? "a 412 refresh" : "a successful CPU save"}`, async ({ page }) => {
    await routeNodeList(page);
    let stored = inherited;
    let etag = '"first"';
    const writes = [];
    await page.route(`**/api/v1/admin/nodes/${inherited.id}`, route => {
      const request = route.request();
      if (request.method() === "GET") return route.fulfill({ json: stored, headers: { ETag: etag } });
      writes.push({ body: request.postDataJSON(), etag: request.headers()["if-match"] });
      etag = '"next"';
      if (stale) {
        stored = refreshed;
        return route.fulfill({ status: 412, json: {} });
      }
      stored = { ...stored, ...request.postDataJSON(), effective_cpu_overcommit: 2 };
      return route.fulfill({ json: stored, headers: { ETag: etag } });
    });

    await page.goto("/admin/nodes/");
    await page.getByRole("button", { name: `View and edit ${inherited.name}` }).click();
    const dialog = page.getByRole("dialog", { name: "Node settings", exact: true });
    const rank = dialog.getByLabel("Leader rank");
    const saveCPU = dialog.getByRole("button", { name: "Save CPU" });
    await expect(rank).toHaveValue("3");
    await rank.clear();
    await dialog.getByLabel("CPU overcommit (×)", { exact: true }).fill("2");
    await saveCPU.click();

    await expect(dialog.getByText(stale ? /This node changed/ : "Changes saved.")).toBeVisible();
    expect(writes).toEqual([{ body: { cpu_overcommit: 2 }, etag: '"first"' }]);
    await expect(rank).toHaveValue("");
    await expect(dialog.getByLabel("Preferred control node")).toHaveAttribute("data-value", stale ? "false" : "true");
    await expect(dialog.getByRole("button", { name: "Save preferences" })).toBeDisabled();
    if (stale) await expect(saveCPU).toBeEnabled();
    else await expect(saveCPU).toBeDisabled();
  });
}

test("A40 returns focus to the View / edit button on Escape and Close", async ({ page }) => {
  await routeNodeList(page);
  await page.route(`**/api/v1/admin/nodes/${inherited.id}`, route => route.fulfill({
    json: inherited, headers: { ETag: '"first"' },
  }));
  await page.goto("/admin/nodes/");

  const opener = page.getByRole("button", { name: `View and edit ${inherited.name}` });
  const dialog = page.getByRole("dialog", { name: "Node settings", exact: true });
  for (const dismiss of [() => page.keyboard.press("Escape"), () => dialog.getByRole("button", { name: "Close", exact: true }).click()]) {
    await opener.press("Enter");
    await expect(dialog.getByRole("heading", { name: "Node settings" })).toBeFocused();
    await dismiss();
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  }
});

test("A40 opens from node details and preserves the draft through review, rejection and denial", async ({ page }) => {
  let admin = true;
  let stored = inherited;
  let etag = '"first"';
  let response = "stale";
  const writes = [];
  await routeNodeList(page, () => admin);
  await page.route(`**/api/v1/admin/nodes/${inherited.id}`, route => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({ json: stored, headers: { ETag: etag } });
    writes.push({ body: request.postDataJSON(), etag: request.headers()["if-match"] });
    if (response === "stale") {
      stored = refreshed;
      etag = '"refreshed"';
      return route.fulfill({ status: 412, json: {} });
    }
    if (response === "rejection") return route.fulfill({ status: 422, contentType: "application/problem+json", json: rankRejected });
    stored = { ...stored, ...request.postDataJSON(), effective_cpu_overcommit: 2 };
    etag = '"saved"';
    return route.fulfill({ json: stored, headers: { ETag: etag } });
  });
  await page.route(`**/api/v1/admin/nodes/${overridden.id}`, route => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({ json: overridden, headers: { ETag: '"other"' } });
    writes.push({ body: request.postDataJSON(), etag: request.headers()["if-match"] });
    return route.fulfill({ status: 403, json: {} });
  });

  const shot = async name => {
    if (!screenshots) return;
    await mkdir(screenshots, { recursive: true });
    await page.screenshot({ path: join(screenshots, `${name}.png`) });
  };
  const dialog = page.getByRole("dialog", { name: "Node settings", exact: true });
  const setTheme = theme => page.evaluate(value => {
    document.documentElement.dataset.theme = value;
    localStorage.setItem("nephos.theme", value);
  }, theme);
  const expectNoHorizontalOverflow = async () => {
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth
      && document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  };
  const captureState = async name => {
    if (!screenshots) return;
    await shot(`${name}-light-1440`);
    await setTheme("dark");
    await shot(`${name}-dark-1440`);
    await setTheme("light");
    await page.setViewportSize({ width: 320, height: 900 });
    await expectNoHorizontalOverflow();
    await shot(`${name}-narrow-320`);
    await page.setViewportSize({ width: 1440, height: 900 });
  };
  const open = async node => {
    await page.getByRole("button", { name: node.name, exact: true }).click();
    const trigger = page.getByRole("button", { name: `Actions for ${node.name}` });
    await trigger.press("Enter");
    const entry = page.getByRole("menuitem", { name: "Node settings" });
    await expect(entry).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog.getByRole("heading", { name: "Node settings" })).toBeFocused();
    return trigger;
  };

  await page.goto("/admin/nodes/");
  const trigger = await open(inherited);
  const rank = dialog.getByLabel("Leader rank");
  const preference = dialog.getByLabel("Preferred control node");
  const cpu = dialog.getByLabel("CPU overcommit (×)", { exact: true });
  const savePreferences = dialog.getByRole("button", { name: "Save preferences" });
  const saveCPU = dialog.getByRole("button", { name: "Save CPU" });
  await expect(preference).toHaveAttribute("data-value", "true");
  await expect(rank).toHaveValue("3");
  await expect(cpu).toHaveValue("");
  await expect(dialog.getByText("Current ratio: 1.5× (inherited). Existing workloads keep running.")).toBeVisible();
  await expect(savePreferences).toBeDisabled();
  await expect(saveCPU).toBeDisabled();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Close node settings" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(preference).toBeFocused();
  await cpu.fill("2");

  await page.evaluate(() => document.fonts.ready);
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("DOM.enable");
  await devtools.send("CSS.enable");
  const { root } = await devtools.send("DOM.getDocument");
  const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#node-settings-title" });
  const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBeTruthy();
  const light = await dialog.evaluate(element => getComputedStyle(element).backgroundColor);
  await shot("light-1440");
  await setTheme("dark");
  await expect.poll(() => dialog.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(light);
  await shot("dark-1440");
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoHorizontalOverflow();
  }
  expect((await cpu.boundingBox()).height).toBeGreaterThanOrEqual(44);
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  expect(await close.evaluate(element => element.getBoundingClientRect().bottom <= innerHeight)).toBeTruthy();
  await shot("narrow-320");
  await page.setViewportSize({ width: 1440, height: 900 });
  await setTheme("light");

  await rank.fill("8");
  await savePreferences.click();
  await expect(dialog.getByText(/This node changed/)).toBeVisible();
  await expect(dialog.getByText("Saved rank")).toBeVisible();
  await expect(dialog.getByText("Current ratio: 1.75× (inherited). Existing workloads keep running.")).toBeVisible();
  await expect(preference).toHaveAttribute("data-value", "false");
  await expect(rank).toHaveValue("8");
  await expect(cpu).toHaveValue("2");
  expect(writes).toEqual([{ body: { leader_rank: 8 }, etag: '"first"' }]);
  await captureState("412-review");

  response = "rejection";
  await savePreferences.click();
  await expect(rank).toBeFocused();
  await expect(rank).toHaveAccessibleDescription(/The member is still catching up/);
  await expect(rank).toHaveValue("8");
  await expect(cpu).toHaveValue("2");
  await captureState("rejection");

  response = "saved";
  await saveCPU.click();
  await expect(dialog.getByText("Changes saved.")).toBeVisible();
  await expect(rank).toHaveValue("8");
  await expect(writes).toEqual([
    { body: { leader_rank: 8 }, etag: '"first"' },
    { body: { leader_rank: 8 }, etag: '"refreshed"' },
    { body: { cpu_overcommit: 2 }, etag: '"refreshed"' },
  ]);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await open(overridden);
  await expect(preference).toHaveAttribute("data-value", "false");
  await expect(rank).toHaveValue("0");
  await expect(cpu).toHaveValue("2.75");
  await expect(dialog.getByText("Current ratio: 2.75× (node override). Existing workloads keep running.")).toBeVisible();
  await cpu.fill("");
  await saveCPU.click();
  await expect(dialog.getByRole("alert")).toContainText("You do not have permission to edit this node.");
  await expect(cpu).toHaveValue("");
  await expect(saveCPU).toBeDisabled();
  await expect(savePreferences).toBeDisabled();
  expect(writes.at(-1)).toEqual({ body: { cpu_overcommit: null }, etag: '"other"' });
  await shot("permission");
  await close.click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByRole("button", { name: inherited.name, exact: true })).toBeVisible();
  await expect(dialog).toBeHidden();
  admin = false;
  await page.reload();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Only administrators can view nodes.");
  await expect(page.getByRole("button", { name: /Actions for/ })).toHaveCount(0);
  expect(writes).toHaveLength(4);
});
