// Exercise G3 layout, motion preferences and recovery on the exported dashboard.
import { expect, test } from "@playwright/test";

const endpoint = /\/api\/v1\/projects\?.*/;
const item = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "lab",
  my_role: "owner",
  description: "x".repeat(180),
  created_at: "2026-10-01T00:00:00Z",
};

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`projects fit at ${width}px and honor reduced motion`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.route(endpoint, route => route.fulfill({ json: { items: [item], total_size: 1 } }));
    await page.goto("/projects/");
    const list = page.getByRole("list");
    await expect(list).toHaveCSS("animation-name", "reveal");
    await expect(page.locator(".columns")).toHaveCSS("display", width < 768 ? "none" : "grid");
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(width);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(list).toHaveCSS("animation-name", "none");
    await expect(page.getByRole("button", { name: "Refresh" })).toHaveCSS("transition-duration", "0s");
    await page.getByRole("searchbox").fill("viewer");
    await expect(page.getByText("No matches on this page.")).toBeVisible();
    await page.getByRole("searchbox").fill("owner");
    await expect(page.getByText("lab")).toBeVisible();
  });
}

test("a failed refresh clears private rows and retry handles an empty page", async ({ page }) => {
  const responses = [
    { json: { items: [item], total_size: 1 } },
    { status: 401 },
    { json: { items: [], total_size: 0 } },
  ];
  await page.route(endpoint, route => route.fulfill(responses.shift()));
  await page.goto("/projects/");
  await expect(page.getByText("lab")).toBeVisible();
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByRole("region", { name: "Your projects" }).getByRole("alert")).toContainText("Sign in again");
  await expect(page.getByText("lab")).toHaveCount(0);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("No projects yet.")).toBeVisible();
});
