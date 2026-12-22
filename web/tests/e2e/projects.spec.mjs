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

const account = { id: "00000000-0000-4000-8000-000000000002", kind: "local", username: "bob", display_name: "Bob" };
test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: {
    account, is_admin: false, auth: "session", expires_at: "2030-01-01T00:00:00Z",
  } }));
});

test("same-name projects stay distinct even for a co-owner", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const own = { ...item, name: "scratch", description: null, created_by: { id: account.id, name: "Bob" } };
  const shared = { ...own, id: "00000000-0000-4000-8000-000000000003",
    created_by: { id: "00000000-0000-4000-8000-000000000004", name: "Alice" } };
  const orphan = { ...own, id: "00000000-0000-4000-8000-000000000005", created_by: null };
  await page.route(endpoint, route => route.fulfill({ json: { items: [own, shared, orphan], total_size: 3 } }));
  await page.goto("/projects/");
  const rows = page.getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("You");
  await expect(rows.nth(1)).toContainText("Shared");
  await expect(rows.nth(1)).toContainText("Alice");
  await expect(rows.nth(2)).toContainText("Creator unavailable");
  await expect(rows.getByText("Shared", { exact: true })).toHaveCount(1);
  const toggle = page.getByRole("button", { name: /^Switch project/ });
  await toggle.click();
  await expect(page.getByRole("group", { name: "Your projects" })).toContainText("scratch");
  await page.getByRole("group", { name: "Shared with you" }).getByRole("button", { name: /Alice/ }).click();
  await expect(toggle).toContainText("Shared");
  await expect(toggle).toContainText("Alice");
  await expect(rows.nth(1)).toHaveAttribute("aria-current", "true");
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
  await toggle.click();
  await page.getByRole("group", { name: "Your projects" }).getByRole("button").click();
  await expect(toggle).not.toContainText("Shared");
  await expect(rows.nth(0)).toHaveAttribute("aria-current", "true");
  await page.getByRole("searchbox").fill("alice");
  await expect(rows).toHaveCount(1);
});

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
    await expect(page.getByRole("listitem").getByText("lab", { exact: true })).toBeVisible();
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
  await expect(page.getByRole("listitem").getByText("lab", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByRole("region", { name: "Your projects" }).getByRole("alert")).toContainText("Sign in again");
  await expect(page.getByText("lab", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("No projects yet.")).toBeVisible();
});
