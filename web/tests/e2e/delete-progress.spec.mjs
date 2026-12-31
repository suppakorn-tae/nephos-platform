// Exercises the C29 acceptance transition and C47 operation summary in the dashboard shell.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const project = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const orb = { id: "orb-dev", name: "dev-1" };
const operation = {
  id: "0193e0a4-f5c5-794e-8f3b-fbace437101c",
  kind: "deleteOrb",
  state: "running",
  project_id: project,
  target: { type: "orb", ...orb },
  steps: [
    { seq: 3, name: "Remove selected disks", state: "running" },
    { seq: 1, name: "Record deletion", state: "done" },
    { seq: 4, name: "Release network reservations", state: "pending" },
    { seq: 2, name: "Stop the VM", state: "done" },
  ],
  created_by: { type: "account", id: "operator-1" },
  created_at: "2026-12-03T12:00:00Z",
};
const rows = [
  [orb.id, orb.name, "running", "Ubuntu 24.04", "forge-1", "12-02", 21],
  ["train", "train-3", "running", "Ubuntu 24.04", "forge-1", "11-28", 30],
  ["db", "db-1", "unknown", "Debian 13", "forge-2", "11-20", 12],
  ["web", "web-1", "running", "Rocky Linux 10", "hestia", "11-18", 13],
  ["scratch", "scratch-2", "stopped", "Alpine 3.22", "forge-1", "11-14", 40],
  ["runner", "ci-runner", "failed", "custom", "forge-2", "11-10", 56],
].map(([id, name, state, image, node, day, octet]) => ({
  id, name, state, image: { id: image, name: image }, size: { id: "medium", name: "n1.medium" },
  home_node: { id: node, name: node }, millivcpu: 2000, ram_mib: 4096,
  created_at: `2026-${day}T12:00:00Z`, interface: { private_ip: `10.0.1.${octet}` },
}));
const review = {
  projectId: project, orb, etag: '"review-1"', canDelete: true,
  disks: [{ id: "data-1", name: "dev-1-data", kind: "data", size_gib: 100, delete_with_workload: true }],
};
const running = { operation, canViewOperation: true };
const path = "/test-delete-progress/";
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/delete-orb.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c47-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  await page.route(`**${path}`, route => route.fulfill({ contentType: "text/html", body: `
    <!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>C47 Delete progress</title>
    ${styles}<link rel="stylesheet" href="${path}delete-orb.css">
    <div id="fixture"></div><script>globalThis.c29Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
    <script src="${path}delete-orb.js"></script>` }));
  await page.route(`**${path}delete-orb.*`, route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.goto(path);
  await expect(page.getByRole("heading", { name: `Orbs (${data.page.total_size})`, includeHidden: true })).toBeAttached();
  return requests;
}

async function acceptDeletion(page, name) {
  const label = `Actions for ${name}`;
  const entry = page.getByRole("button", { name: label });
  await entry.press("Enter");
  await page.getByRole("menu", { name: label }).getByRole("menuitem", { name: "Delete", exact: true }).press("Enter");
  const confirmation = page.getByRole("alertdialog", { name: `Delete ${name}?` });
  await expect(confirmation).toBeVisible();
  await expect(page.locator(".delete-progress")).toHaveCount(0);
  await confirmation.getByRole("textbox").fill(name);
  await confirmation.getByRole("button", { name: `Delete ${name}` }).press("Enter");
  await expect(confirmation).toHaveCount(0);
  return entry;
}

const drawer = page => page.getByRole("dialog", { name: "Delete progress" });
const intents = page => page.evaluate(() => globalThis.c29Intents);
const views = page => page.evaluate(() => globalThis.c47Views);

for (const [capture, width, colorScheme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320px-narrow", 320, "light"]]) {
  test(`C47 opens after an accepted C29 deletion and fits the ${capture} layout`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, { project, projectName: "ml", page: { items: rows, total_size: rows.length }, review, progress: running });
    const entry = await acceptDeletion(page, orb.name);
    const dialog = drawer(page);
    const title = dialog.getByRole("heading", { name: "Delete progress" });
    const close = dialog.getByRole("button", { name: "Close", exact: true });
    const headerClose = dialog.getByRole("button", { name: "Close delete progress" });
    const view = dialog.getByRole("button", { name: "View operation" });
    await expect(title).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(headerClose).toBeFocused();
    await expect(close).toBeVisible();
    await expect(view).toBeEnabled();
    await expect(dialog.getByText("Delete dev-1", { exact: true })).toBeVisible();
    await expect(dialog.getByText("2 of 4")).toBeVisible();
    await expect(dialog.getByText(operation.id)).toBeVisible();
    await expect(dialog.getByRole("listitem")).toHaveText([
      "1Record deletionDone", "2Stop the VMDone", "3Remove selected disksRunning", "4Release network reservationsWaiting",
    ]);
    await expect(dialog.locator('[aria-current="step"]')).toContainText("Remove selected disks");
    await expect(dialog.getByText("Data volumes set to keep remain in Volumes.")).toBeVisible();
    expect(await intents(page)).toEqual([{ projectId: project, orbId: orb.id, ifMatch: '"review-1"', body: { keep_volume_ids: ["data-1"] } }]);

    await page.evaluate(() => globalThis.document.fonts.ready);
    const filename = `C47-delete-progress-${capture}.png`;
    await page.screenshot({ path: process.env.C47_EVIDENCE ? join(process.env.C47_EVIDENCE, filename) : testInfo.outputPath(filename) });
    const box = await dialog.boundingBox();
    expect(box.x + box.width).toBe(width);
    expect(box.y + box.height).toBe(900);
    expect(await dialog.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(box.width);
    const closeBox = await close.boundingBox();
    const viewBox = await view.boundingBox();
    if (width === 1440) {
      expect(box.width).toBeCloseTo(520, 0);
      expect(box.y).toBeCloseTo(48, 0);
      expect(viewBox.x - (closeBox.x + closeBox.width)).toBeCloseTo(8, 0);
    } else {
      expect(box.width).toBe(width);
      expect(box.y).toBe(0);
      expect(viewBox.y).toBeGreaterThan(closeBox.y + closeBox.height);
      expect(viewBox.height).toBeGreaterThanOrEqual(44);
      expect((await headerClose.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    await expect(dialog).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");

    if (capture === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".delete-progress h2", "Inter Variable"], [".delete-progress code", "IBM Plex Mono"]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toContain(family);
      }
      await session.detach();
    }

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(entry).toBeFocused();
    expect(await views(page)).toEqual([]);
    await acceptDeletion(page, orb.name);
    await view.press("Enter");
    expect(await views(page)).toEqual([{ operation: operation.id }]);
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await expect(entry).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect(await intents(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C47 resumes a read-only job and follows observations, reconciliation and current access", async ({ page }) => {
  const target = { id: "batch-worker", name: "batch-worker-37", type: "orb" };
  const queued = { ...operation, id: "operation-batch-37", target, state: "queued", steps: [] };
  const initial = { operation: queued, canViewOperation: true };
  const requests = await mount(page, {
    project, projectName: "Studio", page: { items: [{ ...rows[0], ...target }], total_size: 1 },
    review: { ...review, orb: target, canDelete: false }, progress: initial, resume: true,
  });
  const dialog = drawer(page);
  await expect(dialog.getByText("Delete batch-worker-37")).toBeVisible();
  await expect(dialog.getByText("Queued")).toBeVisible();
  await expect(dialog.getByText("No operation steps have been recorded.")).toBeVisible();
  await page.reload();
  await expect(dialog.getByText(queued.id)).toBeVisible();
  expect(await intents(page)).toEqual([]);

  const update = value => page.evaluate(next => globalThis.c47SetProgress(next), value);
  await update({ ...initial, readError: "The node is disconnected." });
  await expect(dialog.getByText("The node is disconnected. Showing the last observed progress.")).toBeVisible();
  const failed = {
    ...initial,
    operation: {
      ...queued, state: "failed",
      steps: [{ seq: 1, name: "Detach archive disk", state: "failed", error: "The disk is still attached." }],
      error: { title: "Node unavailable", code: "NODE_UNAVAILABLE", request_id: "request-batch-37", status: 503, type: "about:blank" },
    },
    reconciliation: { orbState: "Stopped" },
  };
  await update(failed);
  await expect(dialog.getByRole("listitem")).toContainText("Detach archive diskFailed");
  await expect(dialog.getByText("The disk is still attached.")).toBeVisible();
  await expect(dialog.getByRole("alert")).toContainText("request-batch-37");
  await expect(dialog.getByRole("alert")).toContainText("Orb state Stopped");
  await update({ ...failed, canViewOperation: false });
  const view = dialog.getByRole("button", { name: "View operation" });
  await expect(view).toBeDisabled();
  await view.press("Enter");
  expect(await views(page)).toEqual([]);
  await expect(dialog.getByText(queued.id)).toHaveCount(0);
  await expect(dialog.getByText("You don’t have access to this operation.")).toBeVisible();

  await update({
    ...initial, operation: { ...queued, state: "succeeded" },
    reconciliation: { retainedVolumes: [{ id: "archive-37", name: "archive-detached" }] },
  });
  await expect(dialog.getByText("Deletion complete")).toBeVisible();
  await expect(dialog.getByRole("listitem")).toHaveText("archive-detached");
  await dialog.getByRole("button", { name: "Close", exact: true }).press("Enter");
  await expect(dialog).toHaveCount(0);
  expect(await intents(page)).toEqual([]);
  expect(requests).toEqual([]);
});
