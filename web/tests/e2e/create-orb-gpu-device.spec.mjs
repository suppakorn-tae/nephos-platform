// C8 is the device-selected state of the shared Advanced step.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { expect, test } from "@playwright/test";
import { chooseOption } from "../choose-option.mjs";
import { buildAdvancedFixture, mountAdvanced, reference } from "./create-orb-advanced-fixture.mjs";

const gpu = {
  ...reference.devices[0],
  id: "dev-a4000",
  description: "NVIDIA RTX A4000",
  state: "assigned",
};
const c8 = {
  ...reference,
  devices: [gpu, ...reference.devices],
  draft: {
    ...reference.draft,
    deviceId: gpu.id,
    recipes: reference.draft.recipes.map(pick =>
      pick.recipeId === "rec-cuda" ? { ...pick, enabled: true, autoEnabled: true } : pick),
  },
};

const device = page => page.getByRole("combobox", { name: "Device", exact: true });
const cuda = page => page.getByRole("checkbox", { name: "CUDA", exact: true });
const auto = page => page.getByText("Auto", { exact: true });
const create = page => page.getByRole("button", { name: "Create Orb", exact: true });
const actions = page => page.evaluate(() => globalThis.c7Actions);

test.beforeAll(buildAdvancedFixture);

for (const [capture, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`C8 renders the selected GPU at ${capture}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mountAdvanced(page, c8);
    await expect(page.locator('[aria-current="step"]')).toHaveText("4Advanced");
    await expect(device(page)).toHaveText("NVIDIA RTX A4000 · forge-1");
    await expect(page.getByRole("radio", { name: "Automatic" })).toBeChecked();
    await expect(page.getByText("Pinned to forge-1, where the GPU is.")).toBeVisible();
    const summary = page.getByRole("complementary", { name: "Summary" });
    await expect(summary.getByText("forge-1 · RTX A4000", { exact: true })).toBeVisible();
    await expect(summary.locator("dt").filter({ hasText: /^SSH password$/ })).toBeVisible();
    await expect(summary.locator("dd").filter({ hasText: /^Not set$/ })).toBeVisible();
    await expect(summary.locator("dd").filter({ hasText: /^laptop, desktop$/ })).toBeVisible();
    await expect(page.getByRole("row", { name: /dev-2-data/ })).toContainText("100 GiB");
    await expect(cuda(page)).toBeChecked();
    await expect(auto(page)).toBeVisible();
    await expect(page.getByRole("combobox", { name: "CUDA version" })).toHaveText("13.0");
    await expect(page.getByText("CUDA was ticked because the device is an NVIDIA GPU. You can untick it.")).toBeVisible();
    await expect(create(page)).toBeEnabled();
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width === 320) {
      for (const control of [device(page), create(page), page.getByRole("button", { name: "Cancel", exact: true })]) {
        const box = await control.boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
    }

    await page.evaluate(() => globalThis.document.fonts.ready);
    if (capture === "light") {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".orb-adv-recipe-name" });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(/Inter/)]));
      await cdp.detach();
    }
    const evidence = process.env.C8_EVIDENCE_DIR ?? testInfo.outputDir;
    await mkdir(evidence, { recursive: true });
    const screenshot = await page.screenshot({
      path: join(evidence, `C8-${capture}.png`), animations: "disabled", fullPage: true,
    });
    await testInfo.attach(`C8-${capture}`, { body: screenshot, contentType: "image/png" });
    expect(requests).toEqual([]);
  });
}

test("C8 suggests CUDA, honors opt-out, and emits a pinned create intent", async ({ page }) => {
  const requests = await mountAdvanced(page, {
    ...c8,
    draft: { ...reference.draft, placement: "node", nodeId: "node-atlas",
      recipes: reference.draft.recipes.filter(pick => pick.recipeId !== "rec-cuda") },
  });
  await chooseOption(device(page), { label: "NVIDIA RTX A4000 · forge-1" });
  await expect(page.getByRole("radio", { name: "Automatic" })).toBeChecked();
  await expect(cuda(page)).toBeChecked();
  await expect(auto(page)).toBeVisible();

  await cuda(page).press("Space");
  await expect(cuda(page)).not.toBeChecked();
  await expect(auto(page)).toHaveCount(0);
  await create(page).press("Enter");
  expect(await actions(page)).toEqual([["createOrb", {
    target: { project: "project-ml" },
    body: {
      ...reference.baseBody,
      full_clone: false,
      device_id: gpu.id,
      recipes: [{ recipe_id: "rec-docker", version: "27.3" }, { recipe_id: "rec-python", version: "3.13" }],
      data_volumes: [{ name: "dev-2-data", size_gib: 100, delete_with_workload: true }],
    },
  }]]);
  await chooseOption(device(page), { label: "NVIDIA A100 80GB · forge-1" });
  await expect(page.getByText("forge-1 · A100 80GB", { exact: true })).toBeVisible();
  await expect(cuda(page)).toBeChecked();
  await chooseOption(device(page), { label: "None" });
  await expect(cuda(page)).not.toBeChecked();
  await expect(page.getByText("Nephos picks the node with the most free RAM.")).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).press("Enter");
  expect((await actions(page)).at(-1)).toEqual(["cancel", { project: "project-ml" }]);
  expect(requests).toEqual([]);
});

test("C8 blocks an unavailable GPU and allows clearing the selection", async ({ page }) => {
  const requests = await mountAdvanced(page, { ...c8, devices: [{ ...gpu, node_up: false }] });
  await expect(device(page)).toHaveText("NVIDIA RTX A4000 · forge-1 · down");
  await expect(create(page)).toBeDisabled();
  await expect(create(page)).toHaveAttribute("aria-description", "Review the unavailable device.");
  await create(page).press("Enter");
  expect(await actions(page)).toEqual([]);
  await device(page).press("Enter");
  await expect(page.getByRole("option", { name: "NVIDIA RTX A4000 · forge-1 · down" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await chooseOption(device(page), { label: "None" });
  await expect(create(page)).toBeEnabled();
  expect(requests).toEqual([]);
});

test("C8 respects the owner's permission and renders safely after reload", async ({ page }) => {
  const requests = await mountAdvanced(page, { ...c8, canCreate: false });
  await expect(create(page)).toHaveAttribute("aria-description", "Requires a project member or owner.");
  await create(page).focus();
  await expect(create(page)).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await actions(page)).toEqual([]);
  await page.reload();
  await expect(device(page)).toHaveText("NVIDIA RTX A4000 · forge-1");
  await expect(create(page)).toBeDisabled();
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
});
