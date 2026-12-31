// Checks C19 and C20 in a test host using the shared shell and built dashboard styles.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../../", import.meta.url));
const fixturePath = "/test-c19/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(join(web, "out/index.html"), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [join(web, "tests/fixtures/orb-console.tsx")],
    bundle: true, jsx: "automatic", outdir: "/fixture-c19", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

const entry = page => page.getByRole("button", { name: "Console", exact: true });
const panel = page => page.getByRole("region", { name: "Console", exact: true });
const terminal = page => panel(page).getByRole("region", { name: "Serial console output" });
const control = (page, name) => panel(page).getByRole("button", { name, exact: true });
const warning = page => panel(page).locator(".orb-console-ssh-warning");

async function load(page, query = "") {
  await page.route("**/test-c19/fixture.js", route => route.fulfill({
    contentType: "text/javascript", body: assets.script,
  }));
  await page.route("**/test-c19/fixture.css", route => route.fulfill({
    contentType: "text/css", body: assets.css,
  }));
  await page.route(url => url.pathname === fixturePath, route => route.fulfill({
    contentType: "text/html", body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>C19 Console fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixturePath}fixture.css">
      <script defer src="${fixturePath}fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>`,
  }));
  await page.goto(fixturePath + query);
  await expect(entry(page)).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
}

async function verifyConsoleFonts(page, sshOnly = false) {
  await page.evaluate(() => globalThis.document.fonts.ready);
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root } = await session.send("DOM.getDocument");
    const samples = [[".orb-console-info > span:nth-child(2)", "Inter"], [".orb-console-output", "IBM Plex Mono"]];
    if (sshOnly) samples.push([".orb-console-ssh-warning code:last-of-type", "IBM Plex Mono"]);
    for (const [selector, family] of samples) {
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
    }
  } finally {
    await session.detach();
  }
}

test("C19 opens from the Console tab and delegates scoped controls without replay on reload", async ({ page }) => {
  const events = [];
  const requests = [];
  await page.exposeFunction("observeConsole", event => events.push(event));
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });
  page.on("websocket", socket => requests.push(socket.url()));
  await load(page);
  await entry(page).press("Enter");
  await expect(entry(page)).toBeFocused();
  await expect(entry(page)).toHaveAttribute("aria-current", "page");
  await expect(panel(page).getByRole("status")).toHaveText("Connected");
  await expect(panel(page)).toContainText("Serial console · ttyS0 · 115200");

  const reset = control(page, "Send Ctrl+Alt+Del");
  const copy = control(page, "Copy");
  const fullScreen = control(page, "Full screen");
  const output = await terminal(page).textContent();
  await page.keyboard.press("Tab");
  await expect(reset).toBeFocused();
  await expect(reset).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(copy).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(fullScreen).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(control(page, "Exit full screen")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(terminal(page)).toBeFocused();
  await page.keyboard.press("x");
  await page.keyboard.press("Control+BracketRight");
  await expect(terminal(page)).not.toBeFocused();
  await page.keyboard.press("Tab");
  await expect(reset).toBeFocused();

  const scope = { project: "project-ml", orb: "orb-dev" };
  const expectedEvents = [
    { action: "openOrbConsole", scope },
    { action: "ctrl_alt_del", scope },
    { action: "copy", scope, text: output },
    { action: "full-screen", scope, text: "Console" },
    { action: "key", scope, text: "x" },
  ];
  await expect.poll(() => events).toEqual(expectedEvents);
  await page.reload();
  await expect(terminal(page)).toHaveText(output);
  const details = page.getByRole("button", { name: "Details", exact: true });
  await details.press("Enter");
  await expect(details).toBeFocused();
  await expect(panel(page)).toHaveCount(0);
  expect(events).toEqual(expectedEvents);
  expect(requests).toEqual([]);
});

test("C19 opens via Connect, shows a scoped failure, and gates guest actions for a watcher", async ({ page }) => {
  const events = [];
  await page.exposeFunction("observeConsole", event => events.push(event));
  await load(page, "?alternate&failure");
  await page.getByRole("button", { name: "Connect" }).press("Enter");
  await page.getByRole("menuitem", { name: "Serial console" }).press("Enter");
  await expect(page.getByRole("button", { name: "Connect" })).toBeFocused();
  await expect(panel(page).getByRole("alert")).toContainText("The node disconnected.");
  await expect(panel(page).getByRole("alert")).toContainText("c19-fixture");
  await expect(terminal(page)).toHaveCount(0);
  await control(page, "Retry").press("Enter");
  await expect(panel(page)).toContainText("Serial console · ttyAMA1 · 9600");
  await expect(panel(page).getByText("Read-only")).toBeVisible();
  await expect(terminal(page)).toContainText("edge-proxy boot report");
  await expect(control(page, "Send Ctrl+Alt+Del")).toBeDisabled();
  await expect(control(page, "Full screen")).toBeEnabled();
  await terminal(page).press("x");
  await terminal(page).press("Control+Alt+Delete");
  await control(page, "Copy").press("Enter");

  const scope = { project: "project-edge", orb: "orb-proxy" };
  const output = await terminal(page).textContent();
  await expect.poll(() => events).toEqual([
    { action: "openOrbConsole", scope },
    { action: "retry", scope },
    { action: "copy", scope, text: output },
  ]);
});

for (const [width, height, scheme, filename] of [
  [1440, 900, "light", "C19-light.png"],
  [1440, 900, "dark", "C19-dark.png"],
  [320, 800, "light", "C19-320px.png"],
  [390, 844, "dark"],
  [768, 900, "light"],
  [1024, 900, "dark"],
]) {
  test(`C19 keeps the toolbar and terminal within the page at ${width}px in ${scheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await load(page);
    await entry(page).press("Enter");
    for (const name of ["Send Ctrl+Alt+Del", "Copy", "Full screen"]) {
      await expect(control(page, name)).toBeVisible();
      const button = await control(page, name).boundingBox();
      expect(button.x + button.width).toBeLessThanOrEqual(width);
      if (width < 768) expect(button.height).toBeGreaterThanOrEqual(44);
    }
    const toolbar = page.locator(".orb-console-toolbar");
    const toolbarBox = await toolbar.boundingBox();
    const outputBox = await terminal(page).boundingBox();
    expect(outputBox.x).toBe(toolbarBox.x);
    expect(outputBox.width).toBe(toolbarBox.width);
    expect(outputBox.y - toolbarBox.y - toolbarBox.height).toBe(8);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    expect(await toolbar.evaluate(element => {
      const channels = globalThis.getComputedStyle(element).backgroundColor.match(/\d+/g)?.slice(0, 3).map(Number);
      return channels?.every(channel => channel < 128);
    })).toBe(scheme === "dark");
    if (width === 1440) {
      expect(outputBox.x).toBe(80);
      expect(outputBox.width).toBe(1336);
      expect(Math.abs(toolbarBox.y - 185)).toBeLessThanOrEqual(6);
      expect(Math.abs(outputBox.y - 233)).toBeLessThanOrEqual(6);
      expect(outputBox.height).toBe(600);
    }
    if (width === 320) {
      expect(await terminal(page).evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
    }

    if (filename) {
      await verifyConsoleFonts(page);
      if (env.U28_C19_SCREENSHOTS) {
        await mkdir(env.U28_C19_SCREENSHOTS, { recursive: true });
        await entry(page).blur();
        await page.screenshot({ path: join(env.U28_C19_SCREENSHOTS, filename), fullPage: true });
      }
    }
  });
}

test("C20 opens from Connect, hands off to SSH by keyboard and returns to Details", async ({ page }) => {
  const events = [];
  const requests = [];
  await page.exposeFunction("observeConsole", event => events.push(event));
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });
  page.on("websocket", socket => requests.push(socket.url()));
  await load(page, "?ssh-only");

  const connect = page.getByRole("button", { name: "Connect" });
  await connect.press("Enter");
  await page.getByRole("menuitem", { name: "Serial console" }).press("Enter");
  await expect(connect).toBeFocused();
  await expect(entry(page)).toHaveAttribute("aria-current", "page");
  await expect(warning(page)).toContainText("dev-2 has SSH keys only");
  await expect(warning(page)).toContainText("a password for ubuntu over SSH");
  await expect(warning(page).getByText("sudo passwd ubuntu", { exact: true })).toBeVisible();
  await expect(terminal(page)).toContainText("dev-2 login:");
  await expect(terminal(page)).toHaveAccessibleDescription(/The prompt comes from the guest inside dev-2/);

  await entry(page).focus();
  await page.keyboard.press("Tab");
  const ssh = control(page, "Use SSH");
  await expect(ssh).toBeFocused();
  await expect(ssh).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(control(page, "Send Ctrl+Alt+Del")).toBeFocused();
  await expect(control(page, "Copy")).toBeEnabled();
  await expect(control(page, "Full screen")).toBeEnabled();

  const scope = { project: "project-ml", orb: "orb-dev-2" };
  const expected = [{ action: "openOrbConsole", scope }, { action: "open-ssh", scope }];
  await expect.poll(() => events).toEqual(expected);
  await page.reload();
  await expect(warning(page)).toBeVisible();
  const details = page.getByRole("button", { name: "Details", exact: true });
  await details.press("Enter");
  await expect(details).toBeFocused();
  await expect(panel(page)).toHaveCount(0);
  expect(events).toEqual(expected);
  expect(requests).toEqual([]);
});

test("C20 uses the observed connection, guest and permissions", async ({ page }) => {
  const events = [];
  await page.exposeFunction("observeConsole", event => events.push(event));
  await load(page, "?ssh-only&alternate&failure");
  await entry(page).press("Enter");
  await expect(panel(page).getByRole("alert")).toContainText("The node disconnected.");
  await expect(warning(page)).toHaveCount(0);
  await expect(terminal(page)).toHaveCount(0);
  await control(page, "Retry").press("Enter");

  await expect(warning(page)).toContainText("edge-proxy has SSH keys only");
  await expect(warning(page)).toContainText("a password for operator over SSH");
  await expect(control(page, "Use SSH")).toHaveCount(0);
  await expect(control(page, "Send Ctrl+Alt+Del")).toBeDisabled();
  await expect(panel(page)).toContainText("Serial console · ttyAMA1 · 9600");
  await expect(panel(page).getByText("Read-only")).toBeVisible();
  await expect(terminal(page)).toContainText("edge-proxy boot report");
  await terminal(page).press("x");
  await terminal(page).press("Control+Alt+Delete");
  await control(page, "Copy").press("Enter");
  const scope = { project: "project-edge", orb: "orb-proxy" };
  await expect.poll(() => events).toEqual([
    { action: "openOrbConsole", scope },
    { action: "retry", scope },
    { action: "copy", scope, text: await terminal(page).textContent() },
  ]);

  await page.goto(fixturePath + "?ssh-only&has-password&tab=console");
  await expect(terminal(page)).toBeVisible();
  await expect(warning(page)).toHaveCount(0);
  await expect(terminal(page)).toHaveAccessibleDescription(/^No graphical console/);
});

for (const [width, height, scheme, filename] of [
  [1440, 900, "light", "C20-light.png"],
  [1440, 900, "dark", "C20-dark.png"],
  [320, 800, "light", "C20-320px.png"],
]) {
  test(`C20 keeps the warning, toolbar and terminal in view at ${width}px in ${scheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await load(page, "?ssh-only");
    await entry(page).press("Enter");
    for (const name of ["Use SSH", "Send Ctrl+Alt+Del", "Copy", "Full screen"]) {
      const button = control(page, name);
      await expect(button).toBeVisible();
      const box = await button.boundingBox();
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      if (width === 320) expect(box.height).toBeGreaterThanOrEqual(44);
    }
    const toolbar = page.locator(".orb-console-toolbar");
    const [bannerBox, toolbarBox, outputBox] = await Promise.all([
      warning(page).boundingBox(), toolbar.boundingBox(), terminal(page).boundingBox(),
    ]);
    expect(bannerBox.x).toBe(outputBox.x);
    expect(bannerBox.width).toBe(outputBox.width);
    expect(toolbarBox.x).toBe(outputBox.x);
    expect(toolbarBox.width).toBe(outputBox.width);
    expect(toolbarBox.y - bannerBox.y - bannerBox.height).toBe(12);
    expect(outputBox.y - toolbarBox.y - toolbarBox.height).toBe(8);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    expect(await warning(page).evaluate(element => {
      const channels = globalThis.getComputedStyle(element).backgroundColor.match(/\d+/g)?.slice(0, 3).map(Number);
      return channels?.every(channel => channel < 128);
    })).toBe(scheme === "dark");

    if (width === 1440) {
      // C20's desktop reference places the warning above the toolbar at the same left gutter.
      expect(outputBox.x).toBe(80);
      expect(outputBox.width).toBe(1336);
      expect(Math.abs(bannerBox.y - 184)).toBeLessThanOrEqual(6);
      expect(Math.abs(outputBox.y - 282)).toBeLessThanOrEqual(8);
      expect(outputBox.height).toBe(520);
    } else {
      expect(await terminal(page).evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
    }

    await verifyConsoleFonts(page, true);
    if (env.U28_C20_SCREENSHOTS) {
      await mkdir(env.U28_C20_SCREENSHOTS, { recursive: true });
      await entry(page).blur();
      await page.screenshot({ path: join(env.U28_C20_SCREENSHOTS, filename), fullPage: true });
    }
  });
}
