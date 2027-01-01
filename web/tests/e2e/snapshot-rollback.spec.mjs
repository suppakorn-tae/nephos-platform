// Verifies U33-S7 from the S6 row action using the production export’s theme styles.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-s7/";
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../fixtures/snapshot-rollback.tsx", import.meta.url))],
  bundle: true, jsx: "automatic", write: false, outdir: "/fixture-s7",
  define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
});
const js = outputFiles.find(file => file.path.endsWith(".js")).text;
const css = outputFiles.find(file => file.path.endsWith(".css")).text;

async function mount(page, search = "") {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (!["GET", "HEAD"].includes(request.method()) || /^\/api(?:\/|$)/.test(pathname)) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path + "fixture.js") return route.fulfill({ contentType: "text/javascript", body: js });
    if (pathname === path + "fixture.css") return route.fulfill({ contentType: "text/css", body: css });
    if (pathname === path) return route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1"><title>S7 Roll back</title>
        ${styles}<link rel="stylesheet" href="${path}fixture.css"><script defer src="${path}fixture.js"></script>
        </head><body><div id="fixture"></div></body></html>`,
    });
    return route.continue();
  });
  await page.goto(path + search);
  await expect(page.getByRole("heading", { name: "Snapshots", exact: true })).toBeVisible();
  return requests;
}

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const review = page => page.getByRole("alertdialog");
const safety = dialog => dialog.getByRole("checkbox", { name: "Take a snapshot of the current state first" });
const intents = page => page.evaluate(() => globalThis.s7Intents);

function entry(page, volume, snapshot) {
  const row = page.getByRole("row").filter({ has: page.getByRole("cell", { name: volume, exact: true }) });
  return button(row, `Roll back ${snapshot}`);
}

for (const [width, height, theme] of [[1444, 904, "light"], [1444, 904, "dark"], [320, 720, "light"], [320, 720, "dark"]]) {
  test(`S7 reviews impact at ${width}px in ${theme} theme and restores focus on cancel`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const requests = await mount(page);
    const opener = entry(page, "dev-1-root", "before-upgrade");
    const dialog = review(page);
    await opener.press("Enter");
    await expect(dialog).toHaveAccessibleName("Roll back dev-1-root?");
    await expect(dialog).toHaveAccessibleDescription(
      "dev-1-root goes back to before-upgrade (Today, 09:02). Changes made after that are lost.",
    );
    await expect(dialog.getByText("Stops, then starts again")).toBeVisible();
    await expect(dialog.getByText("None, nothing else is lost")).toBeVisible();
    await expect(safety(dialog)).toBeChecked();
    await expect(safety(dialog)).toHaveAccessibleDescription("Named pre-rollback-1218.");
    await expect(button(dialog, "Cancel")).toBeFocused();
    await expect(button(dialog, "Stop dev-1 and roll back")).toBeVisible();
    await expect(dialog).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");

    const box = await dialog.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    if (width === 1444) {
      expect(box.width).toBe(540);
      expect(Math.abs(box.height - 312)).toBeLessThanOrEqual(12);
    }

    await page.evaluate(() => globalThis.document.fonts.ready);
    if (width === 1444 && theme === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".snapshot-rollback h2" });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(/^Inter/)]));
      await session.detach();
    }
    const filename = testInfo.outputPath(`S7-roll-back-${width}-${theme}.png`);
    await page.screenshot({ path: filename });
    await testInfo.attach(`S7 ${width}px ${theme}`, { path: filename, contentType: "image/png" });

    await page.keyboard.press("Shift+Tab");
    await expect(safety(dialog)).toBeFocused();
    await page.keyboard.press("Space");
    await expect(safety(dialog)).not.toBeChecked();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    await opener.press("Enter");
    await button(dialog, "Close").click();
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    await opener.press("Enter");
    await expect(dialog).toBeVisible();
    expect(await intents(page)).toEqual([]);
    await page.reload();
    await expect(opener).toBeEnabled();
    await expect(dialog).toHaveCount(0);
    expect(await intents(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("S7 rechecks permissions at the entry and confirmation", async ({ page }) => {
  const requests = await mount(page, "?alternate&viewer");
  const opener = entry(page, "train-data", "weekly-1209");
  await expect(opener).toBeDisabled();
  await opener.press("Enter");
  await expect(review(page)).toHaveCount(0);

  await page.goto(path + "?alternate&revoked");
  await opener.press("Enter");
  const dialog = review(page);
  await expect(dialog).toHaveAccessibleName("Roll back train-data?");
  await expect(dialog.getByRole("status")).toContainText("You don’t have permission");
  await expect(safety(dialog)).toBeDisabled();
  await expect(button(dialog, "Stop train-3 and roll back")).toBeDisabled();
  await button(dialog, "Stop train-3 and roll back").dispatchEvent("click");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  expect(await intents(page)).toEqual([]);
  expect(requests).toEqual([]);
});

test("S7 waits for a fresh review and explicit confirmation after a stale rejection", async ({ page }) => {
  const requests = await mount(page, "?alternate&stale");
  await entry(page, "train-data", "weekly-1209").press("Enter");
  const dialog = review(page);
  await expect(dialog).toContainText("weekly-1209 (9 Dec, 03:00)");
  await expect(dialog).toContainText("2 newer snapshots are affected.");
  await expect(safety(dialog)).not.toBeChecked();
  await expect(safety(dialog)).toHaveAccessibleDescription("Named train-safety.");
  const submit = button(dialog, "Stop train-3 and roll back");
  await submit.click();
  await expect(dialog.getByRole("alert")).toContainText("req-s7-stale");
  await page.evaluate(() => globalThis.document.fonts.ready);
  const session = await page.context().newCDPSession(page);
  await session.send("DOM.enable");
  await session.send("CSS.enable");
  const { root } = await session.send("DOM.getDocument");
  const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".snapshot-rollback code" });
  const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(/^IBM Plex Mono/)]));
  await session.detach();
  await expect(submit).toBeDisabled();
  const first = {
    projectId: "project-training", snapshotId: "snapshot-weekly-1209",
    ifMatch: '"snap-weekly-1209-1"', idempotencyKey: "rollback-snapshot-weekly-1209", body: {},
  };
  expect(await intents(page)).toEqual([first]);

  await button(dialog, "Refresh snapshot").click();
  await expect(dialog).toContainText("3 newer snapshots are affected.");
  expect(await intents(page)).toEqual([first]);
  await safety(dialog).check();
  await button(dialog, "Roll back").click();
  const pending = button(dialog, "Rolling back…");
  await expect(pending).toHaveAttribute("aria-busy", "true");
  await expect(button(dialog, "Cancel")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await pending.dispatchEvent("click");
  expect(await intents(page)).toEqual([first, {
    ...first, ifMatch: '"snap-refreshed"', idempotencyKey: "rollback-refreshed", body: { safety_snapshot_name: "train-safety" },
  }]);
  expect(requests).toEqual([]);
});
