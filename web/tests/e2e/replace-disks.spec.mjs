// Exercises S21 from the S10 replacement choice with a render-only owner.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const gib = 2 ** 30;
const disk = (name, kind, size) => ({
  kind, source_volume_id: `volume-${name}`, source_size_bytes: size * gib,
  size_bytes: .8 * gib, volume: { id: `volume-${name}`, name },
});
const webRoot = disk("web-1-root", "root", 20);
const dbDisks = [disk("db-1-root", "root", 20), disk("db-1-data", "data", 100)];
const backup = (id, orb, taken, files, size) => ({
  id, state: "succeeded", workload: { id: `orb-${orb}`, name: orb },
  started_at: taken, finished_at: taken, manifest_verified: true,
  size_bytes: Math.round(size * gib), files,
});
const member = {
  projectId: "project-ml", projectName: "ml", mode: "ready", canWrite: true,
  pageSize: 25, orderBy: "orb", now: "2026-12-18T04:00:00Z",
  nodes: [{ id: "node-forge-1", name: "forge-1" }], orbStates: {},
  rows: [
    backup("bk-db1-18", "db-1", "2026-12-18T03:12:00Z", dbDisks, 5.4),
    backup("bk-db1-17", "db-1", "2026-12-17T03:10:00Z", dbDisks, 5.1),
    backup("bk-db1-16", "db-1", "2026-12-16T03:11:00Z", dbDisks, 5.2),
    backup("bk-db1-15", "db-1", "2026-12-15T03:09:00Z", dbDisks, 5),
    backup("bk-db1-14", "db-1", "2026-12-14T03:12:00Z", dbDisks, 5),
    backup("bk-db1-13", "db-1", "2026-12-13T03:10:00Z", dbDisks, 4.9),
    backup("bk-db1-12", "db-1", "2026-12-12T03:08:00Z", dbDisks, 4.9),
    backup("bk-web1-14", "web-1", "2026-12-14T03:05:00Z", [webRoot], .8),
    backup("bk-web1-07", "web-1", "2026-12-07T03:04:00Z", [webRoot], .7),
    backup("bk-web1-30", "web-1", "2026-11-30T03:06:00Z", [webRoot], .7),
    backup("bk-web1-23", "web-1", "2026-11-23T03:05:00Z", [webRoot], .7),
  ],
  replacement: {
    orb: { id: "orb-web-1", name: "web-1", etag: '"reviewed-web-1"',
      volumes: [{ id: webRoot.source_volume_id, name: "web-1-root", kind: "root", size_gib: 20 }] },
    mappings: [{ source_volume_id: webRoot.source_volume_id, target_volume_id: webRoot.source_volume_id }],
    eligible: true,
  },
};

const archive = {
  ...member, projectId: "project-archive", projectName: "Archive",
  rows: [backup("bk-archive", "db-1", "2026-12-07T13:45:00Z",
    [dbDisks[0], { ...dbDisks[1], volume: null }], 5)],
  replacement: {
    orb: { id: "orb-archive", name: "archive-7", etag: '"reviewed-archive"',
      volumes: [
        { id: "archive-root", name: "archive-root", kind: "root", size_gib: 24 },
        { id: "archive-data", name: "archive-long-retention-application-data", kind: "data", size_gib: 150 },
      ] },
    mappings: [
      { source_volume_id: dbDisks[0].source_volume_id, target_volume_id: "archive-root" },
      { source_volume_id: dbDisks[1].source_volume_id, target_volume_id: "archive-data" },
    ],
    eligible: true,
  },
};

let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/restore-points.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s21",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  const errors = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/**", route => route.abort());
  await page.route("**/s21-fixture/restore-points.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.route("**/project/backups/restore-points/", route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">${styles}
      <link rel="stylesheet" href="/s21-fixture/restore-points.css">
      <style>@media (width < 48rem) { .app-shell-search { display: none; } }</style></head>
      <body><div id="fixture"></div>
      <script>globalThis.s10Fixture = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="/s21-fixture/restore-points.js"></script></body></html>`,
  }));
  await page.goto("/project/backups/restore-points/");
  await expect(page.getByRole("heading", { name: "Restore points", exact: true })).toBeFocused();
  return { requests, errors };
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const replaceChoice = page => page.getByRole("radio", { name: /^Replace / });
const intents = page => page.evaluate(() => globalThis.s10Events.filter(event => event.kind === "restoreBackup"));

async function review(page, restoreLabel, orbName) {
  await button(page, restoreLabel).press("Enter");
  await replaceChoice(page).press("Space");
  const dialog = page.getByRole("alertdialog", { name: `Replace the disks of ${orbName}?` });
  await expect(dialog).toBeVisible();
  await expect(button(dialog, "Cancel")).toBeFocused();
  return dialog;
}

for (const [capture, theme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320px", "light", 320]]) {
  test(`S21 reviews and cancels the replacement at ${capture}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { requests, errors } = await mount(page, member);
    const restoreLabel = "Restore web-1 from 14 Dec, 03:05";
    const dialog = await review(page, restoreLabel, "web-1");
    await expect(dialog).toHaveAccessibleDescription("web-1 will stop. This will overwrite the current disk contents.");
    await expect(dialog.getByText("14 Dec at 03:05")).toBeVisible();
    await expect(dialog.getByText("Root disk")).toBeVisible();
    await expect(dialog.getByText("web-1-root · 20 GiB")).toBeVisible();
    await expect(dialog).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const bounds = await dialog.boundingBox();
    expect(bounds.x).toBeGreaterThan(0);
    expect(bounds.x + bounds.width).toBeLessThan(width);
    expect(await dialog.evaluate(element => element.scrollWidth === element.clientWidth)).toBe(true);

    if (env.U35_S21_EVIDENCE_DIR) {
      await page.evaluate(() => globalThis.document.fonts.ready);
      await page.screenshot({ path: join(env.U35_S21_EVIDENCE_DIR, `U35-S21-${capture}.png`) });
    }

    await page.keyboard.press("Tab");
    await expect(button(dialog, "Replace disks")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(button(dialog, "Close")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(replaceChoice(page)).toBeFocused();
    await expect(page.getByRole("textbox", { name: "New Orb name" })).toHaveValue("web-1-restore");

    await replaceChoice(page).press("Space");
    await button(dialog, "Close").click();
    await expect(replaceChoice(page)).toBeFocused();
    await replaceChoice(page).press("Space");
    await button(dialog, "Cancel").press("Enter");
    await expect(replaceChoice(page)).toBeFocused();
    expect(await intents(page)).toEqual([]);

    await replaceChoice(page).press("Space");
    await expect(dialog).toBeVisible();
    await page.reload();
    await expect(button(page, restoreLabel)).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect(await intents(page)).toEqual([]);
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

const archiveRestore = "Restore db-1 from 7 Dec, 13:45";

test("S21 displays every reviewed disk and emits a single scoped replace intent", async ({ page }) => {
  const { requests, errors } = await mount(page, archive);
  const dialog = await review(page, archiveRestore, "archive-7");
  await expect(dialog.getByText("7 Dec at 13:45")).toHaveCount(2);
  await expect(dialog.getByText("Root disk · db-1-root · 20 GiB")).toBeVisible();
  await expect(dialog.getByText("Data disk · volume-db-1-data · 100 GiB")).toBeVisible();
  await expect(dialog.getByText("archive-root · 24 GiB")).toBeVisible();
  await expect(dialog.getByText("archive-long-retention-application-data · 150 GiB")).toBeVisible();
  expect(await intents(page)).toEqual([]);
  await button(dialog, "Replace disks").press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(button(page, archiveRestore)).toBeFocused();
  expect(await intents(page)).toEqual([{
    kind: "restoreBackup", projectId: "project-archive", backupId: "bk-archive",
    request: { mode: "replace", target_orb_id: "orb-archive", target_orb_etag: '"reviewed-archive"',
      disk_mappings: archive.replacement.mappings },
  }]);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

for (const [state, replacement] of [
  ["unresolved mapping", { ...archive.replacement, mappings: archive.replacement.mappings.slice(0, 1) }],
  ["ineligible target", { ...archive.replacement, eligible: false }],
]) {
  test(`S21 blocks an ${state}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    const { requests, errors } = await mount(page, { ...archive, replacement });
    const dialog = await review(page, archiveRestore, "archive-7");
    const replace = button(dialog, "Replace disks");
    await expect(replace).toBeDisabled();
    if (state === "unresolved mapping") await expect(dialog.getByText("Target unresolved")).toBeVisible();
    else await expect(dialog.getByText("Disk replacement is unavailable for this restore point or Orb.")).toBeVisible();
    await replace.press("Enter");
    await expect(dialog).toBeVisible();
    expect(await intents(page)).toEqual([]);
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("S21 is unavailable from a viewer's restore points", async ({ page }) => {
  const { requests, errors } = await mount(page, { ...archive, canWrite: false });
  await expect(page.getByRole("table").getByText("db-1", { exact: true })).toBeVisible();
  await expect(button(page, archiveRestore)).toBeHidden();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(await intents(page)).toEqual([]);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
