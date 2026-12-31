import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-c13/";
const reference = {
  scope: { project: "project-ml", orb: "orb-dev-1" },
  projectName: "ml",
  orbName: "dev-1",
  ssh: { command: "ssh ubuntu@10.10.40.121", addressKind: "pseudo-public", keyNames: ["laptop", "desktop"] },
  details: {
    Image: "Ubuntu 24.04", Size: "n1.medium · 2 vCPU · 4 GiB", Node: "forge-1",
    "Private IP": "10.0.1.21", "Pseudo public IP": "10.10.40.121", "VPC / subnet": "default / default-a",
  },
  canCopy: true,
  canWatchConsole: true,
  canDownload: true,
};
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orb-connect-menu.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c13",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const apiRequests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      apiRequests.push(request.url());
    }
  });
  await page.route("**/test-c13/orb-connect-menu.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.route(url => url.pathname === path, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U28-C13 Connect menu</title>${styles}
      <link rel="stylesheet" href="${path}orb-connect-menu.css"></head>
      <body><div id="fixture"></div>
      <script>globalThis.c13Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}orb-connect-menu.js"></script></body></html>`,
  }));
  await page.goto(path);
  return apiRequests;
}

const actions = page => page.evaluate(() => globalThis.c13Actions);
const connect = page => page.getByRole("button", { name: "Connect", exact: true });
const menu = page => page.getByRole("menu", { name: "Connect", exact: true });
const copy = page => menu(page).getByRole("menuitem", { name: "Copy SSH command" });
const serial = page => menu(page).getByRole("menuitem", { name: "Serial console" });
const download = page => menu(page).getByRole("menuitem", { name: "Download SSH config" });

for (const [capture, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`C13 ${capture} opens from Connect, accepts keyboard actions and restores focus`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    await expect(page.getByRole("heading", { name: /dev-1/ })).toBeVisible();
    await expect(menu(page)).toHaveCount(0);
    expect(await actions(page)).toEqual([]);

    await connect(page).press("Enter");
    await expect(copy(page)).toBeFocused();
    await expect(menu(page).locator("code")).toHaveText(reference.ssh.command);
    await expect(menu(page).getByText("Uses the pseudo public IP. Your keys: laptop, desktop.")).toBeVisible();
    await expect(serial(page)).toBeEnabled();
    await expect(download(page)).toBeEnabled();
    await expect(menu(page)).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await actions(page)).toEqual([["openConnect", reference.scope]]);

    const triggerBox = await connect(page).boundingBox();
    const menuBox = await menu(page).boundingBox();
    expect(menuBox.y - (triggerBox.y + triggerBox.height)).toBeCloseTo(4, 0);
    expect(menuBox.x).toBeGreaterThanOrEqual(12);
    expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(width - 12);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    const copyBox = await copy(page).boundingBox();
    if (width === 320) {
      expect(copyBox.height).toBeGreaterThanOrEqual(44);
    } else {
      expect(menuBox.width).toBeCloseTo(400, 0);
      expect(menuBox.x + menuBox.width).toBeCloseTo(triggerBox.x + triggerBox.width, 0);
    }

    await page.keyboard.press("Escape");
    await expect(menu(page)).toHaveCount(0);
    await expect(connect(page)).toBeFocused();
    await connect(page).click();
    await expect(menu(page)).toBeVisible();
    await page.evaluate(() => globalThis.document.fonts.ready);
    if (capture === "light") {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      for (const [selector, family] of [[".orb-connect-command code", "IBM Plex Mono"], [".orb-connect-title", "Inter Variable"]]) {
        const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toContain(family);
      }
      await cdp.detach();
    }
    const filename = `U28-C13-${capture}.png`;
    await page.screenshot({ path: env.C13_EVIDENCE ? join(env.C13_EVIDENCE, filename) : testInfo.outputPath(filename) });

    await copy(page).click();
    await expect(connect(page)).toBeFocused();
    await connect(page).press("Enter");
    await page.keyboard.press("ArrowDown");
    await expect(serial(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(connect(page)).toBeFocused();
    await connect(page).press("Enter");
    await page.keyboard.press("End");
    await expect(download(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(connect(page)).toBeFocused();
    expect(await actions(page)).toEqual([
      ["openConnect", reference.scope],
      ["openConnect", reference.scope], ["copySshCommand", reference.ssh.command],
      ["openConnect", reference.scope], ["openOrbConsole", reference.scope],
      ["openConnect", reference.scope], ["getOrbSshConfig", reference.scope],
    ]);

    await page.reload();
    await expect(connect(page)).toHaveAttribute("aria-expanded", "false");
    await expect(menu(page)).toHaveCount(0);
    expect(await actions(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C13 reflects a different target, SSH data and permitted actions", async ({ page }) => {
  const viewer = {
    ...reference,
    scope: { project: "project-recovery", orb: "orb-archive" },
    projectName: "Recovery",
    orbName: "archive",
    ssh: { command: "ssh -p 2202 admin@192.0.2.8", addressKind: "private", keyNames: ["workstation"] },
    canCopy: false,
    canWatchConsole: false,
  };
  const requests = await mount(page, viewer);
  await connect(page).press("ArrowDown");
  await expect(download(page)).toBeFocused();
  await expect(copy(page)).toBeDisabled();
  await expect(serial(page)).toBeDisabled();
  await expect(menu(page).locator("code")).toHaveText(viewer.ssh.command);
  await expect(menu(page).getByText("Uses the private IP. Your keys: workstation.")).toBeVisible();
  await expect(menu(page).getByText("Console access unavailable.")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(menu(page)).toHaveCount(0);
  expect(await actions(page)).toEqual([["openConnect", viewer.scope], ["getOrbSshConfig", viewer.scope]]);
  expect(requests).toEqual([]);
});

test("C13 can show missing SSH details and config without hiding the console", async ({ page }) => {
  await mount(page, { ...reference, ssh: undefined, canDownload: false });
  await connect(page).press("Enter");
  await expect(menu(page).getByText("SSH command unavailable.")).toBeVisible();
  await expect(copy(page)).toHaveCount(0);
  await expect(download(page)).toBeDisabled();
  await expect(serial(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(connect(page)).toBeFocused();
});
