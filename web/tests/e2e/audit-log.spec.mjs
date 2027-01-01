// Verifies U41-A22 and U41-A72 through their audit entries using compiled dashboard styles.
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";

// Freeze the browser clock so relative "Today/Yesterday" labels do not depend on when CI runs.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-26T12:00:00Z") });
});

const overview = "/admin/overview/";
const audit = "/admin/audit/";
let fixture;

test.beforeAll(async () => {
  const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/audit-log.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/a22",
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
    await page.route(`**/a22-fixture.${extension}`, route => route.fulfill({ contentType, body: fixture[extension] }));
  }
  await page.route(url => [overview, audit].includes(url.pathname), route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Cluster administration</title>${fixture.styles}
      <link rel="stylesheet" href="/a22-fixture.css"><script defer src="/a22-fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>`,
  }));
  return { intents, requests };
}

const title = page => page.getByRole("heading", { name: "Audit log", exact: true });
const control = (page, name) => page.getByRole("button", { name, exact: true });
const search = page => page.getByRole("textbox", { name: "Filter by resource or detail" });
const events = page => page.getByRole("region", { name: /^Events/ });
const select = (page, name) => page.getByRole("combobox", { name, exact: true });

async function choose(page, label, option) {
  await select(page, label).press("Enter");
  await page.getByRole("option", { name: option, exact: true }).press("Enter");
}

for (const [label, theme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["narrow", "light", 320]]) {
  test(`A22 opens from the Cluster menu and renders in ${label}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { intents, requests } = await mount(page);
    await page.goto(overview);
    await page.getByRole("button", { name: /Cluster status, 1 node down/ }).press("Enter");
    const entry = page.getByRole("navigation", { name: "Cluster pages" }).getByRole("link", { name: "Audit log" });
    await entry.press("Enter");

    await expect(page).toHaveURL(audit);
    await expect(title(page)).toBeFocused();
    await expect(page.getByRole("heading", { name: "Events (7)" })).toBeVisible();
    await expect(search(page)).toBeVisible();
    await expect(select(page, "Who")).toHaveText("Who");
    await expect(select(page, "Project")).toHaveText("Project");
    await expect(control(page, "Remove time filter: Last 7 days")).toBeVisible();
    await expect(control(page, "Clear filters")).toBeVisible();
    await expect(control(page, "Choose columns")).toBeEnabled();
    await expect(control(page, "Export audit events")).toBeEnabled();
    await expect(select(page, "Rows per page")).toHaveText("25");
    await expect(control(page, "Previous page")).toBeDisabled();
    await expect(control(page, "Next page")).toBeDisabled();
    await expect(page.getByRole("columnheader", { name: "When (UTC+7)" })).toHaveAttribute("aria-sort", "descending");
    await expect(page.getByRole("row")).toHaveCount(8);
    // The When column renders relative day labels in the cluster timeZone (A22 design copy).
    await expect(events(page).getByText("Today, 14:13")).toBeVisible();
    await expect(events(page).getByText("Yesterday, 22:10")).toBeVisible();
    await expect(events(page).getByText("16 Dec, 11:30")).toBeVisible();
    await expect(page.getByRole("cell", { name: "Strata", exact: true }).first())
      .toHaveCSS("display", label === "narrow" ? "grid" : "table-cell");
    await expect(events(page).getByText("1–7 of 7")).toBeVisible();
    await expect(events(page)).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await expect(events(page)).not.toContainText("this-value-must-never-render");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    await page.reload();
    await expect(title(page)).toBeFocused();
    expect(intents).toEqual([]);
    expect(requests).toEqual([]);

    // Capture the rendered layout with the active theme and the loaded UI font.
    const inter = await page.evaluate(async () => {
      await globalThis.document.fonts.ready;
      return [...globalThis.document.fonts].some(font => font.family === "Inter" && font.status === "loaded");
    });
    expect(inter).toBe(true);
    await title(page).blur();
    await page.screenshot({ path: info.outputPath(`A22-${label}.png`), fullPage: true });
  });
}

test("A22 emits filter, cursor and selection intents and returns to the cluster overview", async ({ page }) => {
  const { intents, requests } = await mount(page);
  await page.goto(audit);
  await choose(page, "Who", "Sol");
  await choose(page, "Project", "course-sen201");
  await expect(events(page).getByRole("row")).toHaveCount(2);
  await expect.poll(() => intents.at(-1)).toMatchObject({ type: "filters", value: { actor: "account-sol", project: "project-courses" } });
  await search(page).fill("missing");
  await expect(page.getByRole("status").filter({ hasText: "No audit events match these filters." })).toBeVisible();
  await control(page, "Remove time filter: Last 7 days").press("Enter");
  await expect(search(page)).toBeFocused();
  await control(page, "Clear filters").press("Enter");
  await expect(title(page)).toBeFocused();

  await choose(page, "Rows per page", "5");
  await control(page, "Next page").press("Enter");
  await expect(events(page).getByText("6–7 of 7")).toBeVisible();
  await expect.poll(() => intents.at(-1)).toEqual({ type: "page", value: "next-cursor" });
  await control(page, "Previous page").press("Enter");
  await expect(events(page).getByText("1–5 of 7")).toBeVisible();
  await expect.poll(() => intents.at(-1)).toEqual({ type: "page" });

  await control(page, "Choose columns").press("Enter");
  await page.getByRole("menuitemcheckbox", { name: "Project" }).press("Enter");
  await expect(page.getByRole("columnheader", { name: "Project" })).toHaveCount(0);
  await expect(control(page, "Choose columns")).toBeFocused();

  const target = events(page).getByRole("button", { name: "Orb train-3", exact: true });
  await target.press("Enter");
  await expect(target).toHaveAttribute("aria-current", "true");
  await expect(target).toBeFocused();
  await expect.poll(() => intents.at(-1)).toEqual({ type: "select", value: 5 });
  await control(page, "Export audit events").press("Enter");
  await expect.poll(() => intents.at(-1)).toEqual({ type: "export" });

  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Cluster" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Cluster overview" })).toBeVisible();
  expect(requests).toEqual([]);
});

test("A22 renders changed scoped rows and hides revoked access, with retry for read failures", async ({ page }) => {
  const { intents, requests } = await mount(page);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(audit + "?alternate&error");
  await expect(page.getByRole("alert")).toContainText("audit-request-fixture");
  await expect(page.getByRole("table")).toHaveCount(0);
  await control(page, "Retry").press("Enter");
  await expect(title(page)).toBeFocused();
  await expect(events(page)).toContainText("Casey");
  await expect(events(page)).toContainText("Research");
  await expect(events(page)).toContainText("laboratory-backup-with-a-long-hyphenated-name");
  await expect(events(page)).not.toContainText("Strata");
  await expect(events(page).getByRole("button", { name: /laboratory-backup/ })).toHaveCount(0);
  await expect(control(page, "Export audit events")).toBeDisabled();
  await expect(page.getByRole("columnheader", { name: "When (UTC)" })).toHaveAttribute("aria-sort", "ascending");
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(320);
  await expect.poll(() => intents).toEqual([{ type: "retry" }]);

  await page.goto(audit + "?denied");
  await expect(page.getByRole("alert")).toContainText("You need cluster administrator access");
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(search(page)).toHaveCount(0);
  await expect(control(page, "Retry")).toHaveCount(0);
  await expect(control(page, "Export audit events")).toBeDisabled();
  expect(requests).toEqual([]);
});

const auditEvent = page => page.getByRole("dialog", { name: "Cluster audit event" });

for (const [label, theme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["narrow", "light", 320]]) {
  test(`A72 opens the selected cluster audit event in ${label}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { intents, requests } = await mount(page);
    await page.goto(audit + "?viewEvent");
    const entry = control(page, "Pool hdd-thin");
    const drawer = auditEvent(page);
    await entry.press("Enter");

    await expect(drawer.getByRole("heading", { name: "Cluster audit event" })).toBeFocused();
    await expect(drawer.getByText("Storage settings")).toBeVisible();
    await expect(drawer.getByRole("definition")).toHaveText(["Updated storage thresholds", "hdd-thin · hestia", "Ren", "70%", "85%"]);
    await expect(drawer).not.toContainText("raw-storage-detail");
    await expect(drawer.getByRole("heading", { name: "Next step" })).toBeVisible();
    await expect(drawer.getByText("Compare the new thresholds with the current pool use in Storage pools.")).toBeVisible();
    await expect(control(page, "Close cluster audit event")).toBeVisible();
    await expect(control(page, "Close")).toBeVisible();
    await expect(drawer).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await drawer.boundingBox()).toEqual(width === 320
      ? { x: 0, y: 0, width: 320, height: 900 }
      : { x: 920, y: 48, width: 520, height: 852 });
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    expect(await page.evaluate(async () => {
      await globalThis.document.fonts.ready;
      return [...globalThis.document.fonts].some(font => font.family === "Inter" && font.status === "loaded");
    })).toBe(true);
    await drawer.getByRole("heading", { name: "Cluster audit event" }).blur();
    await page.screenshot({ path: info.outputPath(`U41-A72-${label}.png`) });

    await drawer.getByRole("heading", { name: "Cluster audit event" }).focus();
    await page.keyboard.press("Tab");
    await expect(control(page, "Close cluster audit event")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(drawer.getByRole("region", { name: "Audit event details" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(control(page, "Close")).toBeFocused();
    await page.keyboard.press(label === "dark" ? "Escape" : "Enter");
    await expect(drawer).toHaveCount(0);
    await expect(entry).toBeFocused();
    await expect(search(page)).toBeVisible();
    await expect.poll(() => intents).toEqual([{ type: "select", value: 4 }, { type: "close", value: 4 }]);

    await entry.press("Enter");
    await expect(drawer).toBeVisible();
    await expect.poll(() => intents.at(-1)).toEqual({ type: "select", value: 4 });
    await page.reload();
    await expect(title(page)).toBeFocused();
    await expect(drawer).toHaveCount(0);
    expect(intents).toHaveLength(3);
    expect(requests).toEqual([]);
  });
}

test("A72 renders a different selected event and clears details when access is revoked", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const { requests } = await mount(page);
  const drawer = auditEvent(page);
  const entry = control(page, /Volume laboratory-backup/);

  await page.goto(audit + "?viewEvent&alternate");
  await entry.press("Enter");
  await expect(drawer.getByRole("definition")).toHaveText([
    "Added a volume in the research project", "laboratory-backup-with-a-long-hyphenated-name", "Casey",
  ]);
  await expect(drawer.getByRole("heading", { name: "Next step" })).toHaveCount(0);
  await control(page, "Close cluster audit event").press("Enter");
  await expect(entry).toBeFocused();

  await page.goto(audit + "?viewEvent&alternate&revoked");
  await entry.press("Enter");
  await expect(drawer.getByRole("alert")).toContainText("You need cluster administrator access");
  await expect(drawer.getByRole("alert")).toContainText("audit-request-fixture");
  await expect(page.getByText("Casey", { exact: true })).toHaveCount(0);
  await expect(drawer.getByRole("definition")).toHaveCount(0);
  await control(page, "Close").press("Enter");
  await expect(title(page)).toBeFocused();
  await expect(entry).toHaveCount(0);
  expect(requests).toEqual([]);
});
