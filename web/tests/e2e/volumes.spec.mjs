import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const row = (name, size_gib, percent, orb, node, pool, snapshot_count, state = "ready") => ({
  id: `volume-${name}`, name, size_gib, used_bytes: percent === null ? null : Math.round(size_gib * 1024 ** 3 * percent / 100),
  attachment: orb ? "in_use" : "detached", attached_to: orb ? { id: `orb-${orb}`, name: orb } : null,
  node: { id: `node-${node}`, name: node }, pool: { id: `pool-${pool}`, name: pool },
  snapshot_count, state, etag: `"revision-${name}"`,
});
const member = {
  projectId: "project-ml", projectName: "ml", canWrite: true, pageSize: 25, orderBy: "name desc", mode: "ready",
  rows: [
    row("dev-1-root", 20, 62, "dev-1", "forge-1", "nvme-thin", 2),
    row("dev-1-data", 100, 18, "dev-1", "forge-1", "nvme-thin", 1),
    row("train-data", 500, 71, "train-3", "forge-1", "nvme-thin", 0),
    row("db-1-data", 200, 44, "db-1", "forge-2", "ssd-thin", 1, "unknown"),
    row("scratch-old", 50, 5, null, "hestia", "hdd-thin", 0),
  ],
};
const viewer = {
  projectId: "project-rescue", projectName: "Rescue engineering", canWrite: false, pageSize: 2, orderBy: "name", mode: "ready",
  rows: [
    row("archive-data", 384, null, null, "recovery-node-with-a-long-name", "recovery", 9),
    row("batch-root", 64, 25, "batch-4", "atlas", "fast", 3),
    row("pending-data", 12, null, null, "atlas", "fast", 0, "creating"),
  ],
};

let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/volumes.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s1",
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
  await page.route("**/s1-fixture/volumes.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.route(url => ["/project/overview/", "/project/volumes/"].includes(url.pathname), route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">${styles}
      <link rel="stylesheet" href="/s1-fixture/volumes.css">
      <style>
        .app-shell-search input { width: min(100%, 30rem); color: var(--header-text); background: var(--header-control); }
        @media (width < 48rem) { .app-shell-search { display: none; } }
      </style></head>
      <body><div id="fixture"></div>
      <script>globalThis.s1Fixture = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="/s1-fixture/volumes.js"></script></body></html>`,
  }));
  await page.goto("/project/overview/");
  const entry = page.getByRole("link", { name: "Volumes", exact: true });
  await entry.press("Enter", { timeout: 5000 }).catch(error => {
    throw new Error(`Could not open S1: ${errors.join(", ")}`, { cause: error });
  });
  await expect(page.getByRole("heading", { name: "Volumes", exact: true })).toBeFocused();
  return { entry, requests, errors };
}

const events = page => page.evaluate(() => globalThis.s1Events);
const button = (page, name) => page.getByRole("button", { name, exact: true });
const more = (page, name) => button(page, `More actions for ${name}`);
const deleteItem = page => page.getByRole("menuitem", { name: "Delete volume" });

for (const [capture, theme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`S1 ${capture} opens from Storage and hands off a scoped deletion review`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { requests, errors } = await mount(page, member);
    const table = page.getByRole("table", { name: "Volumes (5)" });
    const filter = page.getByRole("searchbox", { name: "Filter by name or Orb" });
    await expect(table.getByRole("row")).toHaveCount(6);
    await expect(table.getByText("62%", { exact: true })).toBeVisible();
    await expect(table.getByText("Unknown", { exact: true })).toBeVisible();
    await expect(table.getByRole("columnheader", { name: "Name" })).toHaveAttribute("aria-sort", "descending");
    await expect(page.getByRole("combobox", { name: "Rows per page" })).toContainText("25");
    await expect(page.getByRole("combobox", { name: "Status" })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Node" })).toBeVisible();
    await expect(filter).toBeVisible();
    for (const name of ["Create volume", "Refresh volumes", "Choose columns", "Details for train-data", "Attach scratch-old"]) {
      await expect(button(page, name)).toBeEnabled();
    }
    await expect(page.getByText("1–5 of 5")).toBeVisible();
    await expect(page.locator(".s1-panel")).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    const referenceRow = table.getByRole("row").filter({ hasText: "dev-1-root" });
    const nameBox = await referenceRow.getByRole("rowheader").boundingBox();
    const sizeBox = await referenceRow.getByRole("cell").filter({ hasText: "20 GiB" }).boundingBox();
    if (width === 320) expect(sizeBox.y).toBeGreaterThan(nameBox.y);
    else expect(Math.abs(sizeBox.y - nameBox.y)).toBeLessThan(2);

    if (env.U31_S1_EVIDENCE_DIR) {
      await mkdir(env.U31_S1_EVIDENCE_DIR, { recursive: true });
      await page.evaluate(() => globalThis.document.fonts.ready);
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".s1-intro" });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts).toContainEqual(expect.objectContaining({ familyName: "Inter Variable", isCustomFont: true }));
      await session.detach();
      await page.mouse.click(width - 6, 60);
      await page.screenshot({ path: join(env.U31_S1_EVIDENCE_DIR, `S1-volumes-${capture}.png`), fullPage: true });
    }

    await button(page, "Create volume").press("Enter");
    await button(page, "Details for train-data").press("Enter");
    await more(page, "train-data").press("Enter");
    await expect(deleteItem(page)).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(more(page, "train-data")).toBeFocused();

    await more(page, "scratch-old").press("Enter");
    await page.keyboard.press("End");
    await expect(deleteItem(page)).toBeFocused();
    await deleteItem(page).press("Enter");
    await expect(more(page, "scratch-old")).toBeFocused();
    expect(await events(page)).toEqual([
      { kind: "listVolumes", projectId: member.projectId },
      { kind: "create", projectId: member.projectId },
      { kind: "details", projectId: member.projectId, volumeId: "volume-train-data" },
      { kind: "reviewDelete", projectId: member.projectId, volumeId: "volume-scratch-old", ifMatch: '"revision-scratch-old"' },
    ]);
    await page.reload();
    await expect(table).toBeVisible();
    expect(await events(page)).toEqual([]);
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("S1 renders alternate rows and permissions, delegates filters and cursor, and restores focus after a failed read", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { entry, requests, errors } = await mount(page, viewer);
  await expect(button(page, "Create volume")).toBeDisabled();
  await expect(button(page, "Attach archive-data")).toBeHidden();
  const archive = page.getByRole("row").filter({ hasText: "archive-data" });
  await expect(archive).toContainText("384 GiB");
  await expect(archive.getByRole("cell", { name: "—", exact: true })).toHaveCount(2);
  await expect(archive).toContainText("recovery-node-with-a-long-name");
  await expect(page.getByText("1–2 of 3")).toBeVisible();
  await more(page, "archive-data").press("Enter");
  await expect(deleteItem(page)).toBeDisabled();
  await page.keyboard.press("Escape");

  const checkbox = page.getByRole("checkbox", { name: "Select archive-data" });
  await checkbox.press("Space");
  await expect(checkbox).toBeChecked();
  await button(page, "Next page").press("Enter");
  await expect(page.getByText("3–3 of 3")).toBeVisible();
  await expect(page.getByText("Creating", { exact: true })).toBeVisible();
  expect(await events(page)).toContainEqual({ kind: "page", token: "2" });

  const search = page.getByRole("searchbox", { name: "Filter by name or Orb" });
  await search.fill("batch-4");
  await expect(button(page, "batch-root")).toBeVisible();
  await expect(button(page, "archive-data")).toHaveCount(0);
  await search.fill("no matching volume");
  await expect(page.getByText("No volumes match your filters.")).toBeVisible();
  await button(page, "Clear filters").press("Enter");
  await expect(search).toBeFocused();

  const status = page.getByRole("combobox", { name: "Status" });
  await status.press("Enter");
  await page.getByRole("option", { name: "In use" }).press("Enter");
  await expect(status).toBeFocused();
  await expect(button(page, "batch-root")).toBeVisible();
  await expect(button(page, "archive-data")).toHaveCount(0);
  expect(await events(page)).toContainEqual(expect.objectContaining({ attachment: "in_use" }));

  const columns = button(page, "Choose columns");
  await columns.press("Enter");
  const used = page.getByRole("menuitemcheckbox", { name: "Used" });
  await expect(used).toBeChecked();
  await used.press("Enter");
  await expect(used).not.toBeChecked();
  await page.keyboard.press("Escape");
  await expect(columns).toBeFocused();
  await expect(page.getByRole("columnheader", { name: "Used" })).toHaveCount(0);

  await page.evaluate(() => { globalThis.s1Fixture.mode = "error"; });
  await button(page, "Refresh volumes").press("Enter");
  await expect(page.getByRole("alert")).toContainText("s1-list-failed");
  const retry = button(page, "Retry");
  await expect(retry).toBeFocused();
  await page.evaluate(() => { globalThis.s1Fixture.mode = "denied"; });
  await retry.press("Enter");
  const back = button(page, "Back to project");
  await expect(back).toBeFocused();
  await back.press("Enter");
  await expect(entry).toBeFocused();
  await expect(page.getByRole("heading", { name: "Project overview" })).toBeVisible();
  expect(await events(page)).not.toContainEqual(expect.objectContaining({ kind: "reviewDelete" }));
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test("S1 selects and clears volumes on the current page while preserving selection across pages", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { requests, errors } = await mount(page, viewer);
  const selectAll = page.getByRole("checkbox", { name: "Select all volumes on this page", exact: true });
  const archive = page.getByRole("checkbox", { name: "Select archive-data", exact: true });
  const batch = page.getByRole("checkbox", { name: "Select batch-root", exact: true });
  const pending = page.getByRole("checkbox", { name: "Select pending-data", exact: true });
  const next = button(page, "Next page");

  await expect(page.getByText("1–2 of 3")).toBeVisible();
  await expect(selectAll).toHaveAttribute("aria-checked", "false");

  await archive.press("Space");
  await expect(archive).toBeChecked();
  await expect(batch).not.toBeChecked();
  await expect(selectAll).toHaveAttribute("aria-checked", "mixed");

  await selectAll.click();
  await expect(archive).toBeChecked();
  await expect(batch).toBeChecked();
  await expect(selectAll).toHaveAttribute("aria-checked", "true");

  await next.press("Enter");
  await expect(page.getByText("3–3 of 3")).toBeVisible();
  await expect(selectAll).toHaveAttribute("aria-checked", "false");
  await expect(pending).not.toBeChecked();
  await pending.press("Space");
  await expect(pending).toBeChecked();

  await button(page, "Previous page").press("Enter");
  await expect(page.getByText("1–2 of 3")).toBeVisible();
  await expect(selectAll).toHaveAttribute("aria-checked", "true");

  await selectAll.click();
  await expect(selectAll).toHaveAttribute("aria-checked", "false");
  await expect(archive).not.toBeChecked();
  await expect(batch).not.toBeChecked();
  await next.press("Enter");
  await expect(page.getByText("3–3 of 3")).toBeVisible();
  await expect(pending).toBeChecked();
  expect(await events(page)).toEqual([
    { kind: "listVolumes", projectId: viewer.projectId },
    { kind: "page", token: "2" },
    { kind: "page", token: "0" },
    { kind: "page", token: "2" },
  ]);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
