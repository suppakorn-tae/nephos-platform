// U33-S6 verifies the snapshot list through the storage rail and owner review.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../fixtures/snapshots-view.tsx", import.meta.url))],
  bundle: true, jsx: "automatic", write: false, outdir: "/fixture-s6",
  define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
});
const script = bundle.outputFiles.find(file => file.path.endsWith(".js")).text;
const css = bundle.outputFiles.find(file => file.path.endsWith(".css")).text;

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const screen = page => page.getByRole("heading", { name: "Snapshots", exact: true });
const intents = page => page.evaluate(() => globalThis.s6Intents);
const review = page => page.getByRole("alertdialog");
let requests;

test.beforeEach(async ({ page }) => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("") ?? "";
  expect(styles).not.toEqual("");
  requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (!["GET", "HEAD"].includes(request.method()) || /^\/api(?:\/|$)/.test(pathname)) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === "/s6.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (pathname === "/s6.css") return route.fulfill({ contentType: "text/css", body: css });
    if (pathname === "/s6/") return route.fulfill({ contentType: "text/html", body:
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>S6 Snapshots</title>${styles}<link rel="stylesheet" href="/s6.css">
      <script defer src="/s6.js"></script></head><body><div id="fixture"></div></body></html>`,
    });
    return route.continue();
  });
});

async function enter(page, query = "") {
  await page.goto("/s6/" + query);
  await expect(screen(page)).toHaveCount(0);
  await page.getByRole("link", { name: "Snapshots", exact: true }).click();
  await expect(screen(page)).toBeVisible();
}

test("shows the reference controls and returns focus from review in both themes and at 320px", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await enter(page);
  await expect(page.getByRole("heading", { name: "Snapshots (4)", exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Filter snapshots" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Filter by volume" })).toBeVisible();
  await expect(button(page, "Refresh snapshots")).toBeVisible();
  await expect(button(page, "Columns")).toBeVisible();
  await expect(page.getByText("1–4 of 4")).toBeVisible();
  await expect(button(page, "Next page")).toBeDisabled();
  const table = page.getByRole("table");
  const row = table.getByRole("row").filter({ hasText: "dev-1-data" });
  const rollback = button(row, "Roll back before-upgrade");
  const create = button(row, "Create volume before-upgrade");
  const remove = button(row, "Delete before-upgrade");
  const font = await page.evaluate(async () => {
    await globalThis.document.fonts.ready;
    return [...globalThis.document.fonts].some(face => face.family.includes("Inter") && face.status === "loaded");
  });
  expect(font).toBe(true);

  for (const [theme, width, height] of [["light", 1444, 904], ["dark", 1444, 904], ["light", 320, 720]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(value => { globalThis.document.documentElement.dataset.theme = value; }, theme);
    const panel = page.getByRole("region", { name: "Snapshots (4)" });
    await expect(panel).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await table.getByRole("row").nth(1).getByRole("button", { name: "Roll back before-upgrade" }).focus();
    if (width === 320) {
      expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
      const scroll = page.getByRole("region", { name: "Snapshot results" });
      expect(await scroll.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
      await scroll.evaluate(el => { el.scrollLeft = 0; });
      await scroll.focus();
    }
    const path = testInfo.outputPath(`S6-snapshots-row-menu-${width}-${theme}.png`);
    await page.screenshot({ path, fullPage: true });
    await testInfo.attach(`${width}-${theme}`, { path, contentType: "image/png" });
    await rollback.focus();
    await page.keyboard.press("Tab");
    await expect(create).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(remove).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(review(page)).toContainText("dev-1-data");
    await expect(button(review(page), "Cancel")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(review(page)).toHaveCount(0);
    await expect(remove).toBeFocused();
  }

  await remove.press("Enter");
  await expect(review(page)).toBeVisible();
  await page.reload();
  await expect(screen(page)).toHaveCount(0);
  await expect(review(page)).toHaveCount(0);
  expect(await intents(page)).toEqual([]);
  expect(requests).toEqual([]);
});

test("uses the current row and per-action permission inputs", async ({ page }) => {
  await enter(page, "?alternate");
  await expect(page.getByRole("heading", { name: "Snapshots (2)" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("training");
  const weekly = page.getByRole("row", { name: /weekly-1209/ });
  const archive = page.getByRole("row", { name: /pre-restore/ });
  await expect(weekly).toContainText("12.4 GiB");
  await expect(archive.getByRole("cell", { name: "—", exact: true })).toBeVisible();
  await expect(button(weekly, "Roll back weekly-1209")).toBeDisabled();
  await expect(button(weekly, "Delete weekly-1209")).toBeEnabled();
  await expect(button(archive, "Delete pre-restore")).toBeDisabled();
  await button(archive, "Delete pre-restore").press("Enter");
  await expect(review(page)).toHaveCount(0);
  await button(archive, "Create volume pre-restore").press("Enter");
  expect(await intents(page)).toEqual([{ action: "create-volume", snapshotId: "snapshot-pre-restore" }]);

  await enter(page, "?alternate&viewer");
  await expect(button(weekly, "Create volume weekly-1209")).toBeDisabled();
  await expect(button(weekly, "Delete weekly-1209")).toBeDisabled();
  await button(weekly, "Delete weekly-1209").press("Enter");
  await expect(review(page)).toHaveCount(0);
  expect(await intents(page)).toEqual([]);
  expect(requests).toEqual([]);
});

test("refreshes the owner-supplied failure state", async ({ page }) => {
  await enter(page, "?error");
  await expect(page.getByRole("alert")).toContainText("s6-read-failed");
  await expect(page.getByRole("table")).toHaveCount(0);
  await button(page, "Refresh snapshots").click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("table")).toBeVisible();
  expect(requests).toEqual([]);
});
