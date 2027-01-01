// Exercises the S19 review from an S8 row with synthetic permissions and responses.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const ref = (id, name) => ({ id, name });
const row = (name, schedule) => ({
  orb: ref(`orb-${name}`, name), destination: ref("nas", "NAS backup folder"),
  disks: [ref(`${name}-root`, `${name}-root`)], canRun: !!schedule, schedule,
});
const reference = {
  project: "project-ml", projectName: "ml · Model training",
  rows: [
    {
      ...row("db-1", { label: "Every 1 day", last: "Today, 03:12", outcome: "Finished in 12 min",
        next: "Tomorrow, 03:00", kept: "7 daily", size: "38 GiB" }),
      disks: [ref("db-root", "db-1-root"), ref("db-data", "db-1-data")],
    },
    row("train-3"),
    row("web-1", { label: "Every 1 week", last: "Today, 13:51", outcome: "Failed: NAS folder full",
      next: "Mon 21 Dec, 03:00", kept: "4 weekly", size: "3 GiB" }),
    row("dev-1"),
  ],
};
const alternate = {
  project: "project-research", projectName: "Research",
  rows: [
    { ...row("archive-7"), canRun: true, destination: ref("archive-nfs", "Research archive"),
      disks: [ref("archive-root", "archive-7-root"), ref("results", "archive-7-experiment-results-volume"),
        ref("datasets", "archive-7-dataset-cache-volume")] },
    { ...row("viewer-only"), canRun: false },
    { ...row("destination-missing"), canRun: true, destination: null },
    { ...row("disks-missing"), canRun: true, disks: [] },
  ],
};

const fixturePath = "/test-run-backup-now/";
let assets;
let styles;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/run-backup-now.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-s19",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === fixturePath) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>S19 Run backup now</title>
      ${styles}<link rel="stylesheet" href="${fixturePath}run-backup-now.css"></head>
      <body><div id="fixture"></div>
      <script>globalThis.s19Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script defer src="${fixturePath}run-backup-now.js"></script></body></html>` });
    const asset = pathname.startsWith(fixturePath) && assets[pathname.slice(fixturePath.length)];
    if (asset) return route.fulfill({ body: asset, contentType: pathname.endsWith(".css") ? "text/css" : "text/javascript" });
    return route.continue();
  });
  await page.goto(fixturePath);
  return { requests, errors };
}

const entry = (page, orb) => page.getByRole("button", { name: `Back up now for ${orb}` });
const review = page => page.getByRole("dialog", { name: "Run backup now" });
const runs = page => page.evaluate(() => globalThis.s19Runs);

for (const [name, colorScheme, width] of [["light", "light", 1444], ["dark", "dark", 1444], ["320", "light", 320]]) {
  test(`S19 matches the reference drawer in the ${name} layout and restores focus on exit`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const observations = await mount(page, reference);
    const opener = entry(page, "db-1");
    const drawer = review(page);
    await expect(page.getByRole("heading", { name: "Backups" })).toBeVisible();
    await opener.press("Enter");
    const close = drawer.getByRole("button", { name: "Close", exact: true });
    const cancel = drawer.getByRole("button", { name: "Cancel", exact: true });
    const backUp = drawer.getByRole("button", { name: "Back up", exact: true });
    await expect(close).toBeFocused();
    await expect(drawer.getByText("Storage / Back up")).toBeVisible();
    for (const [label, value] of [["Orb", "db-1"], ["Destination", "NAS backup folder"], ["Disks", "db-1-root, db-1-data"]]) {
      const field = drawer.getByRole("textbox", { name: label, exact: true });
      await expect(field).toHaveValue(value);
      await expect(field).not.toBeEditable();
    }
    await expect(drawer.getByText(
      "A full backup creates a compressed file for each disk. The regular schedule stays in place.",
    )).toBeVisible();
    await expect(backUp).toBeEnabled();
    await expect(drawer).toHaveCSS("background-color",
      colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const box = await drawer.boundingBox();
    expect(box.y).toBe(48);
    expect(box.x + box.width).toBe(width);
    expect(box.width).toBe(Math.min(width, 520));
    expect(box.y + box.height).toBe(904);
    expect(await drawer.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(box.width);
    if (width === 320) expect((await backUp.boundingBox()).height).toBeGreaterThanOrEqual(44);

    await page.evaluate(() => globalThis.document.fonts.ready);
    if (name === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      const { nodeId } = await session.send("DOM.querySelector", {
        nodeId: root.nodeId, selector: ".s19-run-backup .form-field-label",
      });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.map(font => font.familyName)).toContain("Inter Variable");
      await session.detach();
    }
    const screenshot = await page.screenshot({ path: testInfo.outputPath(`S19-${name}.png`) });
    await testInfo.attach(`S19-${name}`, { body: screenshot, contentType: "image/png" });
    await page.keyboard.press("Tab");
    await expect(drawer.getByRole("textbox", { name: "Orb" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(opener).toBeFocused();
    await opener.press("Enter");
    await cancel.click();
    await expect(opener).toBeFocused();
    await opener.press("Enter");
    await close.click();
    await expect(opener).toBeFocused();
    expect(await runs(page)).toEqual([]);
    expect(observations).toEqual({ requests: [], errors: [] });
  });
}

test("S19 emits one scoped intent, holds pending, and preserves the values after a rejection", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const observations = await mount(page, alternate);
  await expect(entry(page, "viewer-only")).toHaveCount(0);
  for (const [orb, field] of [["destination-missing", "Destination"], ["disks-missing", "Disks"]]) {
    await entry(page, orb).press("Enter");
    await expect(review(page).getByRole("textbox", { name: field, exact: true })).toHaveValue("Unavailable");
    await expect(review(page).getByRole("button", { name: "Back up", exact: true })).toBeDisabled();
    await page.keyboard.press("Escape");
  }

  const opener = entry(page, "archive-7");
  const filter = page.getByRole("textbox", { name: "Filter by Orb" });
  await filter.fill("archive");
  await opener.press("Enter");
  const drawer = review(page);
  const backUp = drawer.getByRole("button", { name: "Back up", exact: true });
  const disks = drawer.getByRole("textbox", { name: "Disks" });
  const diskNames = alternate.rows[0].disks.map(disk => disk.name).join(", ");
  await expect(disks).toHaveValue(diskNames);
  expect((await disks.boundingBox()).height).toBeGreaterThan(44);
  await expect(drawer.getByRole("textbox", { name: "Destination" })).toHaveValue("Research archive");

  await backUp.press("Enter");
  const pending = drawer.getByRole("button", { name: "Starting…" });
  await expect(pending).toBeDisabled();
  await pending.press("Enter");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeVisible();
  expect(await runs(page)).toEqual([{ project: "project-research", orb: "orb-archive-7" }]);

  await page.evaluate(() => globalThis.s19Reject({ message: "The destination is unavailable.", requestId: "req-19" }));
  await expect(drawer.getByText("The destination is unavailable.")).toBeVisible();
  await expect(drawer.getByText("req-19")).toBeVisible();
  await expect(disks).toHaveValue(diskNames);
  await expect(backUp).toBeEnabled();
  await page.evaluate(() => globalThis.s19SetPermission(false));
  await expect(drawer.getByText("You don’t have permission to back up this Orb.")).toBeVisible();
  await expect(backUp).toBeDisabled();
  await drawer.getByRole("button", { name: "Cancel" }).click();
  await expect(drawer).toHaveCount(0);
  await expect(filter).toHaveValue("archive");
  await page.reload();
  await expect(opener).toBeVisible();
  await expect(drawer).toHaveCount(0);
  expect(await runs(page)).toEqual([]);
  expect(observations).toEqual({ requests: [], errors: [] });
});
