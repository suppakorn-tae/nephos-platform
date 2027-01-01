// Exercises S15 through the S6 snapshot row Delete action with a fixture owner.
// U33-S15. Render-only: the owner records intents and makes no network calls.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../fixtures/volume-snapshot-delete.tsx", import.meta.url))],
  bundle: true,
  jsx: "automatic",
  write: false, outdir: "/fixture-s15",
  define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
});
const assets = {
  script: bundle.outputFiles.find(file => file.path.endsWith(".js")).text,
  css: bundle.outputFiles.find(file => file.path.endsWith(".css"))?.text ?? "",
};

let styles = "";
let mutations = [];

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("") ?? "";
  expect(styles, "the dashboard export links its compiled styles").not.toEqual("");
});

test.beforeEach(async ({ page }) => {
  mutations = [];
  // A render-only screen must not issue API calls. Abort anything that is not a plain GET.
  await page.route("**/*", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (!(request.method() === "GET" || request.method() === "HEAD") || pathname === "/api" || pathname.startsWith("/api/")) {
      mutations.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === "/volume-snapshot-delete.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === "/volume-snapshot-delete/") return route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>S15 delete snapshot</title>${styles}
      ${assets.css ? `<link rel="stylesheet" href="/volume-snapshot-delete.css">` : ""}
      <script defer src="/volume-snapshot-delete.js"></script></head><body><div id="fixture"></div></body></html>`,
    });
    if (pathname === "/volume-snapshot-delete.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    return route.continue();
  });
});

const intents = page => page.evaluate(() => globalThis.s15Intents);
const dialog = page => page.getByRole("alertdialog", { name: /Delete/ });
const button = (scope, name) => scope.getByRole("button", { name, exact: true });

async function mount(page, search = "") {
  await page.goto("/volume-snapshot-delete/" + search);
  await expect(page.getByRole("heading", { name: "Snapshots", exact: true })).toBeVisible();
}

async function openFromRow(page, rowName) {
  const entry = page.getByRole("button", { name: `Delete ${rowName}`, exact: true });
  await entry.click();
  await expect(dialog(page)).toBeVisible();
  return entry;
}

async function setTheme(page, theme) {
  await page.evaluate(value => { globalThis.document.documentElement.dataset.theme = value; }, theme);
}

async function capture(page, testInfo, name) {
  const filename = `S15-delete-snapshot-${name}.png`;
  const directory = env.U33_S15_EVIDENCE_DIR;
  if (directory) {
    await mkdir(directory, { recursive: true });
    await page.screenshot({ path: join(directory, filename), fullPage: true });
    await testInfo.attach(name, { path: join(directory, filename), contentType: "image/png" });
  } else {
    await page.screenshot({ path: testInfo.outputPath(filename), fullPage: true });
    await testInfo.attach(name, { path: testInfo.outputPath(filename), contentType: "image/png" });
  }
}

test.describe("S15 delete snapshot review", () => {
  test("opens from the row action in both themes and at 320px", async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mount(page);
    await expect(dialog(page)).toHaveCount(0);
    const fonts = await page.evaluate(async () => {
      await globalThis.document.fonts.load('600 16px "Inter Variable"');
      return globalThis.document.fonts.check('600 16px "Inter Variable"');
    });
    expect(fonts, "the terminal font renders").toBe(true);

    for (const [name, theme, width, height] of [
      ["light", "light", 1440, 900], ["dark", "dark", 1440, 900], ["320", "light", 320, 720],
    ]) {
      await page.setViewportSize({ width, height });
      await setTheme(page, theme);
      const entry = await openFromRow(page, "clean-install");
      const review = dialog(page);
      await expect(review.getByRole("heading", { name: "Delete clean-install?", exact: true })).toBeVisible();
      await expect(review).toContainText("This removes the restore point for dev-1-root. The current disk contents stay unchanged.");
      await expect(review.getByText("Snapshot", { exact: true })).toBeVisible();
      await expect(review.getByText("Removed", { exact: true })).toBeVisible();
      await expect(review.getByText("Current disk", { exact: true })).toBeVisible();
      await expect(review.getByText("Unchanged", { exact: true })).toBeVisible();
      await expect(button(review, "Cancel")).toBeFocused();
      const bounds = await review.boundingBox();
      expect(bounds.width).toBeGreaterThan(250);
      expect(bounds.width).toBeLessThanOrEqual(width - 16);
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      if (name === "light") {
        await expect(review).toHaveCSS("background-color", "rgb(255, 255, 255)");
        await expect(review.locator(".volume-snapshot-lost")).toHaveCSS("background-color", "rgb(253, 237, 236)");
        await expect(review.locator(".volume-snapshot-lost strong")).toHaveCSS("color", "rgb(201, 48, 44)");
        await expect(review.locator(".volume-snapshot-side").last()).toHaveCSS("background-color", "rgb(248, 249, 251)");
        await expect(button(review, "Delete")).toHaveCSS("background-color", "rgb(201, 48, 44)");
      }
      if (name === "dark") {
        await expect(review).toHaveCSS("background-color", "rgb(28, 30, 33)");
        await expect(review.locator(".volume-snapshot-lost")).toHaveCSS("background-color", "rgb(51, 32, 31)");
        await expect(review.locator(".volume-snapshot-lost strong")).toHaveCSS("color", "rgb(242, 139, 130)");
        await expect(review.locator(".volume-snapshot-side").last()).toHaveCSS("background-color", "rgb(32, 34, 38)");
      }
      if (name === "320") {
        // The comparison stacks in reading order and the page stays inside the viewport.
        const lost = await review.locator(".volume-snapshot-lost").boundingBox();
        const kept = await review.locator(".volume-snapshot-side").last().boundingBox();
        expect(lost.y + lost.height).toBeLessThanOrEqual(kept.y + 1);
        expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
      }
      await capture(page, testInfo, name);
      await button(review, "Cancel").click();
      await expect(review).toHaveCount(0);
      await expect(entry).toBeFocused();
    }
    expect(mutations).toEqual([]);
  });

  test("Cancel, Close and Escape leave without emitting an intent", async ({ page }) => {
    await mount(page);
    for (const exit of ["Cancel", "Close", "Escape"]) {
      const entry = await openFromRow(page, "clean-install");
      const review = dialog(page);
      if (exit === "Escape") await page.keyboard.press("Escape");
      else await button(review, exit).click();
      await expect(review).toHaveCount(0);
      await expect(entry).toBeFocused();
    }
    expect(await intents(page)).toEqual([]);
    expect(mutations).toEqual([]);
  });

  test("Delete emits the scoped deleteSnapshot intent once", async ({ page }) => {
    await mount(page);
    await openFromRow(page, "clean-install");
    const review = dialog(page);
    await page.keyboard.press("Tab");
    await expect(button(review, "Delete")).toBeFocused();
    await button(review, "Delete").click();
    expect(await intents(page)).toEqual([
      { projectId: "project-ml", snapshotId: "snapshot-clean-install", ifMatch: '"snap-clean-install-1"' },
    ]);
    // Render-only: the owner follows the 202 Operation; the screen makes no calls.
    expect(mutations).toEqual([]);
  });

  test("a viewer sees the permission notice without a destructive action", async ({ page }) => {
    await mount(page, "?viewer");
    await openFromRow(page, "clean-install");
    const review = dialog(page);
    await expect(review.getByRole("status")).toContainText("You don’t have permission to delete this snapshot.");
    await expect(button(review, "Delete")).toHaveAttribute("aria-disabled", "true");
    // The guard, not the pointer, keeps the disabled action inert.
    await button(review, "Delete").dispatchEvent("click");
    expect(await intents(page)).toEqual([]);
    expect(mutations).toEqual([]);
  });

  test("a stale snapshot asks for a refresh before deletion", async ({ page }) => {
    await mount(page, "?stale");
    await openFromRow(page, "clean-install");
    const review = dialog(page);
    await expect(review.getByRole("status")).toContainText("Refresh the snapshot to review its current state before deleting it.");
    await expect(button(review, "Delete")).toHaveAttribute("aria-disabled", "true");
    await button(review, "Delete").dispatchEvent("click");
    expect(await intents(page)).toEqual([]);
  });

  test("the review follows the selected row and dataset", async ({ page }) => {
    await mount(page, "?alternate");
    await expect(page.getByRole("row", { name: /weekly-1209/ })).toBeVisible();
    await openFromRow(page, "weekly-1209");
    const review = dialog(page);
    await expect(review.getByRole("heading", { name: "Delete weekly-1209?", exact: true })).toBeVisible();
    await expect(review).toContainText("This removes the restore point for train-data. The current disk contents stay unchanged.");
    await button(review, "Delete").click();
    expect(await intents(page)).toEqual([
      { projectId: "project-ml", snapshotId: "snapshot-weekly-1209", ifMatch: '"snap-weekly-1209-1"' },
    ]);
    expect(mutations).toEqual([]);
  });

  test("a rejected deletion keeps the review open with the failure", async ({ page }) => {
    await mount(page, "?fail");
    await openFromRow(page, "clean-install");
    const review = dialog(page);
    await button(review, "Delete").click();
    await expect(review.getByRole("alert")).toContainText("snapshot-409");
    expect(await intents(page)).toHaveLength(1);
    expect(mutations).toEqual([]);
  });

  test("reloading leaves no mutation behind", async ({ page }) => {
    await mount(page);
    await openFromRow(page, "clean-install");
    await expect(dialog(page)).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Snapshots", exact: true })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    expect(await intents(page)).toEqual([]);
    expect(mutations).toEqual([]);
  });
});
