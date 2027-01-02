// Checks the C9 refusal screen: the alert, mapped violations, first-invalid focus, summary
// overflow and the render-only createOrb intents in both themes and at 320px.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { expect, test } from "@playwright/test";
import { chooseOption } from "../choose-option.mjs";

import { buildErrorsFixture, mountErrors as mount, ref, reference } from "./create-orb-errors-fixture.mjs";

test.beforeAll(buildErrorsFixture);

const main = page => page.locator("main.create-orb");
const actions = page => page.evaluate(() => globalThis.c9Actions);
const createButton = page => page.getByRole("button", { name: "Create Orb", exact: true });
const cancelButton = page => page.getByRole("button", { name: "Cancel", exact: true });
const placementRadio = (page, name) => page.getByRole("radio", { name, exact: true });
const sizeRadio = (page, name) => page.getByRole("radio", { name: new RegExp(`^${name},`) });
const vcpuInput = page => page.getByLabel("vCPU · whole numbers", { exact: true });
const ramInput = page => page.getByLabel("RAM", { exact: true });
const nodeSelect = page => page.getByRole("combobox", { name: "Node", exact: true });
const summaryValue = (page, term) => page.locator(".create-orb-summary-lines > div")
  .filter({ has: page.locator("dt").filter({ hasText: new RegExp(`^${term}$`) }) }).locator("dd");
const barValue = (page, label) => page.locator(".create-orb-bar")
  .filter({ has: page.locator(".create-orb-bar-label").filter({ hasText: new RegExp(`^${label}$`) }) })
  .locator(".create-orb-bar-value");

for (const [capture, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`C9 renders the refusal state in the ${capture} layout`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);

    await expect(main(page).getByRole("heading", { name: "Create Orb", level: 1 })).toBeVisible();
    const steps = main(page).getByRole("list", { name: "Create Orb steps" }).getByRole("listitem");
    await expect(steps).toHaveCount(4);
    await expect(main(page).locator('[aria-current="step"]')).toHaveText("2Size");

    const refusal = main(page).getByRole("alert");
    await expect(refusal).toContainText("Nephos can't create this Orb yet.");
    await expect(refusal).toContainText("Fix the 2 problems below.");

    const panel = main(page).getByRole("region", { name: "Size" });
    await expect(panel).toBeVisible();
    await expect(sizeRadio(page, "n1.small")).not.toBeChecked();
    await expect(sizeRadio(page, "Custom")).toBeChecked();
    await expect(vcpuInput(page)).toHaveValue("8");
    await expect(ramInput(page)).toHaveValue("48");
    await expect(ramInput(page)).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("ml would use 70 of its 64 GiB.")).toBeVisible();
    await expect(ramInput(page)).toBeFocused();

    await expect(placementRadio(page, "Automatic")).not.toBeChecked();
    await expect(placementRadio(page, "Pick a node")).toBeChecked();
    await expect(page.getByText("Nephos picks the node with the most free RAM.")).toHaveCount(0);
    await expect(nodeSelect(page)).toHaveText("forge-2");
    await expect(nodeSelect(page)).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("forge-2 is down, so nothing can start there. atlas has room for 48 GiB.")).toBeVisible();

    await expect(summaryValue(page, "Size")).toHaveText("Custom · 8 vCPU · 48 GiB");
    await expect(summaryValue(page, "Node")).toHaveText("forge-2");
    await expect(summaryValue(page, "SSH keys")).toHaveText("laptop, desktop");
    await expect(summaryValue(page, "SSH password")).toHaveText("Not set");
    await expect(barValue(page, "vCPU")).toHaveText("20 of 32");
    await expect(barValue(page, "RAM")).toHaveText("70 of 64 GiB");
    await expect(barValue(page, "Pseudo public IPs")).toHaveText("4 of 5");
    await expect(page.locator('.create-orb-meter[data-state="over"]')).toHaveCount(1);
    await expect(page.getByText("Fix 2 problems to create.")).toBeVisible();
    await expect(page.getByText("Usually ready in under a minute.")).toHaveCount(0);
    await expect(createButton(page)).toHaveAttribute("aria-disabled", "true");
    await expect(createButton(page)).toHaveAttribute("aria-description", "Fix the 2 problems below.");

    if (width === 320) {
      expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
      for (const control of [createButton(page), cancelButton(page),
        main(page).getByRole("button", { name: "Decrease vCPU" }),
        main(page).getByRole("button", { name: "Increase vCPU" }),
        main(page).getByRole("button", { name: "Decrease RAM" }),
        main(page).getByRole("button", { name: "Increase RAM" }),
        nodeSelect(page),
        main(page).getByRole("button", { name: "ml", exact: true }),
        main(page).getByRole("button", { name: "Orbs", exact: true })]) {
        const box = await control.boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      for (const row of await main(page).locator(".orb-adv-radio").all()) {
        expect((await row.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
    }

    await page.evaluate(() => globalThis.document.fonts.ready);
    if (capture === "light") {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".create-orb h1" });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(/Inter/)]));
      await cdp.detach();
    }
    const evidence = process.env.C9_EVIDENCE_DIR ?? testInfo.outputDir;
    await mkdir(evidence, { recursive: true });
    const screenshot = await page.screenshot({ path: join(evidence, `C9-${capture}.png`), fullPage: true, animations: "disabled" });
    await testInfo.attach(`C9-${capture}`, { body: screenshot, contentType: "image/png" });

    await createButton(page).press("Enter");
    expect(await actions(page)).toEqual([]);
    await cancelButton(page).click();
    await main(page).getByRole("button", { name: "Orbs", exact: true }).click();
    expect((await actions(page)).map(([action]) => action)).toEqual(["cancel", "backToOrbs"]);
    expect(requests).toEqual([]);
  });
}

test("C9 edits size and placement as intents and submits once the violations clear", async ({ page }) => {
  const requests = await mount(page, reference);

  await page.getByRole("button", { name: "Increase vCPU" }).click();
  await expect(vcpuInput(page)).toHaveValue("9");
  await page.getByRole("button", { name: "Decrease vCPU" }).click();
  await expect(vcpuInput(page)).toHaveValue("8");

  await chooseOption(nodeSelect(page), { label: "atlas" });
  await expect(nodeSelect(page)).toHaveText("atlas");
  await expect(nodeSelect(page)).toHaveAttribute("aria-invalid", "true");

  await placementRadio(page, "Automatic").click();
  await expect(nodeSelect(page)).toHaveCount(0);
  await placementRadio(page, "Pick a node").click();
  await expect(nodeSelect(page)).toHaveText("atlas");

  await sizeRadio(page, "n1.medium").click();
  await expect(vcpuInput(page)).toHaveCount(0);
  await sizeRadio(page, "Custom").click();
  await expect(vcpuInput(page)).toHaveValue("8");

  await createButton(page).press("Enter");
  expect(await actions(page)).toEqual([]);

  await page.unroute("**/*");
  const fixed = await mount(page, { ...reference, problems: [] });
  await expect(page.getByText("Fix the 2 problems below.")).toHaveCount(0);
  await expect(page.getByText("Usually ready in under a minute.")).toBeVisible();
  await expect(createButton(page)).toBeEnabled();
  await createButton(page).press("Enter");
  expect(await actions(page)).toEqual([
    ["createOrb", {
      target: { project: "project-ml" },
      body: { ...reference.baseBody, node_id: "forge-2" },
    }],
  ]);
  expect(requests).toEqual([]);
  expect(fixed).toEqual([]);
});

test("C9 follows alternate data and withholds or delays the create action", async ({ page }) => {
  const requests = await mount(page, {
    ...reference,
    project: ref("project-ops", "ops"),
    draft: { ...reference.draft, placement: "automatic", nodeId: "" },
    problems: [{ field: "/size/ram_mib", code: "QUOTA_EXCEEDED", message: "ml would use 70 of its 64 GiB." }],
    quotaAfter: [
      { resource: "millivcpu", used: 20000, cap: 32000, source: "project" },
      { resource: "ram_mib", used: 71680, cap: null, source: "project" },
      { resource: "public_ip", used: 1, cap: null, source: "project" },
    ],
    summary: { ...reference.summary, node: "Automatic" },
  });
  await expect(main(page).getByRole("alert")).toContainText("Fix the 1 problem below.");
  await expect(page.getByText("70 · no cap GiB")).toBeVisible();
  await expect(page.getByText("Fix 1 problem to create.")).toBeVisible();
  await expect(nodeSelect(page)).toHaveCount(0);
  await expect(createButton(page)).toHaveAttribute("aria-disabled", "true");
  await expect(createButton(page)).toHaveAttribute("aria-description", "Fix the 1 problem below.");
  await createButton(page).press("Enter");
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);

  await page.unroute("**/*");
  const pending = await mount(page, { ...reference, problems: [], pending: true });
  const pendingCreate = page.locator(".create-orb-create");
  await expect(pendingCreate).toHaveAttribute("aria-busy", "true");
  await expect(pendingCreate).toContainText("Creating…");
  await pendingCreate.press("Enter");
  expect(await actions(page)).toEqual([]);
  expect(pending).toEqual([]);
});
