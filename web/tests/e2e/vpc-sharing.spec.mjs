// Exercises U20-N5 from the VPC list through the callback-only sharing view.
import { chooseOption } from "../choose-option.mjs";
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-n5/";
const fixture = test.extend({
  assets: [async ({ browserName }, use) => {
    expect(browserName).toBe("chromium");
    const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
    const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
    expect(styles, "the export links its dashboard styles").toBeTruthy();
    const bundle = await build({
      entryPoints: [fileURLToPath(new URL("../fixtures/vpc-sharing.tsx", import.meta.url))],
      outdir: "test-n5", bundle: true, jsx: "automatic", write: false,
      define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
    });
    await use({
      styles: styles.join(""),
      js: bundle.outputFiles.find(file => file.path.endsWith(".js")).text,
      css: bundle.outputFiles.find(file => file.path.endsWith(".css")).text,
    });
  }, { scope: "worker" }],
});

fixture.beforeEach(async ({ page, assets }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.route("**/test-n5/fixture.js", route => route.fulfill({
    contentType: "text/javascript", body: assets.js,
  }));
  await page.route("**/test-n5/fixture.css", route => route.fulfill({
    contentType: "text/css", body: assets.css,
  }));
  await page.route(url => url.pathname === path, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U20-N5 VPC sharing fixture</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css">
      <style>
        .n5-fixture { margin-inline-start: var(--rail-width); padding-block-start: .625rem; }
        .n5-fixture > nav:first-child { color: var(--muted); font-size: var(--type-helper); }
        .n5-fixture > header { display: flex; justify-content: space-between; align-items: center; }
        .n5-fixture > header h1 { margin: 0; }
        .n5-fixture > p { margin: .5rem 0; }
        .n5-fixture-tabs { display: flex; gap: .5rem; border-bottom: 1px solid var(--line); margin-bottom: var(--panel-gap); }
        .n5-fixture-tabs a { padding: .625rem .875rem; color: var(--text); text-decoration: none; }
        .n5-fixture-tabs [aria-current] { color: var(--accent-text); border-bottom: 1px solid currentColor; }
        @media (width < 48rem) { .n5-fixture { margin-inline-start: 0; } }
        @media (width >= 48rem) { .n5-fixture > header button { min-height: var(--control-height); padding-block: .3125rem; } }
      </style>
      <script defer src="${path}fixture.js"></script></head>
      <body><div id="fixture"></div></body></html>`,
  }));
});

async function openSharing(page, network, query = "") {
  await page.goto(path + query);
  await page.getByRole("link", { name: network, exact: true }).click();
  const tab = page.getByRole("link", { name: "Sharing", exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-current", "page");
}

async function capture(page, testInfo, name) {
  await testInfo.attach(name, { body: await page.screenshot({ animations: "disabled" }), contentType: "image/png" });
}

const shareEntry = page => page.getByRole("button", { name: "Share with project" });
const shareDialog = page => page.getByRole("dialog", { name: /^Share / });

fixture("U20-N5 matches the reference form, supports keyboard dismissal and fits both themes", async ({ page }, info) => {
  const writes = [];
  await page.exposeFunction("observeSharingWrite", (...args) => writes.push(args));
  await openSharing(page, "train-net", "?reference");
  await expect(page.getByRole("heading", { name: "Shared with (1)" })).toBeVisible();
  await expect(page.getByRole("row", { name: /course-sen201/ })).toContainText("3");
  await expect(page.getByRole("row", { name: /course-sen201/ })).toContainText("1 Dec 2026 by Tae");

  const trigger = shareEntry(page);
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = shareDialog(page);
  const project = dialog.getByRole("combobox", { name: "Project" });
  const close = dialog.getByRole("button", { name: "Close" });
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  const share = dialog.getByRole("button", { name: "Share", exact: true });
  await expect(dialog).toHaveAccessibleDescription(/lab can place Orbs in every subnet of train-net/);
  await expect(project).toHaveAccessibleDescription("Projects where you’re an owner.");
  await expect(project).toBeFocused();
  await expect(project).toHaveAttribute("data-value", "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b24");
  expect(await dialog.boundingBox()).toEqual({ x: 460, y: 305, width: 520, height: 290 });
  expect(await project.boundingBox()).toEqual({ x: 484, y: 391, width: 472, height: 32 });

  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: "dialog h2" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts).toEqual(expect.arrayContaining([
    expect.objectContaining({ familyName: expect.stringMatching(/^Inter/), isCustomFont: true }),
  ]));
  await capture(page, info, "U20-N5 light 1440");

  await page.keyboard.press("Shift+Tab");
  await expect(close).toBeFocused();
  for (const control of [project, cancel, share]) {
    await page.keyboard.press("Tab");
    await expect(control).toBeFocused();
  }

  const background = () => dialog.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
  const light = await background();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(background).not.toBe(light);
  await capture(page, info, "U20-N5 dark 1440");
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 640 });
    const bounds = await dialog.boundingBox();
    expect(bounds.width).toBe(width === 320 ? 288 : width === 390 ? 358 : 520);
    expect(bounds.x * 2 + bounds.width).toBe(width);
    expect(await dialog.evaluate(el => el.scrollWidth)).toBe(bounds.width - 2);
    await expect(share).toBeInViewport();
  }
  await capture(page, info, "U20-N5 dark 320");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await cancel.click();
  await expect(trigger).toBeFocused();
  const headerShare = page.getByRole("button", { name: "Share", exact: true });
  await headerShare.click();
  await close.click();
  await expect(headerShare).toBeFocused();

  await page.reload();
  await expect(trigger).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(writes).toEqual([]);
});

fixture("U20-N5 preserves a rejected draft and follows owner permissions and removal outcomes", async ({ page }) => {
  const writes = [];
  let finishFirstShare;
  const firstShare = new Promise(resolve => { finishFirstShare = resolve; });
  await page.exposeFunction("observeSharingWrite", (...args) => {
    writes.push(args);
    if (writes.length === 1) return firstShare;
    return args[0] === "unshare" ? "Sharing could not be removed." : null;
  });

  await openSharing(page, "edge-cache", "?alternate&viewer");
  const remove = page.getByRole("button", { name: "Remove sharing with research-systems-consumer-west" });
  await expect(page.getByRole("row", { name: /research-systems-consumer-west/ })).toContainText("Unavailable");
  await expect(shareEntry(page)).toHaveCount(0);
  await expect(remove).toHaveCount(0);
  expect(writes).toEqual([]);

  await openSharing(page, "edge-cache", "?alternate");
  await shareEntry(page).click();
  const dialog = shareDialog(page);
  const project = dialog.getByRole("combobox", { name: "Project" });
  const share = dialog.getByRole("button", { name: "Share", exact: true });
  await project.click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await expect(page.getByRole("option")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(share).toBeDisabled();
  await chooseOption(project, { label: "simulation" });
  await expect(dialog).toHaveAccessibleDescription(/simulation can place Orbs.*edge-cache.*Only edge/);
  await share.click();
  await expect(dialog.getByRole("button", { name: "Sharing…" })).toBeDisabled();
  expect(writes).toHaveLength(1);
  finishFirstShare("Sharing was rejected. Review your selection.");
  await expect(dialog.getByRole("alert")).toHaveText("Sharing was rejected. Review your selection.");
  const target = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b25";
  await expect(project).toHaveAttribute("data-value", target);
  await expect(share).toBeEnabled();
  expect(writes).toHaveLength(1);
  await share.click();
  await expect(dialog).toHaveCount(0);
  await expect(shareEntry(page)).toBeFocused();
  await expect(page.getByRole("heading", { name: "Shared with (2)" })).toBeVisible();
  await expect(page.getByRole("row", { name: /simulation/ })).toBeVisible();

  await remove.click();
  await expect(page.getByRole("alert").filter({ hasText: "Sharing could not be removed." })).toBeVisible();
  await expect(remove).toBeFocused();
  await page.reload();
  await expect(shareEntry(page)).toBeVisible();
  await expect(dialog).toHaveCount(0);
  const vpc = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b26";
  expect(writes).toEqual([
    ["share", vpc, target], ["share", vpc, target],
    ["unshare", vpc, "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b23"],
  ]);
});
