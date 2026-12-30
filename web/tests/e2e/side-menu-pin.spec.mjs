// Exercises the T3 pin action with the shared shell and exported dashboard styles.
import { join } from "node:path";
import process from "node:process";
import { expect } from "@playwright/test";
import { expectRenderedFonts, eventsOf, owner, test, viewer } from "../fixtures/side-menu.mjs";

async function capture(page, name) {
  const directory = process.env.T3_SCREENSHOTS;
  if (directory) {
    await page.locator("html").evaluate(root => root.ownerDocument.fonts.ready);
    await page.screenshot({ path: join(directory, name), animations: "disabled" });
  }
}

test.use({ reducedMotion: "reduce" });

for (const [theme, surface] of [["light", "rgb(255, 255, 255)"], ["dark", "rgb(28, 30, 33)"]]) {
  test(`T3 shows the pin affordance over the page in ${theme}`, async ({ page, mount }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const { rail, trigger, requests } = await mount(owner, { pinHint: true });
    const main = page.getByRole("main");
    const original = await main.boundingBox();
    const pin = rail.getByRole("button", { name: "Keep menu open" });
    const hint = rail.getByText("Keep menu open", { exact: true });

    await trigger.hover();
    await expect(hint).toBeHidden();
    await pin.hover();
    await expect(pin).toBeEnabled();
    await expect(hint).toBeVisible();
    await expect(rail).toHaveCSS("background-color", surface);
    expect(await rail.boundingBox()).toEqual({ x: 0, y: 48, width: 248, height: 852 });
    expect(await main.boundingBox()).toEqual(original);
    const pinBox = await pin.boundingBox();
    const hintBox = await hint.boundingBox();
    expect(hintBox.y).toBeGreaterThanOrEqual(pinBox.y + pinBox.height);
    expect(hintBox.x + hintBox.width).toBeGreaterThan(248);
    await expect(rail.getByRole("link", { name: "Orbs" })).toHaveAttribute("aria-current", "page");
    for (const label of ["Images", "Devices", "Administration"]) {
      await expect(rail.getByText(label, { exact: true }).filter({ visible: true })).toBeVisible();
    }
    await expectRenderedFonts(page, [
      [".nav-rail-pin-hint", "Inter Variable"],
      [".t2-fixture code", "IBM Plex Mono"],
    ]);
    await capture(page, `T3-${theme}-1440.png`);

    await pin.click();
    expect(await eventsOf(page)).toEqual(["open", "pin"]);
    await page.reload();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(pin).toHaveCount(0);
    expect(await eventsOf(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("T3 uses the active service and blocks a denied keyboard action", async ({ page, mount }) => {
  const { rail, trigger, requests } = await mount(viewer, { pinHint: true });
  const pin = rail.getByRole("button", { name: "Keep menu open" });
  const snapshots = rail.getByRole("link", { name: "Snapshots" });

  await trigger.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(pin).toBeFocused();
  await expect(pin).toBeDisabled();
  await expect(rail.getByText("Keep menu open", { exact: true })).toBeVisible();
  await expect(rail.getByRole("link", { name: "Volumes" })).toHaveAttribute("aria-current", "page");
  await expect(rail.getByRole("button", { name: "Administration" })).toBeDisabled();
  await expect(rail.getByRole("link", { name: "Orbs" })).toHaveCount(0);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await pin.click({ force: true });
  expect(await eventsOf(page)).toEqual(["open"]);

  await snapshots.focus();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(await eventsOf(page)).toEqual(["open", "close"]);
  expect(requests).toEqual([]);
});

test.describe("T3 on a narrow touch viewport", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 800 }, colorScheme: "dark" });

  test("opens on demand with a reachable pin control and returns focus on Escape", async ({ page, mount }) => {
    const { rail, trigger, requests } = await mount(owner, { pinHint: true });
    const pin = rail.getByRole("button", { name: "Keep menu open" });
    const hint = rail.getByText("Keep menu open", { exact: true });
    await trigger.tap();
    await page.keyboard.press("Tab");
    await expect(pin).toBeFocused();
    await expect(pin).toHaveCSS("outline-style", "solid");
    await expect(hint).toBeVisible();
    expect((await pin.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await page.locator("html").evaluate(root => root.scrollWidth)).toBe(320);
    await capture(page, "T3-dark-320.png");

    await page.keyboard.press("Enter");
    expect(await eventsOf(page)).toEqual(["open", "pin"]);
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(pin).toHaveCount(0);
    expect(await eventsOf(page)).toEqual(["open", "pin", "close"]);
    expect(requests).toEqual([]);
  });
});
