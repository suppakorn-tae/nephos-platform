// Exercises the S6 to S16 flow and the render-only boundary for U33-S16.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test as base } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-s16/";
const test = base.extend({
  // eslint-disable-next-line no-empty-pattern
  assets: [async ({}, use) => {
    const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
    const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
    expect(styles, "the dashboard export links its compiled styles").toBeTruthy();
    const { outputFiles } = await build({
      entryPoints: [fileURLToPath(new URL("../fixtures/volume-from-snapshot.tsx", import.meta.url))],
      bundle: true, jsx: "automatic", write: false, outdir: "/fixture-s16",
      define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
    });
    await use({
      styles: styles.join(""),
      js: outputFiles.find(file => file.path.endsWith(".js")).text,
      css: outputFiles.find(file => file.path.endsWith(".css")).text,
    });
  }, { scope: "worker" }],
  mount: async ({ page, assets }, use) => {
    const requests = [];
    await page.route("**/*", route => {
      const request = route.request();
      const { pathname } = new URL(request.url());
      if (request.method() !== "GET" || pathname === "/api" || pathname.startsWith("/api/")) {
        requests.push([request.method(), pathname]);
        return route.abort();
      }
      if (pathname === path + "fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.js });
      if (pathname === path + "fixture.css") return route.fulfill({ contentType: "text/css", body: assets.css });
      if (pathname === path) return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>S16 Volume from snapshot</title>${assets.styles}
          <link rel="stylesheet" href="${path}fixture.css"><script defer src="${path}fixture.js"></script>
          </head><body><div id="fixture"></div></body></html>`,
      });
      return route.continue();
    });
    await use(async (search = "") => {
      await page.goto(path + search);
      await expect(page.getByRole("heading", { name: "Snapshots", exact: true })).toBeVisible();
    });
    expect(requests).toEqual([]);
  },
});

const drawer = page => page.getByRole("dialog", { name: "Volume from snapshot" });
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const field = (scope, name) => scope.getByRole("textbox", { name, exact: true });
const intents = page => page.evaluate(() => globalThis.s16Intents);

async function openFromRow(page, snapshot = "clean-install") {
  const entry = button(page, `Create volume ${snapshot}`);
  await entry.press("Enter");
  await expect(drawer(page)).toBeVisible();
  return entry;
}

for (const [capture, theme, width, height] of [
  ["light", "light", 1440, 900], ["dark", "dark", 1440, 900], ["320", "light", 320, 720],
]) {
  test(`S16 follows the reference in ${capture}`, async ({ page, mount }, testInfo) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await mount();
    const selection = page.getByRole("checkbox", { name: "Select clean-install on dev-1-root" });
    if (width === 320) await selection.check();
    const entry = await openFromRow(page);
    const review = drawer(page);
    await expect(field(review, "Name")).toBeFocused();
    await expect(field(review, "Name")).toHaveValue("dev-1-recovery");
    await expect(field(review, "Snapshot")).toHaveValue("clean-install · dev-1-root");
    await expect(field(review, "Size")).toHaveValue("20 GiB");
    await expect(field(review, "Pool")).toHaveValue("forge-1 · nvme-thin");
    for (const label of ["Snapshot", "Size", "Pool"]) await expect(field(review, label)).not.toBeEditable();
    await expect(review).toContainText("The new volume is detached. The original disk is unchanged.");
    const copy = review.getByRole("group", { name: "Snapshot and new volume" });
    const source = copy.getByText("clean-install", { exact: true });
    const destination = copy.getByText("dev-1-recovery", { exact: true });
    await expect(source).toBeVisible();
    await expect(destination).toBeVisible();
    await expect(review).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const bounds = await review.boundingBox();
    expect(bounds).toEqual(width === 320
      ? { x: 0, y: 0, width, height }
      : { x: width - 520, y: 48, width: 520, height: height - 48 });
    const sourcePosition = await source.boundingBox();
    const destinationPosition = await destination.boundingBox();
    if (width === 320) {
      expect(destinationPosition.y).toBeGreaterThan(sourcePosition.y);
      expect((await button(review, "Create volume").boundingBox()).height).toBeGreaterThanOrEqual(44);
    } else {
      expect(destinationPosition.x).toBeGreaterThan(sourcePosition.x);
    }
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    const font = await review.getByRole("heading").evaluate(async heading => {
      const style = globalThis.getComputedStyle(heading);
      const faces = await globalThis.document.fonts.load(`${style.fontWeight} ${style.fontSize} Inter`);
      return { applied: style.fontFamily.split(",")[0].trim(), loaded: faces.some(face => face.status === "loaded") };
    });
    expect(font).toEqual({ applied: "Inter", loaded: true });
    const screenshot = await page.screenshot({ path: testInfo.outputPath(`S16-${capture}.png`) });
    await testInfo.attach(capture, { body: screenshot, contentType: "image/png" });
    await button(review, "Cancel").click();
    await expect(review).toHaveCount(0);
    await expect(entry).toBeFocused();
    if (width === 320) await expect(selection).toBeChecked();
    expect(await intents(page)).toEqual([]);
  });
}

test("uses the selected snapshot and preserves the draft through rejection and retry", async ({ page, mount }) => {
  await mount("?alternate&reject");
  await openFromRow(page, "weekly-1209");
  const review = drawer(page);
  const name = field(review, "Name");
  const create = button(review, "Create volume");
  const copy = review.getByRole("group", { name: "Snapshot and new volume" });
  await expect(field(review, "Snapshot")).toHaveValue("weekly-1209 · train-data");
  await expect(field(review, "Size")).toHaveValue("160 GiB");
  await expect(field(review, "Pool")).toHaveValue("atlas · ssd-thin");
  await name.fill("x".repeat(64));
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(create).toBeDisabled();
  await name.press("Enter");
  expect(await intents(page)).toEqual([]);

  await name.fill(" train-copy ");
  await expect(copy.getByText("weekly-1209", { exact: true })).toBeVisible();
  await expect(copy.getByText("train-copy", { exact: true })).toBeVisible();
  await create.click();
  await expect(review.getByRole("alert")).toContainText("copy-422");
  await expect(name).toHaveValue(" train-copy ");
  await expect(create).toBeEnabled();
  await create.click();
  const pending = button(review, "Creating…");
  await expect(pending).toHaveAttribute("aria-busy", "true");
  await pending.dispatchEvent("click");
  const submitted = {
    projectId: "project-archive", idempotencyKey: "copy-snapshot-weekly-1209",
    body: { name: "train-copy", size_gib: 160, pool_id: "pool-ssd", from_snapshot_id: "snapshot-weekly-1209" },
  };
  expect(await intents(page)).toEqual([submitted, submitted]);
  await page.reload();
  await expect(review).toHaveCount(0);
  expect(await intents(page)).toEqual([]);
});

for (const [state, message] of [
  ["viewer", "You need permission to create a volume."],
  ["creating", "The snapshot must be ready before you can create a volume."],
  ["unavailable", "The snapshot’s copy size or storage pool is unavailable."],
]) {
  test(`an unavailable create action stays inert for ${state}`, async ({ page, mount }) => {
    await mount("?" + state);
    const entry = await openFromRow(page);
    const review = drawer(page);
    const create = button(review, "Create volume");
    await expect(review.getByRole("status")).toHaveText(message);
    await expect(create).toBeDisabled();
    await create.dispatchEvent("click");
    expect(await intents(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(review).toHaveCount(0);
    await expect(entry).toBeFocused();
  });
}

test("passes the accepted copy’s operation ID to the existing creation view", async ({ page, mount }) => {
  await mount("?accept");
  await openFromRow(page);
  await button(drawer(page), "Create volume").click();
  const progress = page.getByRole("dialog", { name: "Volume creation" });
  await expect(progress.getByText("Create dev-1-recovery", { exact: true })).toBeVisible();
  await expect(progress).toContainText("operation-copy");
  await button(progress, "View operation").click();
  expect(await page.evaluate(() => globalThis.s16OperationIntents)).toEqual([{ operation: "operation-copy" }]);
});
