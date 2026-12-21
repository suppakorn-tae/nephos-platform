// Verifies that Chromium can load the exported dashboard over HTTP.

import { expect, test } from "@playwright/test";

test("the static export serves the dashboard", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Nephos" })).toBeVisible();
});
