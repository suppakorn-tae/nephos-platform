import { join } from "node:path";
import { env } from "node:process";
import { expect, test } from "@playwright/test";
import { mockRemoval, originalCidr, revisedCidr } from "../fixtures/remove-reservation.mjs";

const entry = page => page.getByRole("button", { name: `Remove reservation ${originalCidr}`, exact: true });
const dialog = page => page.getByRole("dialog", { name: /Remove .*reservation/ });
const field = page => dialog(page).getByRole("textbox", { name: /Type .* to confirm/ });
const remove = page => dialog(page).getByRole("button", { name: "Remove", exact: true });

async function open(page) {
  await expect(entry(page)).toBeEnabled();
  await entry(page).focus();
  await page.keyboard.press("Enter");
  await expect(dialog(page).getByRole("heading")).toBeFocused();
  await expect(field(page)).toBeVisible();
}

async function screenshot(page, name) {
  if (!env.A66_SCREENSHOTS) return;
  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  await page.screenshot({ path: join(env.A66_SCREENSHOTS, name + ".png"), animations: "disabled" });
}

async function verifyFonts(page) {
  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("DOM.enable");
  await devtools.send("CSS.enable");
  const { root } = await devtools.send("DOM.getDocument");
  for (const [selector, family] of [
    [".remove-reservation-header h2", "Inter Variable"],
    [".remove-reservation-field label code", "IBM Plex Mono"],
  ]) {
    const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts.map(font => font.familyName)).toContain(family);
  }
  await devtools.detach();
}

test("U18-A66 displays impact in both themes and returns focus on exit", async ({ page }) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const state = await mockRemoval(page);
  await open(page);
  await expect(dialog(page)).toHaveAccessibleDescription(/new VPCs.*lab-legacy/);
  await page.keyboard.press("Tab");
  await expect(dialog(page).getByRole("button", { name: "Close", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(field(page)).toBeFocused();
  await field(page).fill("192.168.50.0/25");
  await expect(remove(page)).toBeDisabled();
  await page.keyboard.press("Enter");
  expect(state.deletes).toEqual([]);
  await field(page).fill(originalCidr);
  await expect(remove(page)).toBeEnabled();
  await verifyFonts(page);
  await screenshot(page, "light");

  const background = () => dialog(page).evaluate(element => globalThis.getComputedStyle(element).backgroundColor);
  const light = await background();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(background).not.toBe(light);
  await screenshot(page, "dark");
  await page.setViewportSize({ width: 320, height: 680 });
  await expect(remove(page)).toBeInViewport();
  await expect(field(page)).toBeInViewport();
  await expect.poll(() => dialog(page).evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
  await screenshot(page, "dark-320");
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(background).toBe(light);
  await expect(remove(page)).toBeInViewport();
  await screenshot(page, "light-320");

  await page.keyboard.press("Escape");
  await expect(entry(page)).toBeFocused();
  for (const name of ["Cancel", "Close"]) {
    await open(page);
    await expect(field(page)).toHaveValue("");
    await dialog(page).getByRole("button", { name, exact: true }).click();
    await expect(entry(page)).toBeFocused();
  }
  await open(page);
  await field(page).fill(originalCidr);
  await page.reload();
  await expect(entry(page)).toBeEnabled();
  await expect(dialog(page)).toHaveCount(0);
  expect(state.deletes).toEqual([]);
});

test("U18-A66 keeps a failed removal open and requires fresh confirmation after 412", async ({ page }) => {
  const state = await mockRemoval(page);
  state.failure = 409;
  await open(page);
  await field(page).fill(originalCidr);
  await remove(page).click();
  await expect(dialog(page).getByRole("alert")).toContainText("Request ID a66-request");
  await expect(dialog(page).locator("[tabindex='-1']").filter({ has: page.getByRole("alert") })).toBeFocused();
  await expect(field(page)).toHaveValue(originalCidr);
  await expect(remove(page)).toBeEnabled();

  state.failure = 412;
  await remove(page).click();
  await expect(dialog(page).getByRole("heading", { name: "Remove the Training LAN reservation?" })).toBeVisible();
  await expect(dialog(page).getByRole("status")).toContainText("Review the current values");
  await expect(dialog(page)).toHaveAccessibleDescription(/172\.22\.31\.128\/25.*training-vpc/);
  await expect(field(page)).toHaveValue("");
  await expect(remove(page)).toBeDisabled();
  expect(state.deletes).toEqual([{ etag: '"range-1"', body: null }, { etag: '"range-1"', body: null }]);

  await field(page).fill(revisedCidr);
  await remove(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Remove reservation 172.22.31.128/25" })).toBeVisible();
  await expect(page.getByRole("button", { name: `Remove reservation ${revisedCidr}`, exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Review .*training-vpc/ })).toHaveCount(0);
  expect(state.deletes.at(-1)).toEqual({ etag: '"range-2"', body: null });
});

test("U18-A66 owner rechecks admin permission before deleting", async ({ page }) => {
  const state = await mockRemoval(page);
  await open(page);
  await field(page).fill(originalCidr);
  state.admin = false;
  await remove(page).click();
  const denial = page.getByRole("alert").filter({ hasText: "Only administrators can manage network settings." });
  await expect(denial).toContainText("Only administrators can manage network settings.");
  await expect(dialog(page)).toHaveCount(0);
  await expect(entry(page)).toHaveCount(0);
  expect(state.deletes).toEqual([]);
});
