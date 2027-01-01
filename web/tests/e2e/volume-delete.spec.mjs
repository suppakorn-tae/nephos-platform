// Exercises S12 through the S1 row menu against the exported dashboard styles.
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
  projectId: "project-ml", projectName: "ml", canWrite: true, canDelete: true,
  rows: [
    row("dev-1-root", 20, 62, "dev-1", "forge-1", "nvme-thin", 2),
    row("dev-1-data", 100, 18, "dev-1", "forge-1", "nvme-thin", 1),
    row("train-data", 500, 71, "train-3", "forge-1", "nvme-thin", 0),
    row("db-1-data", 200, 44, "db-1", "forge-2", "ssd-thin", 1, "unknown"),
    row("scratch-old", 50, 5, null, "hestia", "hdd-thin", 0),
  ],
};

const path = "/test-s12/";
let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/volume-delete.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s12",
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
  await page.route(url => url.pathname.startsWith(path), route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    if (file.endsWith(".js") || file.endsWith(".css")) {
      return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
    }
    return route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1"><title>S12 Delete volume</title>${styles}
        <link rel="stylesheet" href="${path}app-shell.css"><link rel="stylesheet" href="${path}nav-rail.css">
        <link rel="stylesheet" href="${path}volumes.css"><link rel="stylesheet" href="${path}volume-delete.css"></head>
        <body><div id="fixture"></div>
        <script>globalThis.vdFixture = ${JSON.stringify(data).replaceAll("<", "\u003c")}</script>
        <script src="${path}volume-delete.js"></script></body></html>`,
    });
  });
  await page.goto(path);
  await expect(page.getByRole("heading", { name: "Volumes", exact: true })).toBeVisible();
  return { requests, errors };
}

const intents = page => page.evaluate(() => globalThis.vdIntents);
const more = (page, name) => page.getByRole("button", { name: `More actions for ${name}`, exact: true });
const deleteItem = page => page.getByRole("menuitem", { name: "Delete volume" });

async function openReview(page, name) {
  await more(page, name).press("Enter");
  await page.keyboard.press("End");
  await expect(deleteItem(page).first()).toBeFocused();
  await deleteItem(page).first().press("Enter");
}

const dialog = page => page.getByRole("alertdialog", { name: "Delete scratch-old?" });
const cancel = page => dialog(page).getByRole("button", { name: "Cancel", exact: true });
const confirm = page => dialog(page).getByRole("button", { name: "Delete volume", exact: true });
const close = page => dialog(page).getByRole("button", { name: "Close", exact: true });

for (const [capture, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`S12 ${capture} opens from the S1 row menu, matches the design and exits without a write`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { requests, errors } = await mount(page, member);
    const table = page.getByRole("table", { name: "Volumes (5)" });
    await expect(table.getByRole("row")).toHaveCount(6);
    // Attached volumes never offer the deletion review.
    await more(page, "train-data").press("Enter");
    await expect(deleteItem(page).first()).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(more(page, "train-data")).toBeFocused();

    await openReview(page, "scratch-old");
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page)).toHaveAccessibleName("Delete scratch-old?");
    await expect(dialog(page).getByText(
      "This detached volume contains 50 GiB of allocated capacity. Deletion removes its data permanently.",
    )).toBeVisible();
    await expect(close(page)).toBeVisible();
    await expect(cancel(page)).toBeFocused();
    await expect(confirm(page)).toBeEnabled();
    await expect(confirm(page)).toHaveAttribute("data-variant", "destructive");
    await expect(dialog(page)).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    const box = await dialog(page).boundingBox();
    expect(box.x + box.width / 2).toBeCloseTo(width / 2, 0);
    if (width === 1440) {
      expect(box.width).toBeCloseTo(512, 0);
    } else {
      expect(box.x).toBeGreaterThan(0);
      expect(box.x + box.width).toBeLessThan(width);
      expect((await cancel(page).boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect((await confirm(page).boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect((await close(page).boundingBox()).height).toBeGreaterThanOrEqual(44);
    }

    if (env.U31_S12_EVIDENCE_DIR) {
      await mkdir(env.U31_S12_EVIDENCE_DIR, { recursive: true });
      await page.evaluate(() => globalThis.document.fonts.ready);
      if (capture === "light") {
        const session = await page.context().newCDPSession(page);
        await session.send("DOM.enable");
        await session.send("CSS.enable");
        const { root } = await session.send("DOM.getDocument");
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".volume-delete-header h2" });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toContain("Inter Variable");
        await session.detach();
      }
      await page.screenshot({ path: join(env.U31_S12_EVIDENCE_DIR, `S12-delete-volume-${capture}.png`), fullPage: true });
    }

    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(more(page, "scratch-old")).toBeFocused();
    expect(await intents(page)).toEqual([]);

    await openReview(page, "scratch-old");
    await expect(dialog(page)).toBeVisible();
    await close(page).press("Enter");
    await expect(dialog(page)).toHaveCount(0);
    await expect(more(page, "scratch-old")).toBeFocused();
    expect(await intents(page)).toEqual([]);

    await openReview(page, "scratch-old");
    await expect(cancel(page)).toBeFocused();
    await confirm(page).press("Enter");
    await expect(dialog(page)).toHaveCount(0);
    await expect(more(page, "scratch-old")).toBeFocused();
    expect(await intents(page)).toEqual([{
      projectId: member.projectId, volumeId: "volume-scratch-old", ifMatch: '"revision-scratch-old"',
    }]);

    await page.reload();
    await expect(table).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    expect(await intents(page)).toEqual([]);
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("S12 follows permissions, warns about snapshots and keeps a rejected review open", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // 1. A member without deleteVolume permission sees the review but cannot confirm.
  const { requests, errors } = await mount(page, { ...member, canDelete: false });
  await openReview(page, "scratch-old");
  await expect(dialog(page)).toHaveAccessibleName("Delete scratch-old?");
  await expect(dialog(page).getByRole("status")).toContainText("You don’t have permission to delete this volume.");
  await expect(confirm(page)).toBeDisabled();
  await cancel(page).press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  expect(await intents(page)).toEqual([]);

  // 2. A detached volume with snapshots warns that they go with it.
  const withArchive = {
    ...member,
    projectId: "project-archive", projectName: "Archive",
    rows: [...member.rows, row("train-archive", 250, 33, null, "hestia", "hdd-thin", 2)],
  };
  await mount(page, withArchive);
  await openReview(page, "train-archive");
  const archive = page.getByRole("alertdialog", { name: "Delete train-archive?" });
  await expect(archive.getByText(/Its 2 snapshots go with it\./)).toBeVisible();
  await expect(archive.getByText(
    "This detached volume contains 250 GiB of allocated capacity. Deletion removes its data permanently.",
  )).toBeVisible();
  await archive.getByRole("button", { name: "Delete volume", exact: true }).press("Enter");
  await expect(archive).toHaveCount(0);
  expect(await intents(page)).toEqual([{
    projectId: withArchive.projectId, volumeId: "volume-train-archive", ifMatch: '"revision-train-archive"',
  }]);

  const rejecting = { ...member, reject: { message: "The volume changed since this review. Refresh and try again.", requestId: "request-77" } };
  await mount(page, rejecting);
  await openReview(page, "scratch-old");
  await expect(dialog(page)).toBeVisible();
  await confirm(page).press("Enter");
  const alert = dialog(page).getByRole("alert");
  await expect(alert).toContainText("The volume changed since this review. Refresh and try again.");
  await expect(alert).toContainText("Request request-77");
  await expect(confirm(page)).toBeDisabled();
  await expect(cancel(page)).toBeEnabled();
  await cancel(page).press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  expect(await intents(page)).toEqual([{
    projectId: member.projectId, volumeId: "volume-scratch-old", ifMatch: '"revision-scratch-old"',
  }]);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test("S12 holds the review while the deletion is pending", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { requests, errors } = await mount(page, { ...member, pending: true });
  await openReview(page, "scratch-old");
  await expect(dialog(page)).toBeVisible();
  const pending = dialog(page).getByRole("button", { name: "Deleting…", exact: true });
  await expect(pending).toHaveAttribute("aria-busy", "true");
  await expect(pending).toBeDisabled();
  await expect(cancel(page)).toBeDisabled();
  await expect(close(page)).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeVisible();
  await expect(intents(page)).resolves.toEqual([]);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
