// Exercises A67 in the exported A19 route with owner-provided data and permissions.
import { expect, test } from "@playwright/test";
import { alternatePool, labPool, mockIpPoolActions } from "../fixtures/ip-pool-actions.mjs";

const poolRow = (page, name) => page.getByRole("row").filter({ has: page.getByRole("cell", { name, exact: true }) });
const command = (page, name) => page.getByRole("button", { name, exact: true });
const edit = page => command(page, `Edit pool ${labPool.name}`);

test("U18-A67 renders focused row controls in both themes and at narrow widths", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const state = await mockIpPoolActions(page);
  const row = poolRow(page, labPool.name);
  const commands = row.getByRole("button");
  await expect(row).toContainText(labPool.subnet_cidr);
  await expect(row).toContainText("0 of 50");
  await expect(commands).toHaveCount(3);
  await expect(command(page, "Make home-lan the default pool")).toHaveCount(0);

  await command(page, "Delete pool home-lan").focus();
  await page.keyboard.press("Tab");
  await expect(edit(page)).toBeFocused();
  const editLabel = row.getByText("Edit pool", { exact: true });
  await expect(editLabel).toBeVisible();
  await expect(edit(page)).toHaveCSS("outline-style", "solid");
  const [editBox, labelBox, defaultBox, deleteBox] = await Promise.all([
    edit(page).boundingBox(), editLabel.boundingBox(),
    command(page, `Make ${labPool.name} the default pool`).boundingBox(),
    command(page, `Delete pool ${labPool.name}`).boundingBox(),
  ]);
  expect(labelBox.x).toBeCloseTo(editBox.x);
  expect(labelBox.y + labelBox.height).toBeLessThan(editBox.y);
  expect(editBox.x + editBox.width).toBeLessThan(defaultBox.x);
  expect(defaultBox.x + defaultBox.width).toBeLessThan(deleteBox.x);
  expect(deleteBox.y).toBe(editBox.y);

  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("DOM.enable");
  await devtools.send("CSS.enable");
  const { root } = await devtools.send("DOM.getDocument");
  for (const [selector, family] of [["#ip-pools", /^Inter(?: Variable)?$/], ["table[aria-labelledby='ip-pools'] code", /^IBM Plex Mono$/]]) {
    const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts).toEqual(expect.arrayContaining([
      expect.objectContaining({ familyName: expect.stringMatching(family), isCustomFont: true }),
    ]));
  }
  await devtools.detach();
  await page.screenshot({ path: testInfo.outputPath("A67-light.png") });
  const rowColor = () => row.evaluate(element => globalThis.getComputedStyle(element).backgroundColor);
  const light = await rowColor();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(rowColor).not.toBe(light);
  await page.screenshot({ path: testInfo.outputPath("A67-dark.png") });
  await page.keyboard.press("Escape");
  await expect(editLabel).toBeHidden();
  await expect(edit(page)).toBeFocused();

  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 904 });
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    for (const button of await commands.all()) {
      const box = await button.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      if (width <= 768) expect(box.height).toBeGreaterThanOrEqual(44);
    }
  }
  await edit(page).scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("A67-narrow-dark.png") });
  expect(state.detailReads).toEqual([]);
  expect(state.writes).toEqual([]);
});

test("U18-A67 opens the selected pool, returns focus on exit and handles owner failure and permission changes", async ({ page }) => {
  const state = await mockIpPoolActions(page);
  await edit(page).focus();
  await page.keyboard.press("Enter");
  const editor = page.getByRole("dialog", { name: "Edit IP pool" });
  await expect(editor.getByRole("textbox", { name: "Name", exact: true })).toBeFocused();
  await expect(editor.getByRole("textbox", { name: "Name", exact: true })).toHaveValue(labPool.name);
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  await expect(edit(page)).toBeFocused();

  const makeDefault = command(page, `Make ${labPool.name} the default pool`);
  await page.keyboard.press("Tab");
  await expect(makeDefault).toBeFocused();
  await page.keyboard.press("Enter");
  const confirmDefault = page.getByRole("dialog", { name: "Make default" });
  await expect(confirmDefault).toContainText(labPool.name);
  await confirmDefault.getByRole("button", { name: "Cancel" }).click();
  await expect(makeDefault).toBeFocused();

  state.detailFailure = true;
  const remove = command(page, `Delete pool ${labPool.name}`);
  await page.keyboard.press("Tab");
  await expect(remove).toBeFocused();
  await page.keyboard.press("Enter");
  const confirmDelete = page.getByRole("dialog", { name: "Delete IP pool" });
  await expect(confirmDelete.getByRole("alert")).toContainText("The IP pool could not be loaded.");
  await expect(confirmDelete.getByRole("button", { name: "Delete pool" })).toHaveCount(0);
  await expect(confirmDelete.getByRole("button", { name: "Refresh resource" })).toBeVisible();
  await confirmDelete.getByRole("button", { name: "Cancel" }).click();
  await expect(remove).toBeFocused();
  expect(state.detailReads).toEqual([labPool.id, labPool.id, labPool.id]);

  await edit(page).click();
  await expect(editor.getByRole("alert")).toBeVisible();
  state.pools = [alternatePool];
  await page.reload();
  await expect(editor).toHaveCount(0);
  await expect(edit(page)).toHaveCount(0);
  const replacement = poolRow(page, alternatePool.name);
  await expect(replacement).toContainText(alternatePool.range_end);
  await expect(replacement).toContainText("8 of 256");
  await expect(replacement).toContainText("atlas");
  await expect(replacement.getByRole("button")).toHaveCount(2);
  await expect(command(page, `Make ${alternatePool.name} the default pool`)).toHaveCount(0);
  expect(state.detailReads).toHaveLength(4);

  state.admin = false;
  await command(page, `Edit pool ${alternatePool.name}`).click();
  await expect(page.getByRole("alert").filter({ hasText: "Only administrators can manage network settings." })).toBeVisible();
  await expect(replacement).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Network settings", exact: true })).toBeFocused();
  expect(state.detailReads).toHaveLength(4);
  expect(state.writes).toEqual([]);
});
