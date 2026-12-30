// Exercises T2 through the shared rail with fixture data and the exported dashboard styles.
import { join } from "node:path";
import process from "node:process";
import { expect } from "@playwright/test";
import { expectRenderedFonts, eventsOf, owner, test, viewer } from "../fixtures/side-menu.mjs";

async function capture(page, filename) {
  if (process.env.T2_SCREENSHOTS) {
    await page.screenshot({ path: join(process.env.T2_SCREENSHOTS, filename), animations: "disabled" });
  }
}

async function expectNoOverflow(page, width) {
  expect(await page.locator("html").evaluate(root => root.scrollWidth)).toBe(width);
}

test.use({ reducedMotion: "reduce" });

for (const [theme, width, surface] of [
  ["light", 1440, "rgb(255, 255, 255)"],
  ["dark", 1440, "rgb(28, 30, 33)"],
  ["light", 1024, "rgb(255, 255, 255)"],
  ["dark", 768, "rgb(28, 30, 33)"],
]) {
  test(`T2 opens over the page on hover at ${width}px in ${theme}`, async ({ page, mount }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const { rail, trigger, requests } = await mount(owner);
    const images = rail.getByRole("link", { name: "Images" });
    const search = page.getByRole("textbox", { name: "Search resources, services and docs" });
    const main = page.getByRole("main");
    const original = await main.boundingBox();

    await expect(rail).toHaveCSS("width", "56px");
    await search.focus();
    await trigger.hover();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await images.hover();
    await expect(search).toBeFocused();
    await expect(rail).toHaveCSS("width", "248px");
    await expect(rail).toHaveCSS("background-color", surface);
    expect(await main.boundingBox()).toEqual(original);
    expect(await rail.boundingBox()).toEqual({ x: 0, y: 48, width: 248, height: 852 });
    await expect(rail.getByRole("link", { name: "Orbs" })).toHaveAttribute("aria-current", "page");
    await expect(images.getByText("Images", { exact: true })).toBeVisible();
    await expect(rail.getByRole("link", { name: "Devices" })).toBeVisible();
    const admin = await rail.getByRole("link", { name: "Administration" }).boundingBox();
    expect(admin.y + admin.height).toBe(892);
    const pin = rail.getByRole("button", { name: "Keep menu open" });
    await expect(pin).toBeEnabled();
    await expectNoOverflow(page, width);

    if (width === 1440) {
      await expectRenderedFonts(page, [
        [".nav-rail-control .nav-rail-text", "Inter Variable"],
        [".t2-fixture code", "IBM Plex Mono"],
      ]);
      await search.blur();
      await capture(page, `T2-${theme}-1440.png`);
      await search.focus();
    }

    await page.mouse.move(width - 20, 130);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(search).toBeFocused();
    await expect(pin).toHaveCount(0);
    expect(await eventsOf(page)).toEqual(["open", "close"]);

    await trigger.hover();
    await page.keyboard.press("Escape");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(search).toBeFocused();
    await page.mouse.move(width - 20, 130);

    await trigger.hover();
    await pin.click();
    expect(await eventsOf(page)).toEqual(["open", "close", "open", "close", "open", "pin"]);
    await page.reload();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(rail).toHaveCSS("width", "56px");
    expect(await eventsOf(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("keyboard opens the same controls, exits the rail in tab order and restores focus on Escape", async ({ page, mount }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const { rail, trigger, requests } = await mount(viewer);
  const pin = rail.getByRole("button", { name: "Keep menu open" });
  const snapshots = rail.getByRole("link", { name: "Snapshots" });
  const admin = rail.getByRole("button", { name: "Administration" });
  await page.getByRole("textbox", { name: "Search resources, services and docs" }).focus();
  await page.keyboard.press("Tab");
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(trigger).toBeFocused();
  await expect(pin).toBeDisabled();
  await expect(rail.getByRole("link", { name: "Volumes" })).toHaveAttribute("aria-current", "page");
  await expect(rail.getByRole("link", { name: "Orbs" })).toHaveCount(0);

  await page.keyboard.press("Tab");
  await expect(pin).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await eventsOf(page)).toEqual(["open"]);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Space");
  for (const control of [pin, rail.getByRole("link", { name: "Volumes" }), snapshots, admin]) {
    await page.keyboard.press("Tab");
    await expect(control).toBeFocused();
  }
  await expect(admin).toHaveAccessibleDescription("Unavailable");
  await expect(admin.getByText("Unavailable")).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  expect(await eventsOf(page)).toEqual(["open", "close", "open"]);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Refresh" })).toBeFocused();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");

  await trigger.press("Enter");
  await snapshots.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(await eventsOf(page)).toEqual(["open", "close", "open", "close", "open",
    { id: "snapshots", href: "#snapshots" }, "close"]);
  expect(requests).toEqual([]);
});

test.describe("phone navigation", () => {
  test.use({ hasTouch: true });
  for (const [theme, width] of [["light", 390], ["dark", 320]]) {
    test(`opens on demand at ${width}px in ${theme}`, async ({ page, mount }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme: theme });
      const { rail, trigger, requests } = await mount(owner);
      const images = rail.getByRole("link", { name: "Images" });
      await trigger.hover();
      await expect(trigger).toHaveAttribute("aria-expanded", "false");
      await expect(images).toHaveCount(0);

      await trigger.tap();
      await expect(trigger).toHaveAttribute("aria-expanded", "true");
      await expect(images).toBeVisible();
      expect((await images.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await expectNoOverflow(page, width);
      if (width === 320) await capture(page, "T2-dark-320.png");

      await images.focus();
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
      await expect(trigger).toHaveAttribute("aria-expanded", "false");
      await expect(images).toHaveCount(0);
      expect(await eventsOf(page)).toEqual(["open", "close"]);
      expect(requests).toEqual([]);
    });
  }
});
