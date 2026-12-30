import { join } from "node:path";
import process from "node:process";
import { expect, test } from "@playwright/test";
import { catalog } from "../fixtures/enable-image.mjs";
import { openCatalog } from "../fixtures/catalog-offline.mjs";

test.use({ colorScheme: "light", reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });

async function capture(page, name) {
  const directory = process.env.A34_EVIDENCE_DIR;
  if (directory) {
    await page.evaluate(() => globalThis.document.fonts.ready);
    await page.screenshot({ path: join(directory, `U15-A34-${name}.png`) });
  }
}

test("U15-A34 retains images on refresh failure and exits on an explicit successful retry", async ({ page }) => {
  const { writes, reads, observeFailure, observeVerifiedDestination } = await openCatalog(page);
  const main = page.getByRole("main");
  const table = main.getByRole("table", { name: "Image catalog" });
  const refresh = main.getByRole("button", { name: "Refresh catalog", exact: true });
  const retry = main.getByRole("button", { name: "Retry refresh" });
  const banner = main.locator(".catalog-offline");
  const fedora = table.getByRole("row", { name: /Fedora Cloud 43/ });

  await expect(fedora).toContainText("Copying 62%");
  await expect(banner).toHaveCount(0);
  expect(writes).toEqual([]);
  await refresh.press("Enter");
  await expect(banner.getByRole("alert")).toContainText("18 Dec 2026 at 08:00 UTC");
  await expect(banner).toContainText("Installed images are still available.");
  await expect(refresh).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(retry).toBeFocused();
  for (const control of [
    main.getByRole("button", { name: "Upload image" }),
    main.getByRole("button", { name: "Import URL" }),
    main.getByRole("textbox", { name: "Filter images" }),
    main.getByRole("combobox", { name: "Filter by status" }),
  ]) await expect(control).toBeVisible();
  await expect(table.getByRole("row")).toHaveCount(8);
  const readsBeforeRetry = { ...reads };
  const bannerBox = await banner.boundingBox();
  const tableBox = await table.boundingBox();
  expect(bannerBox.y + bannerBox.height).toBeLessThan(tableBox.y);
  expect(Math.abs(bannerBox.x - tableBox.x)).toBeLessThanOrEqual(2);
  await expect(banner).toHaveCSS("background-color", "rgb(255, 246, 224)");
  await capture(page, "light-1440");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(banner).toHaveCSS("background-color", "rgb(44, 37, 22)");
  await capture(page, "dark-1440");
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(retry).toBeInViewport();
    expect(await banner.evaluate(element => element.scrollWidth <= element.clientWidth &&
      element.getBoundingClientRect().right <= globalThis.innerWidth)).toBe(true);
  }
  await capture(page, "dark-320");

  await retry.press("Enter");
  await expect(banner).toBeVisible();
  await expect(refresh).toBeFocused();
  await expect.poll(() => writes.length).toBe(2);
  await retry.press("Enter");
  await expect(banner).toHaveCount(0);
  await expect(refresh).toBeEnabled();
  await expect(refresh).toBeFocused();
  await expect(table.getByRole("row")).toHaveCount(8);
  expect(reads.catalog).toBeGreaterThan(readsBeforeRetry.catalog);
  expect(reads.images).toBeGreaterThan(readsBeforeRetry.images);
  expect(writes).toEqual(Array(3).fill({ path: `${catalog}/refresh`, key: writes[0].key }));
  expect(writes[0].key).toMatch(/^[a-f0-9-]{36}$/i);

  // The fixture supplies fresh owner observations after reload.
  observeFailure();
  await page.reload();
  const failed = table.getByRole("row", { name: /AlmaLinux 9/ });
  await expect(failed).toContainText("Failed");
  await expect(failed.getByRole("checkbox")).not.toBeChecked();
  await expect(fedora).toContainText("Copying 62%");
  observeVerifiedDestination();
  await page.reload();
  await expect(fedora).toHaveCount(1);
  await expect(fedora).toContainText("Ready");
  await expect(fedora).toContainText("cedar");
  await expect(fedora.getByRole("checkbox")).toBeChecked();
  await expect(banner).toHaveCount(0);
  expect(writes).toHaveLength(3);
});

test("U15-A34 follows changed release values and a denied refresh", async ({ page }) => {
  const { writes } = await openCatalog(page, { alternate: true });
  const refresh = page.getByRole("button", { name: "Refresh catalog", exact: true });
  await refresh.press("Enter");
  const banner = page.getByRole("alert").filter({ hasText: "Catalog refresh failed" });
  await expect(banner).toContainText("3 Jan 2027 at 17:42 UTC");
  await expect(banner).toContainText("permission to refresh the catalog");
  await expect(banner).not.toContainText("Installed images");
  await expect(page.getByRole("button", { name: "Retry refresh" })).toHaveCount(0);
  await expect(refresh).toBeDisabled();
  await expect(refresh).toBeFocused();
  await refresh.press("Enter");
  const row = page.getByRole("row", { name: /Alpine Linux 3\.25/ });
  await expect(row).toContainText("71 MiB");
  await expect(page.getByRole("row", { name: /Fedora/ })).toHaveCount(0);
  await page.reload();
  await expect(row).toContainText("71 MiB");
  await expect(banner).toHaveCount(0);
  expect(writes).toHaveLength(1);
});
