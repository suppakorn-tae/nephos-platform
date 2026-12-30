/* global document, getComputedStyle, innerWidth */
import process from "node:process";
import { expect, test } from "@playwright/test";
import {
  catalog, cedar, changedRelease, debian, destinations, hestia, openPage, operationId, storageChoices,
} from "../fixtures/enable-image.mjs";

const evidence = process.env.A26_EVIDENCE_DIR;

async function screenshot(page, name) {
  if (!evidence) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${evidence}/A26-${name}.png` });
}

const rowFor = (page, name) => page.getByRole("row", { name });
const drawerFor = page => page.getByRole("alertdialog");
const pickerFor = drawer => drawer.getByRole("button", { name: /^Store the original on:/ });
const enableFor = drawer => drawer.getByRole("button", { name: "Enable", exact: true });

test("A26 opens and edits a destination by keyboard across themes and widths without writing", async ({ page }) => {
  const data = await openPage(page, { destinations: storageChoices });
  const entry = enableFor(rowFor(page, /Debian 13/));
  await entry.press("Enter");
  const drawer = drawerFor(page);
  const picker = pickerFor(drawer);
  await expect(drawer.getByRole("button", { name: "Cancel" })).toBeFocused();
  await expect(picker).toHaveText("Automatic");
  await picker.press("Enter");
  await expect(picker).toHaveAttribute("aria-expanded", "true");
  const automatic = drawer.getByRole("radio", { name: "Automatic forge-1 · 318 GiB free" });
  await expect(automatic).toBeChecked();
  await expect(drawer.getByRole("radio", { name: "atlas Offline" })).toBeDisabled();
  await page.keyboard.press("Tab");
  await expect(automatic).toBeFocused();
  for (let index = 0; index < 3; index++) await page.keyboard.press("ArrowDown");
  const chosen = drawer.getByRole("radio", { name: "hestia 124 GiB free" });
  await expect(chosen).toBeFocused();
  await expect(chosen).toBeChecked();
  await expect(picker).toHaveText("hestia");
  await expect(enableFor(drawer)).toBeEnabled();
  expect(data.destinationPages).toEqual([null, "more"]);
  await screenshot(page, "light-1440");

  const light = await drawer.evaluate(element => getComputedStyle(element).backgroundColor);
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  expect(await drawer.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(light);
  await screenshot(page, "dark-1440");
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await drawer.evaluate(element => element.getBoundingClientRect().right <= innerWidth &&
      element.querySelector(".image-details-body").scrollWidth <= element.querySelector(".image-details-body").clientWidth)).toBe(true);
    await expect(enableFor(drawer)).toBeInViewport();
  }
  await screenshot(page, "dark-320");

  await page.setViewportSize({ width: 320, height: 568 });
  await chosen.press("Escape");
  await expect(picker).toHaveAttribute("aria-expanded", "false");
  await expect(picker).toBeFocused();
  await expect(picker).toBeInViewport();
  await expect(drawer.getByText("124 GiB", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await screenshot(page, "draft");
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(entry).toBeFocused();
  await entry.press("Enter");
  await picker.press("Enter");
  await page.reload();
  await expect(entry).toBeVisible();
  await expect(drawer).toHaveCount(0);
  expect(data.writes).toEqual([]);
});

test("A26 retains the chosen node on rejection and tracks an accepted retry to a terminal result", async ({ page }) => {
  const terminal = Promise.withResolvers();
  const data = await openPage(page, {
    destinations: storageChoices,
    rejection: "Insufficient space on the selected node",
    failure: "The staged image failed verification.",
    poll: attempt => attempt === 1 ? "unavailable" : attempt === 2 ? "running" : terminal.promise,
  });
  const row = rowFor(page, /Debian 13/);
  await enableFor(row).click();
  const drawer = drawerFor(page);
  const picker = pickerFor(drawer);
  await picker.click();
  await drawer.getByText("hestia", { exact: true }).click();
  await enableFor(drawer).click();
  const alert = drawer.getByRole("alert");
  await expect(alert).toContainText("Insufficient space on the selected node");
  await expect(drawer.locator(".enable-image-feedback")).toBeFocused();
  await expect(picker).toHaveText("hestia");
  await expect(drawer.getByRole("radio", { name: "hestia 124 GiB free" })).toBeChecked();
  const write = { path: `${catalog}/${debian.id}/enable`, body: { node_id: hestia.id }, key: expect.any(String) };
  expect(data.writes).toEqual([write]);
  await screenshot(page, "rejection");

  await enableFor(drawer).click();
  await expect(drawer).toHaveCount(0);
  const trigger = row.getByRole("button", { name: /enable/i });
  await expect(row).toContainText("Could not follow operation");
  await expect(trigger).toBeDisabled();
  await expect(row).toContainText("Downloading 62%");
  await expect(trigger).toBeDisabled();
  await screenshot(page, "tracking");
  terminal.resolve("failed");
  await expect(row).toContainText("The staged image failed verification.");
  await expect(trigger).toBeEnabled();
  expect(data.writes).toEqual([write, data.writes[0]]);
  expect(data.polls).toEqual(Array(3).fill(`/api/v1/operations/${operationId}`));
  await page.reload();
  await expect(enableFor(row)).toBeVisible();
  expect(data.writes).toHaveLength(2);
});

test("A26 reflects different inputs and keeps a safe draft if admin access is revoked", async ({ page }) => {
  const data = await openPage(page, { releases: [changedRelease], destinations });
  const row = rowFor(page, /Alpine Linux 3\.25/);
  await enableFor(row).click();
  const drawer = drawerFor(page);
  const picker = pickerFor(drawer);
  await expect(drawer.getByText("alpine-ci", { exact: true })).toBeVisible();
  await picker.click();
  await drawer.getByText("cedar", { exact: true }).click();
  const selection = drawer.getByRole("radio", { name: "cedar 122 GiB free" });
  await expect(selection).toHaveAttribute("value", cedar.id);
  await expect(selection).toBeChecked();
  data.revoke();
  await enableFor(drawer).click();
  await expect(drawer.getByRole("alert")).toHaveText("Only administrators can enable images.");
  await expect(picker).toHaveText("cedar");
  await expect(picker).toBeDisabled();
  await expect(selection).toBeChecked();
  await expect(selection).toBeDisabled();
  await expect(enableFor(drawer)).toHaveCount(0);
  await screenshot(page, "permission");
  await drawer.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Refresh catalog" })).toBeFocused();
  expect(data.writes).toEqual([]);
});
