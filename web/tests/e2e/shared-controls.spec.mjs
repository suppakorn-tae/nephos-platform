// Exercises the shared controls together in a real browser with the exported dashboard styles.
import { expect } from "@playwright/test";
import { test } from "./component-fixture.mjs";

test("confirmation traps keyboard focus and restores it on Escape", async ({ page, openControls }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  const submissions = [];
  await openControls(name => { submissions.push(name); return true; });
  const trigger = page.getByRole("button", { name: "Remove interface" });
  await page.keyboard.press("Tab");
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Enter");

  const dialog = page.getByRole("alertdialog", { name: "Remove tenant uplink?" });
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  const confirm = dialog.getByRole("button", { name: "Remove", exact: true });
  await expect(cancel).toBeFocused();
  const bounds = await dialog.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  await page.keyboard.press("Shift+Tab");
  await expect(confirm).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(submissions).toEqual([]);
});

test("a phone form keeps validation inline and announces each settled submission once", async ({ page, openControls }) => {
  const saved = Promise.withResolvers();
  const started = Promise.withResolvers();
  const submissions = [];
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await openControls(name => {
    submissions.push(name);
    started.resolve();
    return submissions.length === 1 ? saved.promise : false;
  });
  const name = page.getByRole("textbox", { name: "Interface name" });
  const save = page.getByRole("button", { name: "Save interface" });
  const notices = page.getByRole("complementary", { name: "Notifications" });

  await save.click();
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toHaveAccessibleDescription("Use the inventory name. Enter an interface name.");
  await expect(notices).toBeHidden();
  expect(submissions).toEqual([]);

  await name.fill("tenant-uplink");
  await expect(name).toHaveAccessibleDescription("Use the inventory name.");
  const { width } = await save.boundingBox();
  await save.click();
  await started.promise;
  const pending = page.getByRole("button", { name: "Saving…" });
  await expect(pending).toBeFocused();
  await expect(pending).toHaveAttribute("aria-disabled", "true");
  await expect(pending).toHaveAttribute("aria-busy", "true");
  const bounds = await pending.boundingBox();
  expect(bounds.width).toBe(width);
  expect(bounds.height).toBeGreaterThanOrEqual(44);
  expect(await pending.locator(".button-pending").evaluate(el =>
    globalThis.getComputedStyle(el, "::before").animationName)).toBe("none");
  await page.keyboard.press("Enter");
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);

  saved.resolve(true);
  await expect(notices.getByRole("status")).toHaveText(["Interface saved."]);
  expect(submissions).toEqual(["tenant-uplink"]);
  await expect(save).toBeFocused();
  await expect(name).toHaveValue("tenant-uplink");

  await page.keyboard.press("Enter");
  await expect(notices.getByRole("alert")).toHaveCount(1);
  await expect(notices.getByRole("alert")).toContainText("Couldn’t save the interface.");
  await expect(notices.getByRole("alert")).toContainText("fixture-01");
  expect(submissions).toEqual(["tenant-uplink", "tenant-uplink"]);
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
});

for (const pause of ["none", "focus", "hover"]) {
  test(`success expires after six active seconds (pause by ${pause}) and errors persist`, async ({ page, openControls }) => {
    const time = new Date("2026-01-01T00:00:00Z");
    await page.clock.install({ time });
    await page.clock.pauseAt(new Date(time.getTime() + 1000));
    let saved = true;
    await openControls(() => saved);
    const name = page.getByRole("textbox", { name: "Interface name" });
    const save = page.getByRole("button", { name: "Save interface" });
    const notices = page.getByRole("complementary", { name: "Notifications" });
    const success = notices.getByRole("status");
    const dismissSuccess = notices.getByRole("button", { name: "Dismiss notification: Interface saved." });
    await name.fill("tenant-uplink");
    await save.click();
    await expect(success).toHaveText(["Interface saved."]);
    await page.clock.runFor(2000);

    if (pause === "focus") await dismissSuccess.focus();
    if (pause === "hover") await dismissSuccess.hover();
    if (pause !== "none") {
      await page.clock.runFor(10000);
      await expect(success).toBeVisible();
      if (pause === "focus") await name.focus();
      if (pause === "hover") await name.hover();
    }

    await page.clock.runFor(3999);
    await expect(success).toBeVisible();
    await page.clock.runFor(1);
    await expect(success).toHaveCount(0);

    saved = false;
    await save.click();
    const error = notices.getByRole("alert");
    await expect(error).toHaveCount(1);
    await page.clock.runFor(60000);
    await expect(error).toBeVisible();
    const dismissError = notices.getByRole("button", { name: "Dismiss notification: Couldn’t save the interface." });
    await dismissError.focus();
    await page.keyboard.press("Enter");
    await expect(error).toHaveCount(0);
  });
}
