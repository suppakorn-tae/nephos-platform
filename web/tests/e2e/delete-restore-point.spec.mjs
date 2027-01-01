// Exercises S20 through the restore-points list with a render-only owner.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const gib = 1024 ** 3;
const backup = (id, orb, taken, diskNames) => ({
  id, state: "succeeded", workload: { id: `orb-${orb}`, name: orb },
  started_at: taken, finished_at: taken, manifest_verified: true,
  size_bytes: diskNames.length * gib,
  files: diskNames.map((name, index) => ({
    kind: index === 0 ? "root" : "data", source_volume_id: `volume-${name}`,
    source_size_bytes: gib, size_bytes: gib, volume: { id: `volume-${name}`, name },
  })),
});

const member = {
  projectId: "project-ml", projectName: "ml", mode: "ready", canWrite: true,
  pageSize: 25, orderBy: "orb desc", now: "2026-12-18T04:00:00Z", nodes: [], orbStates: {},
  rows: [
    backup("bk-db1-latest", "db-1", "2026-12-18T03:12:00Z", ["db-1-root", "db-1-data"]),
    backup("bk-db1-reviewed", "db-1", "2026-12-14T03:12:00Z", ["db-1-root", "db-1-data"]),
  ],
};
const otherProject = {
  ...member, projectId: "project-archive", projectName: "Archive",
  rows: [backup("bk-archive", "archive-7", "2026-12-07T13:45:00Z", ["archive-7-root"])],
};

let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/restore-points.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s20",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  const errors = [];
  await page.route("**/api/**", route => route.abort());
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/s20-fixture/restore-points.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.route("**/project/backups/restore-points/", route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">${styles}
      <link rel="stylesheet" href="/s20-fixture/restore-points.css">
      <style>@media (width < 48rem) { .app-shell-search { display: none; } }</style></head>
      <body><div id="fixture"></div>
      <script>globalThis.s10Fixture = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="/s20-fixture/restore-points.js"></script></body></html>`,
  }));
  await page.goto("/project/backups/restore-points/");
  await expect(page.getByRole("heading", { name: "Restore points", exact: true })).toBeFocused();
  return { requests, errors };
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const deleteIntents = page => page.evaluate(() => globalThis.s10Events.filter(event => event.kind === "deleteBackup"));

for (const [capture, theme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["narrow", "light", 320]]) {
  test(`S20 opens the reviewed restore point and cancels at ${capture} size and theme`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { requests, errors } = await mount(page, member);
    const search = page.getByRole("searchbox", { name: "Filter by Orb" });
    await search.fill("db-1");
    const trigger = button(page, "Delete restore point bk-db1-reviewed");
    await trigger.press("Enter");
    const dialog = page.getByRole("alertdialog", { name: "Delete the backup from 14 Dec at 03:12?" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAccessibleDescription("Both disk files for this db-1 restore point will be deleted. Other runs are independent.");
    await expect(dialog).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await expect(dialog.locator("[data-variant=destructive]")).toHaveText("Delete backup");
    await expect(page.locator(".confirm-overlay")).toBeVisible();
    await expect(button(dialog, "Cancel")).toBeFocused();
    const bounds = await dialog.boundingBox();
    expect(bounds.x).toBeGreaterThan(0);
    expect(bounds.x + bounds.width).toBeLessThan(width);

    if (env.U35_S20_EVIDENCE_DIR) {
      await page.evaluate(() => globalThis.document.fonts.ready);
      await page.screenshot({ path: join(env.U35_S20_EVIDENCE_DIR, `S20-${capture}.png`) });
    }

    await page.keyboard.press("Tab");
    await expect(button(dialog, "Delete backup")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(button(dialog, "Close")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(search).toHaveValue("db-1");

    await trigger.press("Enter");
    await button(dialog, "Close").click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await trigger.press("Enter");
    await button(dialog, "Cancel").press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(await deleteIntents(page)).toEqual([]);

    await trigger.press("Enter");
    await expect(dialog).toBeVisible();
    await page.reload();
    await expect(trigger).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect(await deleteIntents(page)).toEqual([]);
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("S20 emits only the confirmed backup and derives the impact from a different project", async ({ page }) => {
  const { requests, errors } = await mount(page, otherProject);
  const trigger = button(page, "Delete restore point bk-archive");
  await trigger.click();
  const dialog = page.getByRole("alertdialog", { name: "Delete the backup from 7 Dec at 13:45?" });
  await expect(dialog).toHaveAccessibleDescription("The disk file for this archive-7 restore point will be deleted. Other runs are independent.");
  expect(await deleteIntents(page)).toEqual([]);
  await button(dialog, "Delete backup").press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(await deleteIntents(page)).toEqual([{ kind: "deleteBackup", projectId: "project-archive", backupId: "bk-archive" }]);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test("S20 keeps the restore point visible and withholds Delete for a viewer", async ({ page }) => {
  const { requests, errors } = await mount(page, { ...otherProject, canWrite: false });
  await expect(page.getByRole("table").getByText("archive-7", { exact: true })).toBeVisible();
  await expect(button(page, "Delete restore point bk-archive")).toBeHidden();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(await deleteIntents(page)).toEqual([]);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
