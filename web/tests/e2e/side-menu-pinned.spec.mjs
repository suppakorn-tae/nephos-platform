// Exercises the controlled T4 state in the existing service navigation fixture.
import { join } from "node:path";
import process from "node:process";
import { expect } from "@playwright/test";
import { eventsOf, expectRenderedFonts, owner, test, viewer } from "../fixtures/side-menu.mjs";

async function capture(page, filename) {
  if (process.env.T4_SCREENSHOTS) {
    await page.locator("html").evaluate(root => root.ownerDocument.fonts.ready);
    await page.screenshot({ path: join(process.env.T4_SCREENSHOTS, filename), animations: "disabled" });
  }
}

test.use({ reducedMotion: "reduce" });

for (const [theme, surface] of [["light", "rgb(255, 255, 255)"], ["dark", "rgb(28, 30, 33)"]]) {
  test(`T4 pins the service navigation beside the page in ${theme}`, async ({ page, mount }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    const { rail, trigger, requests } = await mount(owner, { pinHint: true, initialPinned: false });
    const pin = rail.getByRole("button", { name: "Keep menu open" });
    const main = page.getByRole("main");
    const search = page.getByRole("textbox", { name: "Search resources, services and docs" });

    await trigger.hover();
    await expect(pin).toHaveAttribute("aria-pressed", "false");
    expect((await main.boundingBox()).x).toBe(56);
    await pin.click();
    await page.mouse.move(1400, 600);
    await search.focus();
    await expect(rail).toHaveAttribute("data-pinned", "true");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(pin).toHaveAttribute("aria-pressed", "true");
    await expect(rail).toHaveCSS("background-color", surface);
    expect(await rail.boundingBox()).toEqual({ x: 0, y: 48, width: 248, height: 852 });
    expect((await main.boundingBox()).x).toBe(248);
    expect((await main.getByRole("heading").boundingBox()).x).toBe(272);
    await expect(rail.getByRole("link", { name: "Orbs" })).toHaveAttribute("aria-current", "page");
    for (const name of ["Orbs", "Images", "Devices", "Administration"]) {
      await expect(rail.getByRole("link", { name }).getByText(name, { exact: true })).toBeVisible();
    }
    const footer = await rail.getByRole("link", { name: "Administration" }).boundingBox();
    expect(footer.y + footer.height).toBe(892);
    await expectRenderedFonts(page, [
      [".nav-rail-control .nav-rail-text", "Inter Variable"],
      [".t2-fixture code", "IBM Plex Mono"],
    ]);
    await search.blur();
    await capture(page, `T4-${theme}-1440.png`);

    await pin.focus();
    await page.keyboard.press("Tab");
    await expect(rail.getByRole("link", { name: "Orbs" })).toBeFocused();
    await page.keyboard.press("Tab");
    const images = rail.getByRole("link", { name: "Images" });
    await expect(images).toBeFocused();
    await expect(images).toHaveCSS("outline-style", "solid");
    await page.keyboard.press("Enter");
    await expect(images).toHaveAttribute("aria-current", "page");
    await expect(rail.getByRole("link", { name: "Orbs" })).not.toHaveAttribute("aria-current");
    await expect(rail).toHaveAttribute("data-pinned", "true");
    await pin.focus();
    await page.keyboard.press("Space");
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect((await main.boundingBox()).x).toBe(56);
    expect(await eventsOf(page)).toEqual(["open", { pinned: true }, { id: "images", href: "#images" }, { pinned: false }]);

    await page.reload();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(await eventsOf(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("T4 restores supplied pin state and keeps unavailable routes inert", async ({ page, mount }) => {
  const data = { ...viewer, items: [
    ...viewer.items,
    { id: "sparks", label: "Sparks", icon: "resources", group: "Deferred", href: null },
    { id: "tokens", label: "API tokens", icon: "admin", group: "Deferred", href: null },
  ] };
  const { rail, trigger, requests } = await mount(data, { pinHint: true, initialPinned: true });
  await page.reload();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(rail.getByRole("link", { name: "Volumes" })).toHaveAttribute("aria-current", "page");
  await expect(rail.getByRole("link", { name: "Snapshots" })).toBeVisible();
  await expect(rail.getByRole("link", { name: "Orbs" })).toHaveCount(0);
  for (const name of ["Administration", "Sparks", "API tokens"]) {
    const unavailable = rail.getByRole("button", { name });
    await expect(unavailable).toBeDisabled();
    await expect(unavailable).toHaveAccessibleDescription("Unavailable");
    await expect(unavailable.getByText("Unavailable")).toBeVisible();
    await unavailable.press("Enter");
  }
  expect(await eventsOf(page)).toEqual([]);
  const pin = rail.getByRole("button", { name: "Keep menu open" });
  await expect(pin).toBeEnabled();
  await pin.press("Enter");
  await trigger.press("Enter");
  await expect(pin).toBeDisabled();
  await pin.press("Enter");
  await expect(rail).not.toHaveAttribute("data-pinned");
  expect(await eventsOf(page)).toEqual([{ pinned: false }, "open"]);
  expect(requests).toEqual([]);
});

test.describe("T4 on a narrow touch viewport", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 800 }, colorScheme: "dark" });

  test("opens over the page, fits the viewport and returns focus on Escape", async ({ page, mount }) => {
    const { rail, trigger, requests } = await mount(owner, { pinHint: true, initialPinned: false });
    const main = page.getByRole("main");
    const original = await main.boundingBox();
    const pin = rail.getByRole("button", { name: "Keep menu open" });
    await trigger.tap();
    await page.keyboard.press("Tab");
    await expect(pin).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(pin).toBeFocused();
    await expect(pin).toHaveAttribute("aria-pressed", "true");
    await expect(pin).toHaveCSS("outline-style", "solid");
    expect((await pin.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await main.boundingBox()).toEqual(original);
    expect(await page.locator("html").evaluate(root => root.scrollWidth)).toBe(320);
    await capture(page, "T4-dark-320.png");

    for (const [width, pageLeft] of [[390, 56], [768, 56], [1024, 248]]) {
      await page.setViewportSize({ width, height: 800 });
      expect((await main.boundingBox()).x).toBe(pageLeft);
      expect(await page.locator("html").evaluate(root => root.scrollWidth)).toBe(width);
    }
    await page.setViewportSize({ width: 320, height: 800 });
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(pin).toHaveCount(0);
    expect(await eventsOf(page)).toEqual(["open", { pinned: true }, { pinned: false }]);
    expect(requests).toEqual([]);
  });
});
