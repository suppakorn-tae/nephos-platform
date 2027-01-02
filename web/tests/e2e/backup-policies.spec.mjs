// Exercises the S8 policy list, the S37 overflow menu and its S18 handoff.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const workload = name => ({ id: `orb-${name}`, name });
const off = name => ({ workload: workload(name), enabled: false, etag: '"off"' });
const enabled = (name, unit, kept, gib, finished, error) => ({
  workload: workload(name), enabled: true, etag: '"list-etag"',
  mode: "interval", unit, every_n: 1, keep_last: kept, size_bytes: gib * 1024 ** 3,
  enabled_at: "2026-12-01T03:00:00Z",
  next_run_at: unit === "day" ? "2026-12-19T03:00:00Z" : "2026-12-21T03:00:00Z",
  last_backup: { id: `backup-${name}`, state: error ? "failed" : "succeeded", finished_at: finished, error },
});
const reference = {
  projectId: "project-ml", projectName: "ml", canWrite: true, pageSize: 25, now: "2026-12-18T14:00:00Z",
  rows: [
    { ...enabled("db-1", "day", 7, 38, "2026-12-18T03:12:00Z"), lastRunMinutes: 12 },
    off("train-3"),
    enabled("web-1", "week", 4, 3, "2026-12-18T13:51:00Z", "NAS folder full"),
    off("dev-1"),
  ],
};
const viewer = {
  projectId: "project-recovery", projectName: "Recovery lab", canWrite: false, pageSize: 2,
  now: "2026-12-25T09:00:00Z", failRead: true, selection: "orb-archive-9",
  rows: [
    { ...enabled("archive-9", "month", 3, 1.5, null), mode: "cron", cron_expr: "0 6 * * 1", last_backup: null },
    off("test-0"), off("test-1"),
  ],
};

let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/backup-policies.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s8",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  await page.route("**/api/**", route => route.abort());
  const path = "/__s8/";
  await page.route(`**${path}**`, route => {
    const file = new URL(route.request().url()).pathname.slice(path.length);
    if (file && assets[file]) return route.fulfill({
      contentType: file.endsWith(".css") ? "text/css" : "text/javascript", body: assets[file],
    });
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${styles}
      <link rel="stylesheet" href="${path}backup-policies.css"></head>
      <body><div id="fixture"></div><script>window.s8Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")};</script>
      <script src="${path}backup-policies.js"></script></body></html>` });
  });
  await page.goto(path);
  const entry = page.viewportSize().width < 768
    ? page.getByRole("button", { name: "Open Backups" }) : page.getByRole("link", { name: "Backups", exact: true });
  await entry.press("Enter");
  // A denied read hands focus to the NoPermission exit control instead of the heading.
  await expect(data.denied
    ? page.getByRole("button", { name: "Back to project" })
    : page.getByRole("heading", { name: "Backups", exact: true })).toBeFocused();
  return { entry, requests, errors };
}

const events = page => page.evaluate(() => globalThis.s8Events);

for (const [capture, colorScheme, width] of [["light", "light", 1444], ["dark", "dark", 1444], ["narrow", "light", 320]]) {
  test(`U34-S8 opens Backups by keyboard in the ${capture} layout`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { entry, requests, errors } = await mount(page, reference);
    const table = page.getByRole("table", { name: "Orbs (4)" });
    const db = table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "db-1" }) });
    await expect(table).toBeVisible();
    for (const control of ["Refresh backups", "Columns", "Edit schedule", "Back up now", "Restore points", "Turn on backups"]) {
      await expect(page.getByRole("button", { name: control, exact: true }).first()).toBeVisible();
    }
    await expect(page.getByRole("searchbox", { name: "Filter by Orb" })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Policy" })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Rows per page" })).toContainText("25");
    await expect(page.getByText("1–4 of 4")).toBeVisible();
    await expect(db.getByText("38 GiB")).toBeVisible();
    await expect(db.getByText("Finished in 12 min")).toBeVisible();
    await expect(db.getByText("Tomorrow, 03:00")).toBeVisible();
    await expect(page.getByText("Failed: NAS folder full")).toBeVisible();
    await expect(page.locator(".s8-panel")).toHaveCSS("background-color",
      colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await page.evaluate(() => globalThis.document.fonts.ready);

    if (width === 1444) {
      const bounds = await page.locator(".s8-panel").boundingBox();
      expect(Math.abs(bounds.x - 81)).toBeLessThanOrEqual(4);
      expect(Math.abs(bounds.y - 153)).toBeLessThanOrEqual(12);
      await expect(page.getByRole("columnheader", { name: "Orb", exact: true })).toHaveAttribute("aria-sort", "descending");
      if (capture === "light") {
        const session = await page.context().newCDPSession(page);
        await session.send("DOM.enable");
        await session.send("CSS.enable");
        const { root } = await session.send("DOM.getDocument");
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".s8 h1" });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toContain("Inter Variable");
        await session.detach();
      }
    } else {
      expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
      expect((await db.getByRole("button", { name: "Edit schedule" }).boundingBox()).height).toBeGreaterThanOrEqual(44);
    }

    const evidence = env.S8_EVIDENCE_DIR ?? testInfo.outputDir;
    await mkdir(evidence, { recursive: true });
    const screenshot = await page.screenshot({ path: join(evidence, `S8-${capture}.png`), animations: "disabled", fullPage: true });
    await testInfo.attach(`S8-${capture}`, { body: screenshot, contentType: "image/png" });

    const menu = db.getByRole("button", { name: "Actions for db-1" });
    await menu.press("Enter");
    await expect(page.getByRole("menuitem", { name: "Turn off backups" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeFocused();
    expect(await events(page)).toEqual([]);
    await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("button", { name: "ml" }).press("Enter");
    await expect(entry).toBeFocused();
    await entry.press("Enter");
    await expect(table).toBeVisible();
    await page.reload();
    await expect(table).toBeVisible();
    expect(await events(page)).toEqual([]);
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("S8 follows a different scope, read failure, permissions, filters and cursor", async ({ page }) => {
  const { requests, errors } = await mount(page, viewer);
  await expect(page.getByText("s8-read")).toBeVisible();
  await page.getByRole("button", { name: "Retry" }).press("Enter");
  await expect(page.getByRole("table", { name: "Orbs (3)" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Rows per page" })).toHaveText("2");
  await expect(page.getByText("Cron 0 6 * * 1")).toBeVisible();
  await expect(page.getByText("1.5 GiB")).toBeVisible();
  await expect(page.getByRole("button", { name: "archive-9" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("button", { name: "Restore points", exact: true })).toBeVisible();
  for (const control of ["Actions for archive-9", "Turn on backups", "Edit schedule", "Back up now", "db-1"]) {
    await expect(page.getByRole("button", { name: control, exact: true })).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Next page" }).press("Enter");
  await expect(page.getByText("3–3 of 3")).toBeVisible();
  expect(await events(page)).toContainEqual({ kind: "page", token: "cursor:2" });
  await page.getByRole("button", { name: "Previous page" }).press("Enter");
  await page.getByRole("button", { name: "Columns" }).press("Enter");
  await page.getByRole("menuitemcheckbox", { name: "Size on NAS" }).press("Enter");
  await expect(page.getByText("1.5 GiB")).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Filter by Orb" }).fill("missing");
  await expect(page.getByText("No Orbs match your filters.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).press("Enter");
  await page.getByRole("combobox", { name: "Policy" }).click();
  await page.getByRole("option", { name: "Off", exact: true }).click();
  await expect(page.getByRole("table", { name: "Orbs (2)" })).toBeVisible();
  await expect(page.getByRole("button", { name: "archive-9" })).toHaveCount(0);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test("U34-S8 renders denied access and exits from the focused control", async ({ page }) => {
  const { entry, requests, errors } = await mount(page, { ...reference, denied: true });
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("You don’t have access");
  await expect(alert).toContainText("Ask a project owner to restore access.");
  await expect(page.getByRole("table")).toHaveCount(0);
  const back = page.getByRole("button", { name: "Back to project" });
  await expect(back).toBeFocused();
  await back.press("Enter");
  expect(await events(page)).toEqual([{ kind: "exit", projectId: "project-ml" }]);
  await expect(page.getByRole("heading", { name: "Backups", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Project overview" })).toBeVisible();
  await expect(entry).toBeFocused();
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test("S8 opens S18 with a scoped policy read and leaves a stale write in review", async ({ page }) => {
  const { requests, errors } = await mount(page, reference);
  const entry = page.getByRole("button", { name: "Actions for db-1" });
  await entry.press("Enter");
  await page.getByRole("menuitem", { name: "Turn off backups" }).press("Enter");
  const dialog = page.getByRole("alertdialog", { name: "Turn off backups for db-1?" });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  expect(await events(page)).toEqual([
    { kind: "reviewDisable", projectId: "project-ml", orbId: "orb-db-1" },
    { kind: "getBackupPolicy", projectId: "project-ml", orbId: "orb-db-1" },
  ]);
  const confirm = dialog.getByRole("button", { name: "Turn off", exact: true });
  await confirm.press("Enter");
  await expect(dialog.getByText("s8-412")).toBeVisible();
  await expect(confirm).toBeDisabled();
  expect((await events(page)).at(-1)).toEqual({
    kind: "disableBackups", project: "project-ml", orb: "orb-db-1", ifMatch: '"policy-1"',
  });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(entry).toBeFocused();
  await entry.press("Enter");
  await page.getByRole("menuitem", { name: "Turn off backups" }).press("Enter");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await expect(dialog.getByText("s8-412")).toHaveCount(0);
  expect((await events(page)).at(-1)).toEqual({ kind: "getBackupPolicy", projectId: "project-ml", orbId: "orb-db-1" });
  await confirm.press("Enter");
  expect((await events(page)).at(-1)).toEqual({
    kind: "disableBackups", project: "project-ml", orb: "orb-db-1", ifMatch: '"policy-2"',
  });
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

for (const [theme, width] of [["light", 1444], ["dark", 1444], ["dark", 320]]) {
  test(`U35-S37 opens the ${theme} actions menu at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { requests, errors } = await mount(page, reference);
    const trigger = page.getByRole("button", { name: "Actions for db-1", includeHidden: true });
    await expect(page.getByRole("button", { name: "Actions for train-3" })).toHaveCount(0);
    await trigger.press("Enter");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    const menu = page.getByRole("menu", { name: "Actions for db-1" });
    const command = menu.getByRole("menuitem", { name: "Turn off backups" });
    await expect(command).toBeFocused();
    await expect(menu).toBeInViewport({ ratio: 1 });
    await expect(menu.getByRole("menuitem")).toHaveCount(1);
    await expect(menu).toHaveCSS("background-color",
      theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");

    const bounds = await menu.boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(8);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width - 8);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    if (width === 1444) {
      const anchor = await trigger.boundingBox();
      expect(Math.abs(bounds.x + bounds.width - anchor.x - anchor.width)).toBeLessThanOrEqual(2);
      expect(Math.abs(bounds.y - anchor.y - anchor.height)).toBeLessThanOrEqual(2);
      expect(Math.abs(bounds.width - 221)).toBeLessThanOrEqual(2);
      expect(Math.abs(bounds.height - 47)).toBeLessThanOrEqual(2);
    } else {
      expect((await command.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }

    await page.evaluate(() => globalThis.document.fonts.ready);
    const evidence = env.S37_EVIDENCE_DIR ?? testInfo.outputDir;
    await mkdir(evidence, { recursive: true });
    const name = `S37-${theme}-${width}`;
    const screenshot = await page.screenshot({ path: join(evidence, `${name}.png`), animations: "disabled" });
    await testInfo.attach(name, { body: screenshot, contentType: "image/png" });

    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(await events(page)).toEqual([]);
    await trigger.press("Enter");
    await expect(command).toBeFocused();
    await page.reload();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(menu).toHaveCount(0);
    expect(await events(page)).toEqual([]);
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("U35-S37 follows a different policy row and its permitted commands", async ({ page }) => {
  const alternate = { ...viewer, failRead: false, canWrite: true };
  const { requests, errors } = await mount(page, alternate);
  const trigger = page.getByRole("button", { name: "Actions for archive-9" });
  await trigger.press("ArrowDown");
  const command = page.getByRole("menuitem", { name: "Turn off backups" });
  await expect(command).toBeFocused();
  await command.press("Enter");
  const review = page.getByRole("alertdialog", { name: "Turn off backups for archive-9?" });
  await expect(review.getByRole("button", { name: "Cancel" })).toBeFocused();
  expect(await events(page)).toEqual([
    { kind: "reviewDisable", projectId: "project-recovery", orbId: "orb-archive-9" },
    { kind: "getBackupPolicy", projectId: "project-recovery", orbId: "orb-archive-9" },
  ]);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
