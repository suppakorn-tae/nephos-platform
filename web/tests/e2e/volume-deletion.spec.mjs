// Exercises S23 with a synthetic deleteVolume acceptance and scoped getOperation read-backs.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const projectId = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const ref = name => ({ id: name, name });
const row = (name, size, used, node, pool, orb, snapshot_count, state = "ready") => ({
  ...ref(name), size_gib: size, used_bytes: Math.round(size * 1024 ** 3 * used / 100),
  node: ref(node), pool: ref(pool), attachment: orb ? "in_use" : "detached",
  attached_to: orb ? ref(orb) : null, snapshot_count, state, etag: '"vol-3"',
});
const operation = {
  id: "0193e0a4-a148-7952-8863-6ae9c609109f",
  state: "running",
  target: { type: "volume", ...ref("scratch-old") },
  steps: [
    { seq: 2, name: "Remove the thin volume", state: "running" },
    { seq: 1, name: "Check for attachments", state: "done" },
    { seq: 3, name: "Release quota", state: "pending" },
  ],
};
const reference = {
  projectId, projectName: "ml", canDelete: true, canViewOperation: true, accepted: operation,
  rows: [
    row("dev-1-root", 20, 62, "forge-1", "nvme-thin", "dev-1", 2),
    row("dev-1-data", 100, 18, "forge-1", "nvme-thin", "dev-1", 1),
    row("train-data", 500, 71, "forge-1", "nvme-thin", "train-3", 0),
    row("db-1-data", 200, 44, "forge-2", "ssd-thin", "db-1", 0, "unknown"),
    row("scratch-old", 50, 5, "hestia", "hdd-thin", null, 0),
  ],
};
const alternate = {
  ...reference, canDelete: false, resume: true,
  rows: [row("archive-data", 384, 12, "atlas", "archive", null, 0)],
  accepted: {
    ...operation, id: "73612438-1cf4-4d27-a193-5519ed537efb", state: "failed",
    target: { type: "volume", ...ref("archive-data") },
    steps: [
      { seq: 1, name: "Check for attachments", state: "done" },
      { seq: 2, name: "Remove the disk", state: "failed", error: "The host did not confirm removal." },
      { seq: 3, name: "Release quota", state: "skipped" },
    ],
    error: {
      type: "about:blank", title: "Storage unavailable", status: 503,
      detail: "Lost contact with atlas.", request_id: "0e8a172b-da6c-4a36-9e9a-dc54124d7e40",
    },
  },
};

const path = "/test-volume-deletion/";
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/volume-deletion.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s23-fixture",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname === "/api" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>S23 Volume deletion</title>
      ${styles}<link rel="stylesheet" href="${path}volume-deletion.css"></head><body>
      <div id="fixture"></div><script>globalThis.s23Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}volume-deletion.js"></script></body></html>` });
    const filename = pathname.startsWith(path) && pathname.slice(path.length);
    if (Object.hasOwn(assets, filename)) return route.fulfill({
      contentType: filename.endsWith(".js") ? "text/javascript" : "text/css", body: assets[filename],
    });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const panel = page => page.getByRole("dialog", { name: "Volume deletion" });
const entry = page => page.getByRole("button", { name: "More actions for scratch-old" });
const view = dialog => dialog.getByRole("button", { name: "View operation" });
const intents = page => page.evaluate(() => ({ deletes: globalThis.s23Deletes, views: globalThis.s23Views }));

async function acceptDeletion(page) {
  await entry(page).press("Enter");
  await page.getByRole("menuitem", { name: "Delete volume" }).press("Enter");
  const review = page.getByRole("alertdialog", { name: "Delete scratch-old?" });
  await expect(review.getByRole("button", { name: "Cancel" })).toBeFocused();
  await review.getByRole("button", { name: "Delete volume" }).press("Enter");
}

for (const [width, theme] of [[1440, "light"], [1440, "dark"], [320, "light"]]) {
  test(`S23 renders accepted deletion at ${width}px in ${theme} theme`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const narrow = width === 320;
    const requests = await mount(page, { ...reference, resume: narrow });
    const dialog = panel(page);
    if (!narrow) {
      await expect(dialog).toHaveCount(0);
      await acceptDeletion(page);
    }
    await expect(dialog).toHaveAccessibleDescription("Operation summary");
    await expect(dialog.getByRole("heading", { name: "Volume deletion" })).toBeFocused();
    await expect(dialog.getByText("Delete scratch-old")).toBeVisible();
    await expect(dialog.locator(".operation-summary").getByText("Running")).toBeVisible();
    await expect(dialog.getByText("1 of 3")).toBeVisible();
    await expect(dialog.getByText(operation.id)).toBeVisible();
    const steps = dialog.getByRole("listitem");
    await expect(steps).toHaveText([
      /Check for attachments\s*Done/, /Remove the thin volume\s*Running/, /Release quota\s*Waiting/,
    ]);
    await expect(steps.nth(1)).toHaveAttribute("aria-current", "step");
    await expect(dialog.getByText("You can close this panel")).toBeVisible();
    await expect(dialog.getByText("The volume cannot be attached while deletion is in progress.")).toBeVisible();
    await expect(dialog).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await dialog.boundingBox()).toEqual(narrow
      ? { x: 0, y: 0, width: 320, height: 900 }
      : { x: 920, y: 48, width: 520, height: 852 });
    const details = dialog.getByRole("region", { name: "Volume deletion details" });
    const close = dialog.getByRole("button", { name: "Close", exact: true });
    const headerClose = dialog.getByRole("button", { name: "Close volume deletion" });
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    if (narrow) {
      expect(await details.evaluate(element => element.scrollWidth)).toBe(await details.evaluate(element => element.clientWidth));
      for (const control of [headerClose, close, view(dialog)]) {
        expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
    }
    await page.evaluate(() => globalThis.document.fonts.ready);
    if (!narrow && theme === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".volume-deletion h2", /Inter/], [".volume-deletion code", /^IBM Plex Mono$/]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toContainEqual(expect.stringMatching(family));
      }
      await session.detach();
    }
    const screenshot = testInfo.outputPath(`s23-${width}-${theme}.png`);
    await page.screenshot({ path: screenshot });
    await testInfo.attach(`S23 ${width}px ${theme}`, { path: screenshot, contentType: "image/png" });

    for (const control of [headerClose, details, close, view(dialog)]) {
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
    }
    await page.keyboard.press("Enter");
    expect(await intents(page)).toEqual({
      deletes: narrow ? [] : [{ projectId, volumeId: "scratch-old", ifMatch: '"vol-3"' }],
      views: [{ operation: operation.id }],
    });
    if (narrow) await close.press("Enter");
    else await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    if (!narrow) await expect(entry(page)).toBeFocused();

    await page.reload();
    if (narrow) await expect(dialog).toBeVisible();
    else await expect(entry(page)).toBeVisible();
    expect(await intents(page)).toEqual({ deletes: [], views: [] });
    expect(requests).toEqual([]);
  });
}

test("S23 resumes a failed deletion and uses the observed operation ID", async ({ page }) => {
  const requests = await mount(page, alternate);
  const dialog = panel(page);
  await expect(dialog.getByText("Delete archive-data")).toBeVisible();
  await expect(dialog.getByText("1 of 3")).toBeVisible();
  await expect(dialog.getByText(alternate.accepted.id)).toBeVisible();
  await expect(dialog.getByRole("listitem").filter({ hasText: "Remove the disk" })).toHaveAttribute("aria-current", "step");
  await expect(dialog.getByText("The host did not confirm removal.")).toBeVisible();
  await expect(dialog.getByRole("alert")).toContainText(alternate.accepted.error.detail);
  await expect(dialog.getByRole("alert")).toContainText(`Request ID ${alternate.accepted.error.request_id}`);
  await expect(dialog.getByText("You can close this panel")).toHaveCount(0);
  await view(dialog).click();
  expect(await intents(page)).toEqual({ deletes: [], views: [{ operation: alternate.accepted.id }] });
  expect(requests).toEqual([]);
});

test("S23 hides operation data after access is lost", async ({ page }) => {
  const requests = await mount(page, { ...alternate, canViewOperation: false });
  const dialog = panel(page);
  await expect(dialog.getByText("You don’t have access to this operation.")).toBeVisible();
  await expect(dialog.getByText(alternate.accepted.id)).toHaveCount(0);
  await expect(dialog.getByText("Delete archive-data")).toHaveCount(0);
  await expect(view(dialog)).toBeDisabled();
  await view(dialog).press("Enter");
  await dialog.getByRole("button", { name: "Close volume deletion" }).click();
  await expect(dialog).toHaveCount(0);
  expect(await intents(page)).toEqual({ deletes: [], views: [] });
  expect(requests).toEqual([]);
});

test("S23 keeps queued progress unknown until steps are recorded", async ({ page }) => {
  const requests = await mount(page, { ...reference, resume: true, accepted: {
    ...operation, target: { type: "volume", id: "scratch-id" }, state: "queued", steps: [],
  } });
  const dialog = panel(page);
  await expect(dialog.getByText("Delete scratch-id")).toBeVisible();
  await expect(dialog.getByText("Queued")).toBeVisible();
  await expect(dialog.getByText("Unknown", { exact: true })).toBeVisible();
  await expect(dialog.getByText("No operation steps have been recorded.")).toBeVisible();
  expect(requests).toEqual([]);
});

test("S23 shows completed steps and clears the running guidance on success", async ({ page }) => {
  const requests = await mount(page, {
    ...reference, resume: true, rows: reference.rows.filter(row => row.id !== operation.target.id),
    accepted: { ...operation, state: "succeeded", steps: operation.steps.map(step => ({ ...step, state: "done" })) },
  });
  const dialog = panel(page);
  await expect(dialog.getByText("Succeeded")).toBeVisible();
  await expect(dialog.getByText("3 of 3")).toBeVisible();
  await expect(dialog.getByText("You can close this panel")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(entry(page)).toHaveCount(0);
  expect(requests).toEqual([]);
});
