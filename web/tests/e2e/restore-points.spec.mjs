import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const gib = n => Math.round(n * 1024 ** 3);
const disk = (name, kind, sizeBytes) => ({
  kind, source_volume_id: `volume-${name}`, source_size_bytes: sizeBytes, size_bytes: sizeBytes,
  volume: { id: `volume-${name}`, name },
});
const backup = (id, orb, taken, disks, sizeGib, extra = {}) => ({
  id, state: "succeeded", workload: { id: `orb-${orb}`, name: orb },
  started_at: taken, finished_at: taken, error: null,
  files: disks.map(([name, kind, sizeBytes]) => disk(name, kind, sizeBytes)),
  manifest_verified: true, size_bytes: gib(sizeGib), etag: `"backup-${id}"`, ...extra,
});
const now = "2026-12-18T04:00:00Z";
const nodes = [
  { id: "node-forge-1", name: "forge-1", note: "forge-2 isn't answering" },
  { id: "node-forge-2", name: "forge-2", note: "is unreachable" },
  { id: "node-hestia", name: "hestia" },
];
const dbDisks = [["db-1-root", "root", gib(2.1)], ["db-1-data", "data", gib(3.3)]];
const webDisks = [["web-1-root", "root", gib(0.8)]];
const member = {
  projectId: "project-ml", projectName: "ml", mode: "ready", canWrite: true,
  pageSize: 25, orderBy: "orb desc", now, nodes,
  orbStates: { "orb-db-1": "unknown", "orb-web-1": "running" }, downNode: "forge-2",
  rows: [
    backup("bk-db1-1", "db-1", "2026-12-18T03:12:00Z", dbDisks, 5.4),
    backup("bk-db1-2", "db-1", "2026-12-17T03:10:00Z", dbDisks, 5.1),
    backup("bk-db1-3", "db-1", "2026-12-16T03:11:00Z", dbDisks, 5.2),
    backup("bk-db1-4", "db-1", "2026-12-15T03:09:00Z", dbDisks, 5.0),
    backup("bk-db1-5", "db-1", "2026-12-14T03:12:00Z", dbDisks, 5.1),
    backup("bk-web1-1", "web-1", "2026-12-14T03:05:00Z", webDisks, 0.8),
    backup("bk-db1-6", "db-1", "2026-12-13T03:10:00Z", dbDisks, 4.9),
    backup("bk-db1-7", "db-1", "2026-12-12T03:08:00Z", dbDisks, 4.9),
    backup("bk-web1-2", "web-1", "2026-12-07T03:04:00Z", webDisks, 0.7),
    backup("bk-web1-3", "web-1", "2026-11-30T03:06:00Z", webDisks, 0.7),
    backup("bk-web1-4", "web-1", "2026-11-23T03:05:00Z", webDisks, 0.7),
    backup("bk-web1-5", "web-1", "2026-10-23T03:05:00Z", webDisks, 0.7),
  ],
};
const viewer = {
  ...member, projectId: "project-rescue", projectName: "Rescue engineering",
  canWrite: false, pageSize: 2,
  rows: [
    backup("bk-archive-1", "archive-1", "2026-12-18T02:00:00Z", [["archive-1-root", "root", gib(12)]], 12),
    backup("bk-batch-2", "batch-2", "2026-12-17T02:00:00Z", [["batch-2-root", "root", gib(4)]], 4),
    backup("bk-batch-3", "batch-2", "2026-12-16T02:00:00Z", [["batch-2-root", "root", gib(4)]], 4,
      { state: "queued", manifest_verified: false }),
  ],
};

let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/restore-points.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s10",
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
  await page.route("**/s10-fixture/restore-points.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.route(url => ["/project/overview/", "/project/backups/restore-points/"].includes(url.pathname), route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">${styles}
      <link rel="stylesheet" href="/s10-fixture/restore-points.css">
      <style>
        .app-shell-search input { width: min(100%, 30rem); color: var(--header-text); background: var(--header-control); }
        @media (width < 48rem) { .app-shell-search { display: none; } }
      </style></head>
      <body><div id="fixture"></div>
      <script>globalThis.s10Fixture = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="/s10-fixture/restore-points.js"></script></body></html>`,
  }));
  await page.goto("/project/overview/");
  const entry = page.getByRole("link", { name: "Backups", exact: true });
  await entry.press("Enter", { timeout: 5000 }).catch(error => {
    throw new Error(`Could not open S10: ${errors.join(", ")}`, { cause: error });
  });
  await expect(page.getByRole("heading", { name: "Restore points", exact: true })).toBeFocused();
  return { entry, requests, errors };
}

const events = page => page.evaluate(() => globalThis.s10Events);
const button = (page, name) => page.getByRole("button", { name, exact: true });

for (const [capture, theme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`S10 ${capture} opens from Backups and shows the restore drawer in both themes`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { requests, errors } = await mount(page, member);
    const table = page.getByRole("table");
    await expect(page.getByRole("heading", { name: "Restore points (11)", exact: true })).toBeVisible();
    await expect(table.getByRole("row")).toHaveCount(12);
    const first = table.getByRole("row").nth(1);
    await expect(first).toContainText("web-1");
    await expect(first).toContainText("14 Dec, 03:05");
    await expect(first).toContainText("web-1-root");
    await expect(first).toContainText("0.8 GiB");
    await expect(first).toContainText("Finished");
    await expect(page.getByRole("columnheader", { name: "Orb", exact: true })).toHaveAttribute("aria-sort", "descending");
    await expect(page.getByRole("searchbox", { name: "Filter by Orb" })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Orb", exact: true })).toBeVisible();
    await expect(button(page, "Remove filter Last 30 days")).toContainText("Last 30 days");
    await expect(button(page, "Clear filters")).toBeVisible();
    await expect(page.getByText("1–11 of 11")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Rows per page" })).toContainText("25");
    await expect(page.locator(".s10-panel")).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    if (env.U35_S10_EVIDENCE_DIR) {
      await mkdir(env.U35_S10_EVIDENCE_DIR, { recursive: true });
      await page.evaluate(() => globalThis.document.fonts.ready);
      await page.screenshot({ path: join(env.U35_S10_EVIDENCE_DIR, `S10-list-${capture}.png`), fullPage: true });
    }

    const restore = button(page, "Restore db-1 from Today, 03:12");
    await restore.press("Enter");
    const drawer = page.getByRole("dialog");
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    if (width === 320) await expect(drawer).toHaveCSS("width", "320px");
    await expect(drawer.getByRole("heading", { name: "Restore db-1 from today, 03:12", exact: true })).toBeVisible();
    await expect(button(page, "Close restore drawer")).toBeFocused();
    if (env.U35_S10_EVIDENCE_DIR) {
      await page.screenshot({ path: join(env.U35_S10_EVIDENCE_DIR, `S10-drawer-${capture}.png`), fullPage: true });
    }
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(restore).toBeFocused();

    await page.reload();
    await expect(table).toBeVisible();
    expect(await events(page)).toEqual([]);
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("S10 filters, sorts and pages the list and submits a new-Orb restore", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const { requests, errors } = await mount(page, member);
  const table = page.getByRole("table");
  const search = page.getByRole("searchbox", { name: "Filter by Orb" });

  await search.fill("web");
  await expect(table.getByRole("row")).toHaveCount(5);
  await expect(page.getByText("1–4 of 4")).toBeVisible();
  expect(await events(page)).toContainEqual({ q: "web", orb: "", since: "30d", order_by: "orb desc", page_size: 25 });
  await button(page, "Clear filters").press("Enter");
  await expect(page.getByText("1–12 of 12")).toBeVisible();
  await expect(table.getByText("23 Oct, 03:05", { exact: true })).toBeVisible();
  expect(await events(page)).toContainEqual({ q: "", orb: "", since: "", order_by: "orb desc", page_size: 25 });

  const orb = page.getByRole("combobox", { name: "Orb", exact: true });
  await orb.press("Enter");
  await page.getByRole("option", { name: "db-1", exact: true }).press("Enter");
  await expect(page.getByText("1–7 of 7")).toBeVisible();
  expect(await events(page)).toContainEqual({ q: "", orb: "orb-db-1", since: "", order_by: "orb desc", page_size: 25 });
  await button(page, "Clear filters").press("Enter");

  await page.getByRole("columnheader", { name: "Orb", exact: true }).getByRole("button").press("Enter");
  await expect(page.getByRole("columnheader", { name: "Orb", exact: true })).toHaveAttribute("aria-sort", "ascending");
  await expect(table.getByRole("row").nth(1)).toContainText("db-1");
  expect(await events(page)).toContainEqual({ q: "", orb: "", since: "", order_by: "orb", page_size: 25 });

  const restore = button(page, "Restore db-1 from Today, 03:12");
  await restore.press("Enter");
  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText("Pick where the copy goes. The backup itself is never changed.", { exact: true })).toBeVisible();
  await expect(page.getByRole("radio", { name: "A new Orb. Safe: db-1 keeps running untouched.", exact: true })).toBeChecked();
  await expect(page.getByRole("radio", { name: /Replace db-1’s disks/ })).not.toBeChecked();
  await expect(page.getByText("Safe: db-1 keeps running untouched.", { exact: true })).toBeVisible();
  await expect(page.getByText("db-1 stops; its current disks are lost.", { exact: true })).toBeVisible();
  const name = page.getByRole("textbox", { name: "New Orb name" });
  await expect(name).toHaveValue("db-1-restore");
  const node = page.getByRole("combobox", { name: "Node" });
  await expect(node).toContainText("forge-1 (forge-2 isn't answering)");
  await expect(page.getByRole("status")).toContainText("db-1 is Unknown right now.");
  await expect(page.getByRole("status")).toContainText("A new Orb is the safe choice while forge-2 is down.");

  await name.fill("Restore!");
  await expect(page.getByText("Use lowercase letters, digits and dashes, starting with a letter.")).toBeVisible();
  await expect(button(page, "Restore")).toHaveAttribute("aria-disabled", "true");
  await button(page, "Restore").press("Enter");
  expect(await events(page)).not.toContainEqual(expect.objectContaining({ kind: "restoreBackup" }));
  await name.fill("db-1-restore");
  await expect(button(page, "Restore")).not.toHaveAttribute("aria-disabled");
  await button(page, "Restore").press("Enter");
  expect(await events(page)).toContainEqual({
    kind: "restoreBackup", projectId: member.projectId, backupId: "bk-db1-1",
    mode: "new_orb", new_orb_name: "db-1-restore", node_id: "node-forge-1",
  });

  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);

  const size = page.getByRole("combobox", { name: "Rows per page" });
  await size.press("Enter");
  await page.getByRole("option", { name: "10", exact: true }).press("Enter");
  await expect(page.getByText("1–10 of 12")).toBeVisible();
  await button(page, "Next page").press("Enter");
  await expect(page.getByText("11–12 of 12")).toBeVisible();
  expect(await events(page)).toContainEqual({ kind: "page", token: "10" });
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test("S10 hands Replace to the S21 review without a write and picks another node", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const { requests, errors } = await mount(page, member);
  await button(page, "Restore web-1 from 14 Dec, 03:05").press("Enter");
  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("heading", { name: "Restore web-1 from 14 Dec, 03:05", exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);

  await page.getByRole("radio", { name: /Replace web-1’s disks/ }).press("Space");
  expect(await events(page)).toContainEqual({ kind: "reviewReplace", projectId: member.projectId, backupId: "bk-web1-1" });
  await expect(page.getByRole("radio", { name: "A new Orb. Safe: web-1 keeps running untouched.", exact: true })).toBeChecked();
  await expect(page.getByRole("radio", { name: /Replace web-1’s disks/ })).not.toBeChecked();

  const node = page.getByRole("combobox", { name: "Node" });
  await node.press("Enter");
  await page.getByRole("option", { name: "hestia", exact: true }).press("Enter");
  await expect(node).toContainText("hestia");
  await button(page, "Restore").press("Enter");
  expect(await events(page)).toContainEqual({
    kind: "restoreBackup", projectId: member.projectId, backupId: "bk-web1-1",
    mode: "new_orb", new_orb_name: "web-1-restore", node_id: "node-hestia",
  });
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test("S10 hides actions from viewers and recovers from denied and failed reads", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const { entry, requests, errors } = await mount(page, viewer);
  const table = page.getByRole("table");
  await expect(table.getByRole("row")).toHaveCount(3);
  await expect(page.getByText("1–2 of 3")).toBeVisible();
  await expect(button(page, "Restore batch-2 from 17 Dec, 02:00")).toBeHidden();
  await expect(button(page, "Delete restore point bk-batch-2")).toBeHidden();
  await expect(table.getByText("Queued", { exact: true })).toBeVisible();
  await button(page, "Next page").press("Enter");
  await expect(page.getByText("3–3 of 3")).toBeVisible();
  await expect(table.getByRole("row").nth(1)).toContainText("archive-1");
  expect(await events(page)).toContainEqual({ kind: "page", token: "2" });

  await page.evaluate(() => { globalThis.s10Fixture.mode = "error"; });
  await button(page, "Rescue engineering").press("Enter");
  await entry.press("Enter");
  await expect(page.getByRole("alert")).toContainText("s10-list-failed");
  const retry = button(page, "Retry");
  await expect(retry).toBeVisible();
  await page.evaluate(() => { globalThis.s10Fixture.mode = "denied"; });
  await retry.press("Enter");
  await expect(page.getByText("You don’t have access")).toBeVisible();
  const back = button(page, "Back to project");
  await expect(back).toBeFocused();
  await back.press("Enter");
  await expect(entry).toBeFocused();
  await expect(page.getByRole("heading", { name: "Project overview" })).toBeVisible();
  expect(await events(page)).not.toContainEqual(expect.objectContaining({ kind: "restoreBackup" }));
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
