// Verifies U41-O9 and U41-O26 from the project activity entry using compiled dashboard styles.
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";

// Freeze the browser clock so the entry's relative "Today/Yesterday" labels do not depend
// on when CI runs, matching the audit-log family spec.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-26T12:00:00Z") });
});

const audit = "/ml/audit/";
const history = "/ml/event-history/";
let fixture;

test.beforeAll(async () => {
  const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/audit-event-details.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/o26",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  fixture = { styles: styles.join(""), js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text };
});

async function mount(page) {
  const intents = [];
  const requests = [];
  await page.exposeFunction("observeAuditIntent", intent => { intents.push(intent); });
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push(request.url());
    }
  });
  await page.route("**/api/**", route => route.abort());
  for (const [extension, contentType] of [["js", "text/javascript"], ["css", "text/css"]]) {
    await page.route(`**/o26-fixture.${extension}`, route => route.fulfill({ contentType, body: fixture[extension] }));
  }
  await page.route(url => url.pathname === history || url.pathname === audit, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Event history</title>${fixture.styles}
      <link rel="stylesheet" href="/o26-fixture.css"><script defer src="/o26-fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>`,
  }));
  return { intents, requests };
}

const control = (page, name) => page.getByRole("button", { name, exact: true });
const drawer = page => page.getByRole("dialog", { name: "Audit event details" });

for (const [label, theme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["narrow", "light", 320]]) {
  test(`O26 opens the selected audit event from Event history in ${label}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { intents, requests } = await mount(page);
    await page.goto(history);
    const entry = control(page, "Snapshot before-upgrade");
    await expect(page.getByRole("heading", { name: "Event history" })).toBeVisible();
    await expect(page.getByText("Today, 09:02")).toBeVisible();
    await entry.press("Enter");

    const dialog = drawer(page);
    await expect(dialog.getByRole("heading", { name: "Audit event details" })).toBeFocused();
    await expect(dialog.getByText("Project ml")).toBeVisible();
    await expect(dialog.getByRole("definition")).toHaveText([
      "Snapshot created", "Tae", "dev-1", "before-upgrade", "Succeeded",
    ]);
    await expect(dialog.getByRole("heading", { name: "Next step" })).toBeVisible();
    await expect(dialog.getByText("Use the resource name and event time to find related activity on the Orb.")).toBeVisible();
    await expect(control(page, "Close audit event details")).toBeVisible();
    await expect(control(page, "Close")).toBeVisible();
    await expect(dialog).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await dialog.boundingBox()).toEqual(width === 320
      ? { x: 0, y: 0, width: 320, height: 900 }
      : { x: 920, y: 48, width: 520, height: 852 });
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    expect(await page.evaluate(async () => {
      await globalThis.document.fonts.ready;
      return [...globalThis.document.fonts].some(font => font.family.startsWith("Inter") && font.status === "loaded");
    })).toBe(true);
    await dialog.getByRole("heading", { name: "Audit event details" }).blur();
    await page.screenshot({ path: info.outputPath(`U41-O26-${label}.png`) });

    // The heading, the close icon, the scrollable body and the footer Close form the order.
    await dialog.getByRole("heading", { name: "Audit event details" }).focus();
    await page.keyboard.press("Tab");
    await expect(control(page, "Close audit event details")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("region", { name: "Audit event details" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(control(page, "Close")).toBeFocused();
    await page.keyboard.press(label === "dark" ? "Escape" : "Enter");
    await expect(dialog).toHaveCount(0);
    await expect(entry).toBeFocused();
    await expect.poll(() => intents).toEqual([{ type: "select", value: 6 }, { type: "close", value: 6 }]);

    await entry.press("Enter");
    await expect(dialog).toBeVisible();
    await expect.poll(() => intents.at(-1)).toEqual({ type: "select", value: 6 });
    await page.reload();
    await expect(page.getByRole("heading", { name: "Event history" })).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect(intents).toHaveLength(3);
    expect(requests).toEqual([]);
  });
}

test("O26 renders changed project values and follows permission changes and read failures", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const { requests } = await mount(page);
  const dialog = drawer(page);

  await page.goto(history + "?alternate");
  const entry = control(page, "Orb web-0");
  await entry.press("Enter");
  await expect(dialog.getByText("Project Research")).toBeVisible();
  await expect(dialog.getByRole("definition")).toHaveText(["Root disk deleted with it", "Casey", "web-0"]);
  await expect(dialog.getByRole("heading", { name: "Next step" })).toHaveCount(0);
  await control(page, "Close audit event details").press("Enter");
  await expect(entry).toBeFocused();

  // Revoked access after selection: the drawer keeps the exit and hides every detail.
  await page.goto(history + "?alternate&revoked");
  await control(page, "Orb web-0").press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("You don’t have permission to view audit events in this project.");
  await expect(dialog.getByRole("alert")).toContainText("audit-event-details-fixture");
  await expect(dialog.getByRole("definition")).toHaveCount(0);
  await expect(dialog.getByText("Casey", { exact: true })).toHaveCount(0);
  await control(page, "Close").press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Event history" })).toBeFocused();

  await page.goto(history + "?error");
  await control(page, "Orb train-3").press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("audit-event-details-fixture");
  await control(page, "Close audit event details").press("Enter");
  await expect(dialog).toHaveCount(0);
  expect(requests).toEqual([]);
});

const timeMenu = page => page.getByRole("menu", { name: "Time range" });
const timeTrigger = page => page.getByRole("button", { name: /^Time range(?:: .+)?$/ });

for (const [label, theme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["narrow", "light", 320]]) {
  test(`U41-O9 opens the time filter from Event history in ${label}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { intents, requests } = await mount(page);
    await page.goto(audit);
    await page.getByRole("link", { name: "Event history", exact: true }).press("Enter");
    await expect(page).toHaveURL(new RegExp(`${history}$`));

    await expect(page.getByRole("heading", { name: "Event history" })).toBeFocused();
    await expect(page.getByRole("heading", { name: "Activity (7)" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Filter by resource or detail" })).toBeVisible();
    for (const name of ["Who", "Action", "Rows per page"]) {
      await expect(page.getByRole("combobox", { name })).toBeVisible();
    }
    for (const name of ["Clear filters", "Choose columns", "Export audit events", "Remove time filter: Last 7 days"]) {
      await expect(control(page, name)).toBeVisible();
    }
    await expect(page.getByRole("columnheader", { name: "When (UTC+7)" })).toHaveAttribute("aria-sort", "descending");
    await expect(page.getByRole("cell", { name: "Orb web-0" })).toBeVisible();
    await expect(control(page, "Orb web-0")).toHaveCount(0);
    await expect(page.getByText("1–7 of 7")).toBeVisible();
    await expect(control(page, "Next page")).toBeDisabled();
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    const trigger = timeTrigger(page);
    await expect(trigger).toHaveAccessibleName("Time range: Last 7 days");
    const triggerBox = await trigger.boundingBox();
    await trigger.press("Enter");
    const menu = timeMenu(page);
    const firstPreset = menu.getByRole("menuitemradio", { name: "Last 1 hour" });
    const customRange = menu.getByRole("menuitem", { name: "Custom range…" });
    await expect(menu.getByRole("menuitemradio")).toHaveText([
      "Last 1 hour", "Last 1 day", "Last 7 days", "Last 30 days", "Last 1 year",
    ]);
    await expect(menu.getByRole("menuitemradio", { name: "Last 7 days" })).toBeChecked();
    await expect(customRange).toBeVisible();
    await expect(firstPreset).toBeFocused();
    await expect(menu).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const menuBox = await menu.boundingBox();
    expect(menuBox.y).toBeGreaterThanOrEqual(triggerBox.y + triggerBox.height);
    expect(menuBox.x).toBeGreaterThanOrEqual(0);
    expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(async () => {
      await globalThis.document.fonts.ready;
      return [...globalThis.document.fonts].some(font => font.family.startsWith("Inter") && font.status === "loaded");
    })).toBe(true);
    await page.screenshot({ path: info.outputPath(`U41-O9-${label}.png`) });

    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(trigger).toHaveAccessibleName("Time range: Last 7 days");
    await expect(trigger).toBeFocused();
    expect(intents).toEqual([]);

    await trigger.press("Enter");
    await expect(firstPreset).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitemradio", { name: "Last 1 day" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(trigger).toHaveAccessibleName("Time range: Last 1 day");
    await expect(trigger).toBeFocused();
    await expect(page.getByRole("heading", { name: "Activity (2)" })).toBeVisible();
    await trigger.press("Enter");
    await expect(firstPreset).toBeFocused();
    await page.keyboard.press("End");
    await expect(customRange).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(trigger).toHaveAccessibleName("Time range: Last 1 day");
    await expect(trigger).toBeFocused();
    await expect.poll(() => intents).toEqual([{ type: "preset", value: "1d" }, { type: "custom-range" }]);

    await page.reload();
    await expect(control(page, "Time range: Last 7 days")).toBeVisible();
    await expect(menu).toHaveCount(0);
    expect(intents).toHaveLength(2);
    expect(requests).toEqual([]);
  });
}

test("U41-O9 reflects a different owner page, cursor, access and read failure", async ({ page }) => {
  const { intents, requests } = await mount(page);
  await page.goto(history + "?alternate&listError");
  await expect(page.getByRole("alert")).toContainText("audit-activity-fixture");
  await expect(page.getByRole("table")).toHaveCount(0);
  await control(page, "Retry").press("Enter");
  await expect(page.getByRole("heading", { name: "Event history" })).toBeFocused();
  await expect(page.getByText(/what in Research/)).toBeVisible();
  await expect(page.getByRole("table")).toContainText("Casey");
  await expect(page.getByRole("table")).not.toContainText("train-3");
  await expect(page.getByRole("columnheader", { name: "When (UTC)" })).toHaveAttribute("aria-sort", "ascending");
  await expect(page.getByText("11–11 of 12")).toBeVisible();
  await expect(control(page, "Time range: Last 30 days")).toBeVisible();
  await control(page, "Next page").press("Enter");
  await expect.poll(() => intents).toEqual([{ type: "retry" }, { type: "page", value: "opaque-next" }]);

  await control(page, "Remove time filter: Last 30 days").press("Enter");
  const trigger = timeTrigger(page);
  await expect(trigger).toHaveAccessibleName("Time range");
  await expect(trigger).toBeFocused();
  await expect(control(page, "Clear filters")).toHaveCount(0);

  const who = page.getByRole("combobox", { name: "Who" });
  await who.press("Enter");
  await page.getByRole("option", { name: "Casey" }).click();
  const action = page.getByRole("combobox", { name: "Action" });
  await action.press("Enter");
  await page.getByRole("option", { name: "Deleted" }).click();
  const search = page.getByRole("textbox", { name: "Filter by resource or detail" });
  await search.fill("web-0");
  await expect.poll(() => intents.at(-1)).toEqual({
    type: "filters", value: { q: "web-0", actor: "account-casey", action: "delete" },
  });
  await control(page, "Clear filters").press("Enter");
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");

  await page.goto(history + "?alternate&restricted");
  await expect(page.getByRole("table")).toContainText("Casey");
  for (const name of ["Time range: Last 30 days", "Next page", "Export audit events", "Choose columns"]) {
    await expect(control(page, name)).toBeDisabled();
  }
  await expect(control(page, "Orb web-0")).toHaveCount(0);

  await page.goto(history + "?alternate&denied");
  await expect(page.getByRole("alert")).toContainText("You don’t have permission to view audit events in this project.");
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(control(page, "Time range: Last 30 days")).toHaveCount(0);
  expect(requests).toEqual([]);
});
