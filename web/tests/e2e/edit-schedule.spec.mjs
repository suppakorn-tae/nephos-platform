// Exercises the A79 drawer, its schedule states and handoffs over the shared Backups fixture.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/backups.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-a79",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const actions = page => page.evaluate(() => globalThis.a79Actions);
const policy = (cron) => ({ destination_id: "usb", revision: 2, public_recipient: "fixture-public-recipient",
  keep_last: 7, cron_expr: cron });

// Holds the fixture's "today" so UTC next-run previews stay deterministic.
function freeze(page, at) {
  return page.addInitScript(timestamp => {
    const fixed = Date.parse(timestamp);
    const native = Date;
    class FrozenDate extends native {
      constructor(...args) { super(...(args.length ? args : [fixed])); }
      static now() { return fixed; }
    }
    globalThis.Date = FrozenDate;
  }, at);
}

async function mount(page, query = "", at = "2026-12-21T14:00:00Z") {
  const requests = [];
  const errors = [];
  await freeze(page, at);
  page.on("request", request => {
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || pathname === "/api" || pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/**", route => route.abort());
  await page.route("**/a79-fixture/backups.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.route(url => url.pathname === "/admin/backups/", route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">${styles}
      <link rel="stylesheet" href="/a79-fixture/backups.css">
      <style>
        .app-shell-search input { max-width: 30rem; color: var(--header-text); background: var(--header-control); }
        .app-shell-project > span { display: flex; gap: .5rem; align-items: center; }
        @media (width < 48rem) { .app-shell-search { display: none; } }
      </style></head><body><div id="fixture"></div>
      <script src="/a79-fixture/backups.js"></script></body></html>`,
  }));
  await page.goto(`/admin/backups/${query}`);
  return {
    trigger: button(page.getByRole("main"), "Edit schedule"),
    drawer: page.getByRole("dialog", { name: "Edit schedule", exact: true }),
    assertReadOnly: () => {
      expect(requests).toEqual([]);
      expect(errors).toEqual([]);
    },
  };
}

for (const [name, scheme, width, height] of [
  ["desktop-light", "light", 1440, 900], ["desktop-dark", "dark", 1440, 900],
  ["320-light", "light", 320, 720], ["320-dark", "dark", 320, 720],
]) {
  test(`A79 renders the verified reference in ${name}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    const { trigger, drawer, assertReadOnly } = await mount(page);
    await expect(drawer).toHaveCount(0);
    await trigger.click();
    await expect(drawer.getByRole("heading", { name: "Edit schedule", exact: true })).toBeFocused();
    await expect(drawer).toHaveAccessibleDescription("System backup · Recovery drive");
    const frequency = drawer.getByRole("group", { name: "Frequency" });
    await expect(frequency.getByRole("button", { name: "Weekly", exact: true }))
      .toHaveAttribute("aria-pressed", "true");
    for (const mode of ["Daily", "Monthly", "Custom"]) {
      await expect(frequency.getByRole("button", { name: mode, exact: true }))
        .toHaveAttribute("aria-pressed", "false");
    }
    await expect(drawer.getByRole("combobox", { name: "Day of week" })).toHaveText("Sunday");
    await expect(drawer.getByLabel("Time (UTC)", { exact: true })).toHaveValue("03:00");
    const suggestionGroup = suggestions(drawer);
    await expect(suggestionGroup.getByRole("button")).toHaveCount(3);
    await expect(suggestionGroup.getByRole("button", { name: "Weekly on Sunday at 03:00", exact: true }))
      .toHaveAttribute("aria-pressed", "true");
    await expect(suggestionGroup.getByRole("button", { name: "Daily at 02:00", exact: true }))
      .toHaveAttribute("aria-pressed", "false");
    await expect(drawer.getByText("All times are in UTC. Choose Custom to enter a cron expression.")).toBeVisible();
    await expect(drawer.getByRole("status")).toHaveText("Sunday, 27 December 2026 at 03:00 UTC");
    await expect(button(drawer, "Turn off schedule")).toBeEnabled();
    const submit = button(drawer, "Save schedule");
    await expect(submit).toBeEnabled();
    await expect(submit).toBeInViewport({ ratio: 1 });
    const drawerWidth = Math.min(width, 520);
    const top = width === 320 ? 0 : 48;
    expect(await drawer.boundingBox()).toEqual({ x: width - drawerWidth, y: top, width: drawerWidth,
      height: height - top });
    expect(await drawer.evaluate(node => node.scrollWidth)).toBeLessThanOrEqual(drawerWidth);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    if (width === 1440) {
      const modes = await frequency.boundingBox();
      expect(Math.abs(modes.x - 944)).toBeLessThanOrEqual(2);
      const time = await drawer.getByLabel("Time (UTC)", { exact: true }).boundingBox();
      expect(Math.abs(time.x - 1188)).toBeLessThanOrEqual(2);
      expect(time.height).toBe(32);
      const suggestion = await suggestionGroup.getByRole("button", { name: "Daily at 02:00", exact: true })
        .boundingBox();
      expect(Math.abs(suggestion.x - 944)).toBeLessThanOrEqual(2);
      expect(Math.abs(suggestion.width - 472)).toBeLessThanOrEqual(1);
    }
    await expect(drawer.getByLabel("Time (UTC)", { exact: true })).toHaveCSS("padding-inline-end", "32px");
    await page.evaluate(() => globalThis.document.fonts.ready);
    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId,
        selector: ".edit-schedule h2" });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.familyName === "Inter Variable" && font.isCustomFont)).toBe(true);
    } finally {
      await cdp.detach();
    }
    await page.screenshot({ path: testInfo.outputPath(`a79-${name}.png`), animations: "disabled" });
    expect(await actions(page)).toEqual([]);
    assertReadOnly();
  });
}

test("switches frequency modes, keeps input and validates custom cron before saving", async ({ page }) => {
  const { trigger, drawer, assertReadOnly } = await mount(page);
  await trigger.click();
  await frequencyMode(drawer, page, "Daily");
  await expect(drawer.getByRole("combobox", { name: "Day of week" })).toHaveCount(0);
  await expect(drawer.getByLabel("Time (UTC)", { exact: true })).toHaveValue("03:00");
  await expect(drawer.getByRole("status")).toHaveText("Tuesday, 22 December 2026 at 03:00 UTC");
  const time = drawer.getByLabel("Time (UTC)", { exact: true });
  await time.fill("25:00");
  await expect(drawer.getByText("Enter a UTC time as HH:MM.")).toBeVisible();
  await expect(button(drawer, "Save schedule")).toHaveAttribute("aria-disabled", "true");
  await expect(drawer.getByRole("status")).toHaveText("Enter a valid schedule to preview the next run.");
  await time.fill("02:00");
  await expect(drawer.getByRole("group", { name: "Suggested schedules" })
    .getByRole("button", { name: "Daily at 02:00", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(drawer.getByRole("status")).toHaveText("Tuesday, 22 December 2026 at 02:00 UTC");
  await frequencyMode(drawer, page, "Monthly");
  await expect(drawer.getByRole("combobox", { name: "Day of month" })).toHaveText("1st");
  await expect(drawer.getByRole("status")).toHaveText("Friday, 1 January 2027 at 02:00 UTC");
  await chooseOption(page, drawer, "Day of month", "31st");
  await expect(drawer.getByText("February, April, June, September and November skip this day.")).toBeVisible();
  await expect(drawer.getByRole("status")).toHaveText("Thursday, 31 December 2026 at 02:00 UTC");
  await suggestions(drawer).getByRole("button", { name: "Monthly on the 1st at 04:00", exact: true }).click();
  await expect(drawer.getByRole("combobox", { name: "Day of month" })).toHaveText("1st");
  await expect(time).toHaveValue("04:00");
  await expect(drawer.getByRole("status")).toHaveText("Friday, 1 January 2027 at 04:00 UTC");
  await frequencyMode(drawer, page, "Custom");
  const cron = drawer.getByLabel("Cron expression (UTC)");
  await expect(cron).toHaveValue("");
  await expect(button(drawer, "Save schedule")).toHaveAttribute("aria-disabled", "true");
  await cron.fill("0 4 * * 1");
  await expect(drawer.getByRole("status")).toHaveText("Monday, 28 December 2026 at 04:00 UTC");
  await expect(button(drawer, "Save schedule")).toBeEnabled();
  await button(drawer, "Save schedule").click();
  await expect(drawer).toHaveCount(0);
  expect(await actions(page)).toEqual([
    { operation: "setSystemBackupPolicy", policy: policy("0 4 * * 1"), ifMatch: '"policy-1"' },
  ]);
  assertReadOnly();
});

test("skips months without the selected day in the UTC preview", async ({ page }) => {
  const { trigger, drawer, assertReadOnly } = await mount(page, "", "2027-02-10T12:00:00Z");
  await trigger.click();
  await frequencyMode(drawer, page, "Monthly");
  await chooseOption(page, drawer, "Day of month", "31st");
  await expect(drawer.getByRole("status")).toHaveText("Wednesday, 31 March 2027 at 03:00 UTC");
  await expect(drawer.getByText("February, April, June, September and November skip this day.")).toBeVisible();
  assertReadOnly();
});

test("stages a null cron when the schedule is turned off", async ({ page }) => {
  const { trigger, drawer, assertReadOnly } = await mount(page, "?edit-schedule=off");
  await trigger.click();
  await expect(drawer.getByRole("status"))
    .toHaveText("Off — manual runs and existing backups stay available.");
  await expect(button(drawer, "Turn schedule on")).toBeVisible();
  await suggestions(drawer).getByRole("button", { name: "Daily at 02:00", exact: true }).click();
  await expect(drawer.getByRole("group", { name: "Frequency" })
    .getByRole("button", { name: "Daily", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(drawer.getByRole("status"))
    .toHaveText("Off — manual runs and existing backups stay available.");
  await button(drawer, "Save schedule").click();
  expect(await actions(page)).toEqual([
    { operation: "setSystemBackupPolicy", policy: policy(null), ifMatch: '"policy-1"' },
  ]);
  await trigger.click();
  await expect(drawer.getByRole("status"))
    .toHaveText("Off — manual runs and existing backups stay available.");
  await button(drawer, "Turn schedule on").click();
  await expect(drawer.getByRole("status")).toHaveText("Sunday, 27 December 2026 at 03:00 UTC");
  await button(drawer, "Save schedule").click();
  expect(await actions(page)).toEqual([
    { operation: "setSystemBackupPolicy", policy: policy(null), ifMatch: '"policy-1"' },
    { operation: "setSystemBackupPolicy", policy: policy("0 3 * * 0"), ifMatch: '"policy-1"' },
  ]);
  assertReadOnly();
});

test("keeps the draft and offers a reload on a stale ETag conflict", async ({ page }) => {
  const { trigger, drawer, assertReadOnly } = await mount(page, "?schedule-conflict=1");
  await trigger.click();
  await drawer.getByLabel("Time (UTC)", { exact: true }).fill("05:00");
  await expect(drawer.getByRole("status")).toHaveText("Sunday, 27 December 2026 at 05:00 UTC");
  await button(drawer, "Save schedule").click();
  const failure = drawer.getByRole("alert");
  await expect(failure).toContainText("The policy changed since this drawer opened.");
  await expect(drawer.getByLabel("Time (UTC)", { exact: true })).toHaveValue("05:00");
  await button(drawer, "Reload policy").click();
  await expect(failure).toHaveCount(0);
  await expect(drawer.getByLabel("Time (UTC)", { exact: true })).toHaveValue("03:00");
  await expect(drawer.getByRole("status")).toHaveText("Sunday, 27 December 2026 at 03:00 UTC");
  await button(drawer, "Save schedule").click();
  await expect(failure).toContainText("The policy changed since this drawer opened.");
  expect(await actions(page)).toEqual([
    { operation: "setSystemBackupPolicy", policy: policy("0 5 * * 0"), ifMatch: '"policy-1"' },
    { operation: "getSystemBackupPolicy" },
    { operation: "setSystemBackupPolicy", policy: policy("0 3 * * 0"), ifMatch: '"policy-1"' },
  ]);
  assertReadOnly();
});

test("restores the Edit schedule trigger and preserves the A70 and A71 handoffs", async ({ page }) => {
  const { trigger, drawer, assertReadOnly } = await mount(page, "?database-copy=running&folder-full=measured");
  for (const label of ["Cancel", "Close edit schedule", null]) {
    await trigger.press("Enter");
    await expect(drawer).toBeVisible();
    if (label) await button(drawer, label).click();
    else await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
  const copyTrigger = button(page, "Copy database now");
  await copyTrigger.press("Enter");
  const copy = page.getByRole("dialog", { name: "Database copy" });
  await expect(copy.getByText("Create a consistent database copy")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(copy).toHaveCount(0);
  await expect(copyTrigger).toBeFocused();
  await button(page, "web-1").press("Enter");
  const full = page.getByRole("dialog", { name: "Backup folder full" });
  await expect(full.getByText("2 of 2 TiB used")).toBeVisible();
  await button(full, "Manage destinations").click();
  await expect(full).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Backup destinations" })).toBeFocused();
  expect(await actions(page)).toEqual([]);
  await page.reload();
  await expect(trigger).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await actions(page)).toEqual([]);
  assertReadOnly();
});

test("omits the entry action for read-only inventory", async ({ page }) => {
  const { trigger, drawer, assertReadOnly } = await mount(page, "?alternate=1");
  await expect(page.getByRole("row", { name: /Offsite vault/ })).toBeVisible();
  await expect(trigger).toHaveCount(0);
  await expect(drawer).toHaveCount(0);
  expect(await actions(page)).toEqual([]);
  assertReadOnly();
});

function suggestions(scope) {
  return scope.getByRole("group", { name: "Suggested schedules" });
}

async function frequencyMode(drawer, page, mode) {
  await drawer.getByRole("group", { name: "Frequency" })
    .getByRole("button", { name: mode, exact: true }).click();
}

async function chooseOption(page, drawer, label, option) {
  await drawer.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}
