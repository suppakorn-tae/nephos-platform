// Exercises U20-N20 from the Flow 6 fixture owner against the exported dashboard tokens.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const fixturePath = "/test-n20/";
const fixtureAssets = test.extend({
  assets: [async ({ browserName }, use) => {
    expect(browserName).toBe("chromium");
    const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
    const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
    expect(styles, "the dashboard export links its compiled styles").toBeTruthy();
    const bundle = await build({
      entryPoints: [fileURLToPath(new URL("../fixtures/sharing-in-use.tsx", import.meta.url))],
      outdir: "test-n20",
      bundle: true, jsx: "automatic", write: false,
      define: { "process.env.NODE_ENV": '"production"' },
    });
    await use({
      styles: styles.join(""),
      js: bundle.outputFiles.find(file => file.path.endsWith(".js")).text,
      css: bundle.outputFiles.find(file => file.path.endsWith(".css")).text,
    });
  }, { scope: "worker" }],
});

fixtureAssets.beforeEach(async ({ page, assets }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.route("**/test-n20/fixture.js", route => route.fulfill({
    contentType: "text/javascript", body: assets.js,
  }));
  await page.route("**/test-n20/fixture.css", route => route.fulfill({
    contentType: "text/css", body: assets.css,
  }));
  await page.route(url => url.pathname === fixturePath, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U20-N20 sharing fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixturePath}fixture.css">
      <script defer src="${fixturePath}fixture.js"></script></head>
      <body><div id="fixture"></div></body></html>`,
  }));
});

async function openSharing(page, network, query = "") {
  await page.goto(fixturePath + query);
  await page.getByRole("link", { name: network }).click();
  await expect(page.getByRole("heading", { name: new RegExp(network) })).toBeVisible();
  const tab = page.getByRole("link", { name: "Sharing", exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-current", "page");
}

const remove = page => page.getByRole("button", { name: "Remove sharing", exact: true });
const drawer = page => page.getByRole("dialog", { name: "Sharing in use" });

async function confirmRemoval(page) {
  await expect(page.getByRole("alertdialog", { name: "Remove sharing?" })
    .getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.getByRole("button", { name: "Stop sharing", exact: true }).click();
}

async function capture(page, testInfo, name) {
  await testInfo.attach(name, { body: await page.screenshot({ animations: "disabled" }), contentType: "image/png" });
}

fixtureAssets("U20-N20 keeps the Sharing context, focuses the drawer and never resubmits on exit or reload", async ({ page }, testInfo) => {
  const writes = [];
  await page.exposeFunction("observeUnshare", (vpc, peer) => {
    writes.push([vpc, peer]);
    return { status: 409, code: "RESOURCE_IN_USE" };
  });
  await openSharing(page, "train-net");
  const trigger = remove(page);
  await trigger.focus();
  await page.keyboard.press("Enter");
  expect(writes).toEqual([]);
  await confirmRemoval(page);

  const dialog = drawer(page);
  const heading = dialog.getByRole("heading", { name: "Sharing in use" });
  const iconClose = dialog.getByRole("button", { name: "Close sharing in use" });
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  const back = dialog.getByRole("button", { name: "Back to VPC sharing" });
  await expect(heading).toBeFocused();
  await expect(dialog.getByRole("alert")).toContainText("Peer project still uses this network");
  await expect(dialog).toHaveAccessibleDescription(/must move or remove its Orbs/);
  const relationship = dialog.getByRole("group", { name: "Workloads using the shared VPC" });
  await expect(relationship).toContainText("train-net");
  await expect(relationship).toContainText("course-sen201");
  await expect(relationship).toContainText("3 attached Orbs");
  await expect(dialog.getByRole("button")).toHaveCount(3);
  await expect(dialog.getByText("Stop sharing VPC", { exact: true })).toBeVisible();
  expect(await dialog.boundingBox()).toEqual({ x: 920, y: 48, width: 520, height: 852 });

  // Check the rendered face after the export's font has loaded.
  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: "dialog h2" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts).toEqual(expect.arrayContaining([expect.objectContaining({ familyName: expect.stringMatching(/^Inter/), isCustomFont: true })]));
  await capture(page, testInfo, "U20-N20 light 1440");

  for (const control of [iconClose, close, back]) {
    await page.keyboard.press("Tab");
    await expect(control).toBeFocused();
  }

  const background = () => dialog.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
  const light = await background();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(background).not.toBe(light);
  await capture(page, testInfo, "U20-N20 dark 1440");

  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 640 });
    const bounds = await dialog.boundingBox();
    expect(bounds.x + bounds.width).toBe(width);
    if (width < 768) expect(bounds).toEqual({ x: 0, y: 0, width, height: 640 });
    expect(await dialog.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(bounds.width);
    await expect(back).toBeInViewport();
    if (width === 320) await capture(page, testInfo, "U20-N20 dark 320");
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await page.reload();
  await expect(page.getByRole("link", { name: "Sharing", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(trigger).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(writes).toEqual([["0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b20", "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b21"]]);
});

fixtureAssets("U20-N20 follows alternate data and the owner's permission and outcome", async ({ page }) => {
  const outcomes = [{ status: 409, code: "RESOURCE_IN_USE" }, { status: 403 }, { status: 204 }];
  const writes = [];
  await page.exposeFunction("observeUnshare", (vpc, peer) => {
    writes.push([vpc, peer]);
    return outcomes.shift();
  });
  await openSharing(page, "edge-cache", "?alternate&viewer");
  await expect(page.getByText("research-systems-consumer-west")).toBeVisible();
  await expect(remove(page)).toHaveCount(0);
  expect(writes).toHaveLength(0);

  await openSharing(page, "edge-cache", "?alternate");
  await remove(page).click();
  await confirmRemoval(page);
  await expect(drawer(page).getByText("1 attached Orb", { exact: true })).toBeVisible();
  await expect(drawer(page).getByRole("group")).toContainText("research-systems-consumer-west");
  await drawer(page).getByRole("button", { name: "Back to VPC sharing" }).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(remove(page)).toBeFocused();
  expect(writes).toHaveLength(1);

  await remove(page).click();
  await confirmRemoval(page);
  await expect(page.getByRole("alert")).toHaveText("You no longer have access to remove sharing.");
  await expect(drawer(page)).toHaveCount(0);
  await expect(remove(page)).toHaveCount(0);
  expect(writes).toHaveLength(2);

  await openSharing(page, "edge-cache", "?alternate");
  await remove(page).click();
  await confirmRemoval(page);
  await expect(page.getByRole("heading", { name: "Shared with (0)" })).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);
  expect(writes).toHaveLength(3);
});
