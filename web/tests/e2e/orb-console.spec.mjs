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
const warning = page => panel(page).locator(".orb-console-image-warning");
const customImageWarning = "This custom image controls console login. Use the image's local credentials or connect over SSH.";
const bootMessages = "Boot messages remain visible even if the image has no local login configured.";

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

async function verifyConsoleFonts(page) {
  await page.evaluate(() => globalThis.document.fonts.ready);
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root } = await session.send("DOM.getDocument");
    const samples = [[".orb-console-info > span:nth-child(2)", "Inter"], [".orb-console-output", "IBM Plex Mono"]];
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

test("C20 opens via Connect, shows a scoped failure, and gates guest actions for a viewer", async ({ page }) => {
  const events = [];
  await page.exposeFunction("observeConsole", event => events.push(event));
  await load(page, "?image=custom&ssh=password&viewer&failure");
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

for (const [screen, image, width, height, scheme, capture] of [
  ["C19", "managed", 1440, 900, "light", true],
  ["C19", "managed", 1440, 900, "dark", true],
  ["C19", "managed", 320, 800, "light", true],
  ["C19", "managed", 390, 844, "dark"],
  ["C19", "managed", 768, 900, "light"],
  ["C19", "managed", 1024, 900, "dark"],
  ["C20", "custom", 1440, 900, "light", true],
  ["C20", "custom", 1440, 900, "dark", true],
  ["C20", "custom", 320, 800, "light", true],
  ["C20", "custom", 390, 844, "dark"],
]) {
  test(`${screen} keeps the toolbar and terminal within the page at ${width}px in ${scheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await load(page, `?image=${image}&ssh=keys`);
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
    await expect(panel(page).locator(".orb-console-help")).toBeVisible();
    expect(outputBox.x).toBe(toolbarBox.x);
    expect(outputBox.width).toBe(toolbarBox.width);
    expect(outputBox.y - toolbarBox.y - toolbarBox.height).toBe(8);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    expect(await toolbar.evaluate(element => {
      const channels = globalThis.getComputedStyle(element).backgroundColor.match(/\d+/g)?.slice(0, 3).map(Number);
      return channels?.every(channel => channel < 128);
    })).toBe(scheme === "dark");
    if (image === "custom") {
      await expect(warning(page)).toHaveAttribute("data-tone", "warning");
      const bottomLine = panel(page).getByText(bootMessages, { exact: true });
      await expect(bottomLine).toBeVisible();
      const bannerBox = await warning(page).boundingBox();
      const bottomBox = await bottomLine.boundingBox();
      expect(bannerBox.x).toBe(toolbarBox.x);
      expect(bannerBox.width).toBe(toolbarBox.width);
      expect(toolbarBox.y - bannerBox.y - bannerBox.height).toBe(12);
      expect(bottomBox.y).toBeGreaterThanOrEqual(outputBox.y + outputBox.height + 8);
      if (width === 1440) expect(Math.abs(bannerBox.y - 185)).toBeLessThanOrEqual(6);
    }
    if (width === 1440) {
      expect(outputBox.x).toBe(80);
      expect(outputBox.width).toBe(1336);
      if (image === "custom") {
        expect(Math.abs(outputBox.y - 282)).toBeLessThanOrEqual(8);
        expect(outputBox.height).toBe(520);
      } else {
        expect(Math.abs(toolbarBox.y - 185)).toBeLessThanOrEqual(6);
        expect(Math.abs(outputBox.y - 233)).toBeLessThanOrEqual(6);
        expect(outputBox.height).toBe(600);
      }
    }
    if (width === 320) {
      expect(await terminal(page).evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
    }

    if (capture) {
      await verifyConsoleFonts(page);
      const directory = env[`U28_${screen}_SCREENSHOTS`];
      if (directory) {
        const filename = `${screen}-${width === 320 ? "320px" : scheme}.png`;
        await mkdir(directory, { recursive: true });
        await entry(page).blur();
        await page.screenshot({ path: join(directory, filename), fullPage: true });
      }
    }
  });
}

for (const [ssh, label, keyCount, hasPassword] of [
  ["keys", "key-only", "1", "false"],
  ["password", "password-only", "0", "true"],
  ["both", "combined", "1", "true"],
]) {
  for (const image of ["managed", "custom"]) {
    const screen = image === "managed" ? "C19" : "C20";
    test(`${screen} relays ${image} guest output with ${label} SSH access`, async ({ page }) => {
      const events = [];
      await page.exposeFunction("observeConsole", event => events.push(event));
      await load(page, `?image=${image}&ssh=${ssh}`);
      await expect(page.getByRole("main")).toHaveAttribute("data-ssh-key-count", keyCount);
      await expect(page.getByRole("main")).toHaveAttribute("data-has-ssh-password", hasPassword);
      await entry(page).press("Enter");
      await expect(control(page, "Send Ctrl+Alt+Del")).toBeEnabled();

      const output = terminal(page);
      if (image === "managed") {
        await expect(output).toContainText("dev-1 login: ubuntu (automatic login)");
        await expect(output).toContainText("ubuntu@dev-1:~$");
        await expect(output).not.toContainText("Password:");
        await expect(output).toHaveAccessibleDescription(/managed image is configured for automatic serial login/);
        await expect(warning(page)).toHaveCount(0);
        await expect(panel(page)).not.toContainText(bootMessages);
      } else {
        await expect(output).toContainText("edge-proxy boot report");
        await expect(output).toContainText("Reached target multi-user.target.");
        await expect(output).toContainText(/edge-proxy login:$/);
        await expect(output).not.toContainText("automatic login");
        await expect(warning(page).getByRole("status")).toHaveText(customImageWarning);
        await expect(output).toHaveAccessibleDescription(`${customImageWarning} ${bootMessages} Press Ctrl ] to release the keyboard.`);
      }
      await expect(panel(page)).not.toContainText(/sudo passwd|has SSH keys only/);

      for (const name of ["Send Ctrl+Alt+Del", "Copy", "Full screen"]) {
        await page.keyboard.press("Tab");
        await expect(control(page, name)).toBeFocused();
      }
      await page.keyboard.press("Tab");
      await expect(output).toBeFocused();
      const scope = image === "managed"
        ? { project: "project-ml", orb: "orb-dev" }
        : { project: "project-edge", orb: "orb-proxy" };
      await expect.poll(() => events).toEqual([{ action: "openOrbConsole", scope }]);
      await page.keyboard.press("x");
      await page.keyboard.press("Control+BracketRight");
      await expect(output).not.toBeFocused();
      await page.keyboard.press("Tab");
      await expect(control(page, "Send Ctrl+Alt+Del")).toBeFocused();
      await expect.poll(() => events).toEqual([
        { action: "openOrbConsole", scope },
        { action: "key", scope, text: "x" },
      ]);
    });
  }
}

test("Console reports an unknown legacy image policy while relaying boot output", async ({ page }) => {
  await load(page, "?image=legacy&ssh=both");
  await entry(page).press("Enter");
  await expect(terminal(page)).toHaveText("[    1.412907] Run /init as init process");
  await expect(terminal(page)).toHaveAccessibleDescription(/console login policy is unknown/);
  await expect(panel(page)).not.toContainText(/automatic|custom image/);
});

test("C19 creating guests stay read-only while booting", async ({ page }) => {
  const events = [];
  await page.exposeFunction("observeConsole", event => events.push(event));
  await load(page, "?image=managed&ssh=password&creating");
  await entry(page).press("Enter");
  await expect(panel(page).getByText("Read-only")).toBeVisible();
  await expect(control(page, "Send Ctrl+Alt+Del")).toBeDisabled();
  await expect(terminal(page)).toHaveText("[    1.412907] Run /init as init process");
  await terminal(page).press("x");
  await control(page, "Copy").press("Enter");
  const scope = { project: "project-ml", orb: "orb-dev" };
  await expect.poll(() => events).toEqual([
    { action: "openOrbConsole", scope },
    { action: "copy", scope, text: "[    1.412907] Run /init as init process" },
  ]);
});

test("C20 blocks input after writer lease loss and hides output after access loss", async ({ page }) => {
  const events = [];
  await page.exposeFunction("observeConsole", event => events.push(event));
  await load(page, "?image=custom&ssh=both");
  await entry(page).press("Enter");
  await terminal(page).press("x");
  await page.evaluate(() => globalThis.setConsoleAccess("lease-lost"));
  await expect(panel(page).getByText("Read-only")).toBeVisible();
  await expect(control(page, "Send Ctrl+Alt+Del")).toBeDisabled();
  await terminal(page).press("y");
  await control(page, "Copy").press("Enter");
  const scope = { project: "project-edge", orb: "orb-proxy" };
  await expect.poll(() => events).toEqual([
    { action: "openOrbConsole", scope },
    { action: "key", scope, text: "x" },
    { action: "copy", scope, text: await terminal(page).textContent() },
  ]);
  await page.evaluate(() => globalThis.setConsoleAccess("access-lost"));
  await expect(panel(page).getByRole("alert")).toContainText("Access to this Orb was removed.");
  await expect(terminal(page)).toHaveCount(0);
  await expect(control(page, "Retry")).toHaveCount(0);
});
