// Exercises C29 through the C1 row action against the exported dashboard styles.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const project = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const review = {
  projectId: project,
  orb: { id: "orb-dev", name: "dev-1", publicAddress: "10.10.40.121" },
  etag: '"review-1"',
  canDelete: true,
  disks: [
    { id: "root-1", name: "dev-1-root", kind: "root", size_gib: 20, delete_with_workload: true },
    { id: "data-1", name: "dev-1-data", kind: "data", size_gib: 100, delete_with_workload: true },
  ],
};
const row = (orb, state, image, node, day, octet) => ({
  ...orb, state, image: { id: image, name: image }, size: { id: "medium", name: "n1.medium" },
  home_node: { id: node, name: node }, millivcpu: 2000, ram_mib: 4096, created_at: `2026-${day}T12:00:00Z`,
  interface: { private_ip: `10.0.1.${octet}`, public_ip: orb.publicAddress ? { address: orb.publicAddress } : null },
});
const primary = row(review.orb, "running", "Ubuntu 24.04", "forge-1", "12-02", 21);
const rows = [
  primary,
  row({ id: "train", name: "train-3" }, "running", "Ubuntu 24.04", "forge-1", "11-28", 30),
  row({ id: "db", name: "db-1" }, "unknown", "Debian 13", "forge-2", "11-20", 12),
  row({ id: "web", name: "web-1" }, "running", "Rocky Linux 10", "hestia", "11-18", 13),
  row({ id: "scratch", name: "scratch-2" }, "stopped", "Alpine 3.22", "hestia", "11-14", 40),
  row({ id: "runner", name: "ci-runner" }, "failed", "custom", "hestia", "11-10", 56),
];

const path = "/test-delete-orb/";
let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/delete-orb.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c29-fixture",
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
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>C29 Delete Orb</title>
    ${styles}<link rel="stylesheet" href="${path}delete-orb.css">
    <div id="fixture"></div><script>globalThis.c29Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
    <script src="${path}delete-orb.js"></script>` }));
  await page.route(`**${path}delete-orb.*`, route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.goto(path);
  await expect(page.getByRole("heading", { name: `Orbs (${data.page.total_size})` })).toBeVisible();
  return requests;
}

const intents = page => page.evaluate(() => globalThis.c29Intents);

async function openDelete(page, orbName) {
  const label = `Actions for ${orbName}`;
  await page.getByRole("button", { name: label }).press("Enter");
  const menu = page.getByRole("menu", { name: label });
  await menu.getByRole("menuitem", { name: "Delete", exact: true }).press("Enter");
  await expect(menu).toBeHidden();
}

for (const [capture, width, colorScheme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320px-narrow", 320, "light"]]) {
  test(`C29 opens from C1, confirms explicitly and fits the ${capture} layout`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, { project, projectName: "ml", page: { items: rows, total_size: rows.length }, review });
    const entry = page.getByRole("button", { name: "Actions for dev-1" });
    await openDelete(page, "dev-1");
    const dialog = page.getByRole("alertdialog", { name: "Delete dev-1?" });
    const cancel = dialog.getByRole("button", { name: "Cancel" });
    const deleteButton = dialog.getByRole("button", { name: "Delete dev-1" });
    const name = dialog.getByRole("textbox", { name: "Type dev-1 to confirm" });
    const root = dialog.getByRole("checkbox", { name: "Delete dev-1-root (20 GiB)" });
    const disk = dialog.getByRole("checkbox", { name: "Delete dev-1-data (100 GiB)" });
    await expect(cancel).toBeFocused();
    await expect(dialog).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await expect(dialog.getByRole("button", { name: "Close" })).toBeVisible();
    await expect(dialog.getByText("10.10.40.121")).toBeVisible();
    await expect(name).toHaveValue("");
    await expect(deleteButton).toBeDisabled();
    await expect(root).not.toBeChecked();
    await expect(disk).not.toBeChecked();
    expect(await page.evaluate(() => globalThis.c29Entries)).toEqual([{ project, orb: "orb-dev", operation: "delete" }]);
    expect(await intents(page)).toEqual([]);

    await page.evaluate(() => globalThis.document.fonts.ready);
    const filename = `C29-delete-orb-${capture}.png`;
    await page.screenshot({ path: process.env.C29_EVIDENCE ? join(process.env.C29_EVIDENCE, filename) : testInfo.outputPath(filename) });
    const box = await dialog.boundingBox();
    expect(box.x + box.width / 2).toBeCloseTo(width / 2, 0);
    if (width === 1440) {
      expect(box.width).toBeCloseTo(540, 0);
      expect(Math.abs(box.y - 265)).toBeLessThanOrEqual(16);
    } else {
      expect(box.x).toBeGreaterThan(0);
      expect(box.x + box.width).toBeLessThan(width);
      expect(await dialog.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(box.width);
      expect((await cancel.boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect((await name.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }

    if (capture === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root: document } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".delete-orb-header h2", "Inter Variable"], [".delete-orb-body code", "IBM Plex Mono"]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: document.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toContain(family);
      }
      await session.detach();
    }

    await page.keyboard.press("Shift+Tab");
    await expect(name).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(entry).toBeFocused();
    expect(await intents(page)).toEqual([]);

    await openDelete(page, "dev-1");
    await root.press("Space");
    await expect(root).toBeChecked();
    await name.fill("dev-1 ");
    await expect(deleteButton).toBeDisabled();
    await name.fill("dev-1");
    await deleteButton.press("Enter");
    expect(await intents(page)).toEqual([{
      projectId: project, orbId: "orb-dev", ifMatch: '"review-1"', body: { keep_volume_ids: ["data-1"] },
    }]);
    await expect(dialog.getByText("The Orb changed. Review its current disks.")).toBeVisible();
    await expect(dialog.getByText("request-42")).toBeVisible();
    await expect(deleteButton).toBeDisabled();
    await cancel.press("Enter");
    await expect(entry).toBeFocused();

    await openDelete(page, "dev-1");
    await expect(name).toHaveValue("");
    await expect(root).not.toBeChecked();
    await page.reload();
    await expect(entry).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect(await intents(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C29 follows current permissions, policy, and the reviewed snapshot", async ({ page }) => {
  const alternate = {
    projectId: "studio-project",
    orb: { id: "orb-batch", name: "batch-worker-37" },
    etag: '"review-batch"',
    canDelete: false,
    disks: [
      { id: "root-batch", name: "system", kind: "root", size_gib: 49, delete_with_workload: false },
      { id: "data-batch", name: "datasets", kind: "data", size_gib: 321, delete_with_workload: null },
    ],
  };
  const requests = await mount(page, {
    project: "studio-project", projectName: "Studio",
    page: { items: [{ ...primary, ...alternate.orb }], total_size: 1 }, review: alternate,
  });
  const label = "Actions for batch-worker-37";
  await page.getByRole("button", { name: label }).press("Enter");
  const menu = page.getByRole("menu", { name: label });
  await expect(menu.getByRole("menuitem")).toHaveText(["View details"]);
  await page.keyboard.press("Escape");
  const update = value => page.evaluate(next => globalThis.c29SetReview(next), value);
  await update({ ...alternate, canDelete: true });
  await openDelete(page, alternate.orb.name);
  const dialog = page.getByRole("alertdialog", { name: "Delete batch-worker-37?" });
  const action = dialog.getByRole("button", { name: "Delete batch-worker-37" });
  const name = dialog.getByRole("textbox");
  await expect(dialog.getByText("Keep system (49 GiB) · Deletion policy requires retention")).toBeVisible();
  expect(await page.evaluate(() => globalThis.c29Entries)).toEqual([
    { project: alternate.projectId, orb: alternate.orb.id, operation: "delete" },
  ]);
  await expect(dialog.getByText("Keep datasets (321 GiB) · Deletion policy unavailable")).toBeVisible();
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  await expect(name).toBeDisabled();
  await expect(action).toBeDisabled();

  const verified = { ...alternate, canDelete: true, disks: [alternate.disks[0]] };
  await update({ ...verified, etag: 'W/"review-batch"' });
  await expect(dialog.getByText("Refresh the Orb to verify its disks and deletion policies.")).toBeVisible();
  await expect(name).toBeDisabled();
  await expect(action).toBeDisabled();
  await update(verified);
  await expect(name).toHaveValue("");
  await name.fill(alternate.orb.name);
  await expect(action).toBeEnabled();

  await update(alternate);
  await expect(name).toBeDisabled();
  await expect(action).toBeDisabled();
  await expect(dialog.getByText("You don’t have permission to delete this Orb.")).toBeVisible();
  expect(await intents(page)).toEqual([]);

  await update(verified);
  await expect(name).toHaveValue("");
  await name.fill(alternate.orb.name);
  await action.press("Enter");
  expect(await intents(page)).toEqual([{
    projectId: "studio-project", orbId: "orb-batch", ifMatch: '"review-batch"', body: { keep_volume_ids: ["root-batch"] },
  }]);
  await dialog.getByRole("button", { name: "Close" }).press("Enter");
  await expect(dialog).toHaveCount(0);
  expect(requests).toEqual([]);
});
