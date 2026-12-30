// Exercises U21-N23 from the group detail using the production dashboard styles.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const fixturePath = "/test-n23/";
let assets;

test.beforeAll(async () => {
  const exported = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = exported.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles, "the dashboard export links its compiled styles").toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/rename-security-group.tsx", import.meta.url))],
    outdir: "test-n23", bundle: true, jsx: "automatic", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.route("**/test-n23/fixture.js", route => route.fulfill({
    contentType: "text/javascript", body: assets.js,
  }));
  await page.route("**/test-n23/fixture.css", route => route.fulfill({
    contentType: "text/css", body: assets.css,
  }));
  await page.route(url => url.pathname === fixturePath, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U21-N23 fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixturePath}fixture.css">
      <script defer src="${fixturePath}fixture.js"></script></head>
      <body><div id="fixture"></div></body></html>`,
  }));
});

const entry = page => page.getByRole("button", { name: "More", exact: true });
const drawer = page => page.getByRole("dialog", { name: "Rename security group" });
const nameField = page => drawer(page).getByRole("textbox", { name: "New name" });
const submit = page => drawer(page).locator("button[type=submit]");
const cancel = page => drawer(page).getByRole("button", { name: "Cancel", exact: true });
const close = page => drawer(page).getByRole("button", { name: "Close rename security group" });

async function open(page) {
  await entry(page).press("Enter");
  const rename = page.getByRole("menuitem", { name: "Rename", exact: true });
  await expect(rename).toBeFocused();
  await rename.press("Enter");
  await expect(drawer(page)).toBeVisible();
  await expect(nameField(page)).toBeFocused();
}

test("U21-N23 selects the current name, restores focus on exit and never submits on reload", async ({ page }) => {
  const writes = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) writes.push(request.url());
  });
  await page.exposeFunction("observeRenameSecurityGroup", intent => { writes.push(intent); return {}; });
  await page.goto(fixturePath);
  await open(page);
  await expect(drawer(page)).toContainText("Networking / Save name");
  await expect(drawer(page)).toContainText("Existing assignments and rules stay with this group.");
  await expect(drawer(page).getByText("web", { exact: true })).toBeVisible();
  await expect(drawer(page).getByText("default", { exact: true })).toBeVisible();
  await expect(nameField(page)).toHaveValue("web");
  expect(await nameField(page).evaluate(el => [el.selectionStart, el.selectionEnd])).toEqual([0, 3]);
  await expect(submit(page)).toBeDisabled();
  await nameField(page).press("Enter");
  await expect(drawer(page)).toBeVisible();

  await page.keyboard.press("Tab");
  await expect(cancel(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(submit(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toBeFocused();

  for (const dismiss of [cancel, close]) {
    await open(page);
    await nameField(page).fill("unsaved");
    await dismiss(page).click();
    await expect(drawer(page)).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
  }

  await open(page);
  await expect(nameField(page)).toHaveValue("web");
  await nameField(page).fill("discard-on-reload");
  await page.reload();
  await expect(entry(page)).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "web", exact: true })).toBeVisible();
  expect(writes).toEqual([]);
});

test("U21-N23 retains the draft on a stale response and submits the refreshed ETag on explicit retry", async ({ page }) => {
  const writes = [];
  let finish;
  const message = "This group changed. Review the current name and save again.";
  const stale = new Promise(resolve => {
    finish = () => resolve({ failure: [message], latest: { name: "archive-current", etag: '"revision-13"' } });
  });
  await page.exposeFunction("observeRenameSecurityGroup", intent => {
    writes.push(intent);
    return writes.length === 1 ? stale : {};
  });
  await page.goto(fixturePath + "?alternate");
  await open(page);
  await expect(nameField(page)).toHaveValue("archive-ingress");
  await expect(drawer(page).getByText("backup-net", { exact: true })).toBeVisible();
  await nameField(page).fill("archive-sync");
  const intent = { projectId: "project-lab", groupId: "sg-archive", ifMatch: '"revision-12"', patch: { name: "archive-sync" } };
  await nameField(page).press("Enter");
  await expect(submit(page)).toHaveAttribute("aria-busy", "true");
  await expect(nameField(page)).not.toBeEditable();
  await nameField(page).press("Enter");
  await expect.poll(() => writes).toEqual([intent]);
  finish();

  await expect(drawer(page).getByRole("alert")).toHaveText(message);
  await expect(drawer(page).getByText("archive-current", { exact: true })).toBeVisible();
  await expect(nameField(page)).toHaveValue("archive-sync");
  await expect(nameField(page)).toBeFocused();
  await expect(nameField(page)).toBeEditable();
  expect(writes).toEqual([intent]);

  await submit(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "archive-sync", exact: true })).toBeVisible();
  await expect(entry(page)).toBeFocused();
  expect(writes).toEqual([intent, { ...intent, ifMatch: '"revision-13"' }]);
});

test("U21-N23 hides entry for viewers and blocks a retry if permission changes", async ({ page }) => {
  const writes = [];
  const message = "Your access changed. You can no longer rename this group.";
  await page.exposeFunction("observeRenameSecurityGroup", intent => {
    writes.push(intent);
    return { failure: [message], canRename: false };
  });
  await page.goto(fixturePath + "?alternate&viewer");
  await expect(page.getByRole("heading", { name: "archive-ingress" })).toBeVisible();
  await expect(entry(page)).toHaveCount(0);

  await page.goto(fixturePath + "?alternate");
  await open(page);
  await nameField(page).fill("archive-sync");
  await submit(page).click();
  await expect(drawer(page).getByRole("alert")).toHaveText(message);
  await expect(nameField(page)).not.toBeEditable();
  await expect(submit(page)).toBeDisabled();
  await nameField(page).press("Enter");
  await cancel(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toHaveCount(0);
  expect(writes).toHaveLength(1);
});

test("U21-N23 follows the reference drawer grid in both themes and fits at 320px", async ({ page }, testInfo) => {
  const capture = filename => page.screenshot({
    path: join(process.env.N23_EVIDENCE_DIR ?? testInfo.outputDir, filename),
  });
  await page.goto(fixturePath);
  await open(page);
  await nameField(page).fill("web-services");
  await page.evaluate(() => globalThis.document.fonts.ready);

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  for (const [selector, familyName] of [
    [".rename-security-group-drawer h2", "Inter Variable"],
    [".n21-panel code", "IBM Plex Mono"],
  ]) {
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts).toEqual([expect.objectContaining({ familyName, isCustomFont: true })]);
  }
  await cdp.detach();

  for (const scheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await expect(drawer(page)).toHaveCSS("background-color", scheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await expect(submit(page)).toBeEnabled();
    expect(await drawer(page).boundingBox()).toEqual({ x: 920, y: 48, width: 520, height: 852 });
    const field = await nameField(page).boundingBox();
    const save = await submit(page).boundingBox();
    expect(field).toMatchObject({ x: 945, width: 471, height: 32 });
    expect(Math.abs(field.y - 216)).toBeLessThanOrEqual(6);
    expect(save.x + save.width).toBe(1416);
    expect(save.y + save.height).toBe(886);
    await capture(`N23-${scheme}.png`);
  }

  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await drawer(page).boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 640 });
  expect(await drawer(page).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(nameField(page)).toHaveCSS("height", "44px");
  await expect(submit(page)).toHaveCSS("height", "44px");
  await expect(cancel(page)).toBeInViewport();
  await expect(submit(page)).toBeInViewport();
  await nameField(page).press("Tab");
  await expect(cancel(page)).toBeFocused();
  await capture("N23-320.png");
});
