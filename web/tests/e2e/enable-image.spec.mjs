/* global document, getComputedStyle, innerWidth */
import process from "node:process";
import { expect, test } from "@playwright/test";
import { catalog, changedRelease, debian, openPage, operationId } from "../fixtures/enable-image.mjs";

const evidence = process.env.A25_EVIDENCE_DIR;
async function screenshot(page, name) {
  if (!evidence) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${evidence}/${name}.png` });
}

const triggerFor = (page, title) => page.getByRole("row", { name: title }).getByRole("button", { name: "Enable", exact: true });
const storageFor = drawer => drawer.getByRole("button", { name: /^Store the original on:/ });
const defaultUserFor = drawer => drawer.locator("dt:text-is('Default user') + dd");

test("A25 opens from the catalog with keyboard focus, both themes and a narrow layout", async ({ page }) => {
  const data = await openPage(page);
  const trigger = triggerFor(page, /Debian 13/);
  await trigger.press("Enter");
  const drawer = page.getByRole("alertdialog", { name: "Enable Debian 13" });
  const storage = storageFor(drawer);
  const cancel = drawer.getByRole("button", { name: "Cancel" });
  const enable = drawer.getByRole("button", { name: "Enable" });
  await expect(cancel).toBeFocused();
  await expect(storage).toHaveText("Automatic");
  await expect(defaultUserFor(drawer)).toHaveText("debian");
  expect(data.destinationPages).toEqual([null, "more"]);
  for (const text of ["cloud.debian.example", "x86-64", "402 MiB", "Supported", "318 GiB",
    "Before the image becomes available"]) {
    await expect(drawer.getByText(text, { exact: true })).toBeVisible();
  }
  await expect(enable).toBeEnabled();
  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".enable-image dt" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBe(true);
  await screenshot(page, "A25-light-1440");

  const light = await drawer.evaluate(element => getComputedStyle(element).backgroundColor);
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  expect(await drawer.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(light);
  await screenshot(page, "A25-dark-1440");

  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await drawer.evaluate(element => element.scrollWidth <= element.clientWidth &&
      element.getBoundingClientRect().right <= innerWidth)).toBe(true);
    await expect(enable).toBeInViewport();
  }
  await screenshot(page, "A25-dark-320");
  await page.setViewportSize({ width: 320, height: 568 });
  await page.keyboard.press("Shift+Tab");
  await expect(storage).toBeFocused();
  await expect(storage).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.press("Enter");
  await expect(drawer).toBeVisible();
  await drawer.getByRole("button", { name: "Close", exact: true }).click();
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await expect(drawer).toBeVisible();
  await page.reload();
  await expect(trigger).toBeVisible();
  await expect(drawer).toHaveCount(0);
  await triggerFor(page, /Ubuntu Server 24\.04 LTS/).click();
  await expect(defaultUserFor(page.getByRole("alertdialog"))).toHaveText("Unavailable");
  expect(data.writes).toEqual([]);
});

test("offline catalog retains the verified release list", async ({ page }) => {
  const data = await openPage(page);
  await page.getByRole("button", { name: "Refresh catalog" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Showing the last verified list");
  await expect(triggerFor(page, /Debian 13/)).toBeVisible();
  expect(data.writes.map(write => write.path)).toEqual([`${catalog}/refresh`]);
  await screenshot(page, "A34-offline-catalog");
});

for (const [name, failure] of [
  ["failed-download", "The publisher stopped responding during the download."],
  ["bad-digest", "SHA-256 checksum did not match. The staged image was discarded."],
]) {
  test(`A25 follows the accepted operation to ${name}`, async ({ page }) => {
    const data = await openPage(page, { failure });
    const row = page.getByRole("row", { name: /Debian 13/ });
    await triggerFor(page, /Debian 13/).click();
    const drawer = page.getByRole("alertdialog", { name: "Enable Debian 13" });
    await drawer.getByRole("button", { name: "Enable" }).click();
    await expect(drawer).toHaveCount(0);
    await expect(row).toContainText("Downloading 62%");
    await expect(row).toContainText("Download failed");
    await expect(row).toContainText(failure);
    await expect(row.getByRole("button", { name: "Retry enable" })).toBeEnabled();
    expect(data.writes).toEqual([{ path: `${catalog}/${debian.id}/enable`, body: {}, key: expect.any(String) }]);
    expect(data.polls).toEqual(Array(2).fill(`/api/v1/operations/${operationId}`));
    await screenshot(page, `A28-${name}`);
    await page.reload();
    await expect(triggerFor(page, /Debian 13/)).toBeVisible();
    expect(data.writes).toHaveLength(1);
  });
}

test("A25 keeps tracking the accepted operation after a transient read failure", async ({ page }) => {
  const running = Promise.withResolvers();
  const terminal = Promise.withResolvers();
  const data = await openPage(page, {
    failure: "The publisher stopped responding during the download.",
    poll: attempt => attempt === 1 ? "unavailable" : attempt === 2 ? running.promise : terminal.promise,
  });
  const row = page.getByRole("row", { name: /Debian 13/ });
  const trigger = row.getByRole("button", { name: /enable/i });
  await trigger.click();
  const drawer = page.getByRole("alertdialog", { name: "Enable Debian 13" });
  await drawer.getByRole("button", { name: "Enable" }).click();
  await expect(drawer).toHaveCount(0);
  await expect(row).toContainText("Could not follow operation");
  await expect(row).toContainText("Queued");
  await expect(trigger).toBeDisabled({ timeout: 1500 });
  await trigger.click({ force: true });
  await expect(drawer).toHaveCount(0);
  expect(data.writes).toHaveLength(1);

  await row.getByRole("button", { name: "Debian 13" }).click();
  const details = page.getByRole("dialog", { name: "Debian 13" });
  await expect(details.getByText("Queued", { exact: true })).toBeVisible();
  await screenshot(page, "A25-tracking-queued");
  running.resolve("running");
  await expect(details.getByText("Downloading 62%", { exact: true })).toBeVisible();
  await screenshot(page, "A25-tracking-downloading");
  await details.getByRole("button", { name: "Done" }).click();
  await expect(trigger).toBeDisabled();
  await expect(row).not.toContainText("Could not follow operation");

  terminal.resolve("failed");
  await expect(row).toContainText("Download failed");
  await expect(trigger).toBeEnabled();
  expect(data.polls).toEqual(Array(3).fill(`/api/v1/operations/${operationId}`));
  expect(data.writes).toEqual([{ path: `${catalog}/${debian.id}/enable`, body: {}, key: expect.any(String) }]);
});

test("A25 preserves changed input when the owner's permission recheck denies the action", async ({ page }) => {
  const data = await openPage(page, { releases: [changedRelease] });
  await triggerFor(page, /Alpine Linux 3\.25/).click();
  const drawer = page.getByRole("alertdialog", { name: "Enable Alpine Linux 3.25" });
  const storage = storageFor(drawer);
  await expect(defaultUserFor(drawer)).toHaveText("alpine-ci");
  await expect(drawer.getByText("arm64", { exact: true })).toBeVisible();
  await expect(drawer.getByText("Not supported", { exact: true })).toBeVisible();
  await expect(drawer.getByText("71 MiB", { exact: true })).toBeVisible();
  await storage.click();
  await drawer.getByText("cedar", { exact: true }).last().click();
  await expect(drawer.getByRole("radio", { name: "cedar 122 GiB free" })).toBeChecked();
  data.revoke();
  await drawer.getByRole("button", { name: "Enable" }).click();
  await expect(drawer.getByRole("alert")).toHaveText("Only administrators can enable images.");
  await expect(storage).toHaveText("cedar");
  await expect(storage).toBeDisabled();
  await expect(drawer.getByRole("button", { name: "Enable" })).toHaveCount(0);
  expect(data.writes).toEqual([]);
  await screenshot(page, "A25-permission-denied");
  await drawer.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Refresh catalog" })).toBeFocused();
  await expect(triggerFor(page, /Alpine Linux 3\.25/)).toHaveCount(0);
});
