/* global document, getComputedStyle, innerWidth */
import process from "node:process";
import { expect, test } from "@playwright/test";
import { openPage, ubuntuImage } from "../fixtures/disable-image.mjs";

const evidence = process.env.A31_EVIDENCE_DIR;
async function screenshot(page, name) {
  if (!evidence) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${evidence}/${name}.png` });
}

const entryFor = (page, title) => page.getByRole("row", { name: title }).getByRole("button", { name: /^Disable/ });
const dialogFor = page => page.getByRole("alertdialog");

test("A31 opens from its entry action with focus, both themes and a narrow layout", async ({ page }) => {
  const data = await openPage(page);
  const trigger = entryFor(page, /Ubuntu Server/);
  await trigger.press("Enter");
  const dialog = dialogFor(page);
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  const disable = dialog.getByRole("button", { name: "Disable image" });
  await expect(cancel).toBeFocused();
  await expect(dialog).toContainText("Disable Ubuntu Server 24.04 LTS?");
  await expect(dialog.getByText("This version will disappear from the image picker. The 12 Orbs using it will keep running.", { exact: true })).toBeVisible();
  await expect(dialog.getByText("The original stays on forge-1. You can enable it again without downloading another copy.", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeVisible();
  await expect(disable).toBeEnabled();
  await page.evaluate(() => document.fonts.ready);
  await screenshot(page, "A31-confirm-light-1440");

  const light = await dialog.evaluate(element => getComputedStyle(element).backgroundColor);
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  expect(await dialog.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(light);
  await screenshot(page, "A31-confirm-dark-1440");

  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth &&
      element.getBoundingClientRect().right <= innerWidth)).toBe(true);
    await expect(disable).toBeInViewport();
  }
  await screenshot(page, "A31-confirm-dark-320");

  // Escape and Cancel exit without submitting and return focus to the entry action.
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await expect(dialog).toBeVisible();
  await cancel.click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(data.writes).toEqual([]);

  // A reload must not mutate: the dialog is local state and no write was sent.
  await trigger.press("Enter");
  await expect(dialog).toBeVisible();
  await page.reload();
  await expect(page.getByRole("row", { name: /Ubuntu Server/ })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(data.writes).toEqual([]);
});

test("A31 follows changed fixture values for a second installed version", async ({ page }) => {
  await openPage(page);
  await entryFor(page, /Debian/).click();
  const dialog = dialogFor(page);
  await expect(dialog).toContainText("Disable Debian 13?");
  await expect(dialog.getByText("This version will disappear from the image picker. The 4 Orbs using it will keep running.", { exact: true })).toBeVisible();
  await expect(dialog.getByText("The original stays on Shared image library. You can enable it again without downloading another copy.", { exact: true })).toBeVisible();
  await screenshot(page, "A31-confirm-second-dataset");
});

test("A31 confirms with If-Match and reports the saved state", async ({ page }) => {
  const data = await openPage(page);
  await entryFor(page, /Ubuntu Server/).click();
  const dialog = dialogFor(page);
  await dialog.getByRole("button", { name: "Disable image" }).click();
  await expect(dialog).toHaveCount(0);
  expect(data.writes).toEqual([{ id: ubuntuImage.id, body: { enabled: false }, tag: '"v1"' }]);
  await expect(page.getByText("Disabled. Existing Orbs keep running.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Enabled Ubuntu/ })).not.toBeChecked();
  await screenshot(page, "A31-after-disable");
});

test("A31 refreshes and reviews a 412 before an explicit retry", async ({ page }) => {
  const data = await openPage(page, { conflict: true });
  await entryFor(page, /Ubuntu Server/).click();
  const dialog = dialogFor(page);
  const disable = dialog.getByRole("button", { name: "Disable image" });
  await disable.click();
  // The conflict keeps the dialog open and asks for review before retrying.
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("This image changed since you opened this dialog. Review the updated impact, then disable it again to retry.", { exact: true })).toBeVisible();
  await screenshot(page, "A31-412-review");
  await disable.click();
  await expect(dialog).toHaveCount(0);
  expect(data.writes.map(write => write.tag)).toEqual(['"v1"', '"v2"']);
  expect(data.writes.every(write => write.body.enabled === false)).toBe(true);
});

test("A31 shows a server failure without closing the dialog", async ({ page }) => {
  const data = await openPage(page, { fail: 503, failDetail: "Catalog write is unavailable." });
  await entryFor(page, /Ubuntu Server/).click();
  const dialog = dialogFor(page);
  await dialog.getByRole("button", { name: "Disable image" }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("alert")).toContainText("Could not disable image");
  await expect(dialog.getByRole("button", { name: "Disable image" })).toBeEnabled();
  await screenshot(page, "A31-failure");
  expect(data.writes).toHaveLength(1);
});

test("A31 denies the action for a non-administrator without writing", async ({ page }) => {
  const data = await openPage(page, { admin: false });
  await entryFor(page, /Ubuntu Server/).click();
  const dialog = dialogFor(page);
  await dialog.getByRole("button", { name: "Disable image" }).click();
  await expect(dialog.getByText("Only administrators can disable images.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Disable image" })).toHaveCount(0);
  await screenshot(page, "A31-permission-denied");
  expect(data.writes).toEqual([]);
});
