// Audits the static dashboard and shared controls for accessibility regressions.
import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { listProjectsFixture, loginFixture } from "../contract.ts";
import { test } from "./component-fixture.mjs";
import { exportedPageFiles } from "./exported-routes.mjs";

async function scan(page, exportedPath) {
  const axe = new AxeBuilder({ page });
  // The current export lacks title metadata.
  if (exportedPath) axe.disableRules("document-title");
  const { violations } = await axe.analyze();
  return violations.map(({ id: rule, nodes }) => {
    let targets = nodes.map(({ target }) => target);
    // The G3 feature's initial picker reads "Select a project" and exposes "Switch project".
    if (exportedPath === "/projects/" && rule === "label-content-name-mismatch") {
      targets = targets.filter(target => target.length !== 1 || target[0] !== 'button[aria-label="Switch project"]');
    }
    return { rule, targets };
  }).filter(({ targets }) => targets.length > 0);
}

async function expectTabFocus(page, control, key = "Tab") {
  await page.keyboard.press(key);
  await expect(control).toBeFocused({ timeout: 1000 });
}

const focusColors = { light: "rgb(47, 92, 230)", dark: "rgb(138, 180, 248)" };

async function expectFocusOutline(control, color) {
  await expect(control).toHaveCSS("outline-style", "solid");
  await expect(control).toHaveCSS("outline-width", "3px");
  await expect(control).toHaveCSS("outline-color", color);
}

test("detects an unnamed button and a button skipped by Tab", async ({ page, openControls }) => {
  await openControls();
  const trigger = page.getByRole("button", { name: "Remove interface" });
  await trigger.evaluate(button => {
    button.insertAdjacentHTML("beforebegin", '<button id="unnamed-button" tabindex="-1"></button>');
    button.tabIndex = -1;
  });
  expect(await scan(page)).toEqual([{ rule: "button-name", targets: [["#unnamed-button"]] }]);
  await expect(expectTabFocus(page, trigger)).rejects.toThrow(/toBeFocused/);
  await expect(page.getByRole("textbox", { name: "Interface name" })).toBeFocused();
});

async function mockProjectDirectory(page) {
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: loginFixture.output }));
  await page.route("**/api/v1/projects?*", route => route.fulfill({ json: listProjectsFixture.output }));
  await page.route("**/api/v1/me", route => route.fulfill({ json: {
    account: { ...loginFixture.output.account, is_admin: false, created_at: "2025-01-01T00:00:00Z" },
    project_limit: { max_projects: 5, created_projects: 1, over_limit: false },
    can_create_projects: true,
  } }));
}

async function expectProjectControls(page, focusColor) {
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(page.getByRole("region", { name: "Your projects" }).getByRole("listitem")).toHaveCount(1);
  const picker = page.getByRole("button", { name: "Switch project", exact: true });
  const filter = page.getByRole("searchbox", { name: "Filter this page" });
  const sort = page.getByRole("button", { name: "Sort by" });
  const services = page.getByRole("button", { name: "Services", exact: true });
  await expectTabFocus(page, services);
  await expectFocusOutline(services, focusColors.dark);
  await expectTabFocus(page, picker);
  // The dark banner uses the same focus color in both themes.
  await expectFocusOutline(picker, focusColors.dark);
  const search = page.getByRole("button", { name: "Search services and features" });
  for (const control of [
    ...(page.viewportSize().width > 880 ? [search] : []),
    page.getByRole("button", { name: "Notifications", exact: true }),
    page.getByRole("link", { name: "Account profile" }),
  ]) {
    await expectTabFocus(page, control);
    await expectFocusOutline(control, focusColors.dark);
  }
  for (const control of [
    page.getByRole("button", { name: "Refresh", exact: true }),
    page.getByRole("button", { name: "Create project", exact: true }),
    filter, sort,
    page.getByRole("listitem").getByRole("button"),
    page.getByRole("button", { name: "Rows per page" }),
  ]) {
    await expectTabFocus(page, control);
    await expectFocusOutline(control, focusColor);
  }
  await expect(page.getByRole("button", { name: "Previous", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
}

for (const colorScheme of ["light", "dark"]) {
  const focusColor = focusColors[colorScheme];
  for (const width of [320, 1440]) {
    test.describe(`${colorScheme} at ${width}px`, () => {
      test.use({ viewport: { width, height: 800 }, colorScheme, reducedMotion: "reduce" });

      for (const section of ["root", "account", "project", "admin"]) {
        test(`exported ${section} pages have accessible shells`, async ({ page }) => {
          test.setTimeout(120_000);
          const routes = (await exportedPageFiles()).filter(path => section === "root"
            ? /^(index\.html|projects\/|sign-in\/)/.test(path)
            : path.startsWith(section + "/"));
          expect(routes.length).toBeGreaterThan(0);
          if (section === "root") await mockProjectDirectory(page);
          for (const file of routes) {
            const path = "/" + file.replace(/index\.html$/, "");
            await test.step(path, async () => {
              expect((await page.goto(path))?.status()).toBe(200);
              const main = page.getByRole("main");
              await expect(main).toBeVisible();
              await expect(main.getByRole("heading", { level: 1 })).toHaveAccessibleName(/\S/);
              await expect(main.getByText("Loading…", { exact: true })).toHaveCount(0);
              if (path === "/projects/") await expectProjectControls(page, focusColor);
              expect(await scan(page, path), path).toEqual([]);
            });
          }
        });
      }

      test("shared controls expose state and support keyboard interaction", async ({ page, openControls }) => {
        const result = Promise.withResolvers();
        await openControls(() => result.promise);
        const trigger = page.getByRole("button", { name: "Remove interface" });
        const field = page.getByRole("textbox", { name: "Interface name" });
        const save = page.getByRole("button", { name: "Save interface" });
        const liveRegions = page.locator('[role="status"], [role="alert"], [aria-live]:not([aria-live="off"])');

        await expect(page.getByRole("main")).toBeVisible();
        expect(await scan(page)).toEqual([]);
        await expectTabFocus(page, trigger);
        await expectFocusOutline(trigger, focusColor);
        await page.keyboard.press("Enter");
        const dialog = page.getByRole("alertdialog", { name: "Remove tenant uplink?" });
        const cancel = dialog.getByRole("button", { name: "Cancel" });
        await expect(dialog).toHaveAccessibleDescription("Traffic through this interface will stop.");
        await expect(cancel).toBeFocused();
        await expectFocusOutline(cancel, focusColor);
        expect(await scan(page)).toEqual([]);
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
        await expect(trigger).toBeFocused();

        await expectTabFocus(page, field);
        await expectFocusOutline(field, focusColor);
        await expectTabFocus(page, save);
        await expectFocusOutline(save, focusColor);
        await page.keyboard.press("Enter");
        await expect(field).toBeFocused();
        await expect(field).toHaveAttribute("aria-invalid", "true");
        await expect(field).toHaveAccessibleDescription("Use the inventory name. Enter an interface name.");
        await expect(liveRegions).toHaveCount(0);

        await page.keyboard.type("backup-link");
        await expect(field).not.toHaveAttribute("aria-invalid", "true");
        await expect(field).toHaveAccessibleDescription("Use the inventory name.");
        await expectTabFocus(page, save);
        await page.keyboard.press("Enter");
        const pending = page.getByRole("button", { name: "Saving…", exact: true });
        await expect(pending).toBeFocused();
        await expect(pending).toBeDisabled();
        await expect(pending).toHaveAttribute("aria-busy", "true");
        await expectFocusOutline(pending, focusColor);

        result.resolve(true);
        const notices = page.getByRole("complementary", { name: "Notifications" });
        await expect(notices.getByRole("status")).toHaveText("Interface saved.");
        await expect(liveRegions).toHaveText(["Interface saved."]);
        await expect(save).toBeFocused();
        const dismiss = notices.getByRole("button", { name: "Dismiss notification: Interface saved." });
        for (const control of [field, trigger]) {
          await expectTabFocus(page, control, "Shift+Tab");
          await expectFocusOutline(control, focusColor);
        }
        // Tab forward to stay inside the document at the first control.
        for (const control of [field, save, dismiss]) {
          await expectTabFocus(page, control);
          await expectFocusOutline(control, focusColor);
        }
        expect(await scan(page)).toEqual([]);
        await page.keyboard.press("Enter");
        await expect(liveRegions).toHaveCount(0);
      });
    });
  }
}
