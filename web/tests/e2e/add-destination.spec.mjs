// Exercises the A78 drawer and its action handoffs over the shared Backups fixture.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/backups.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-a78",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const actions = page => page.evaluate(() => globalThis.a78Actions);

async function mount(page, query = "") {
  const requests = [];
  const errors = [];
  page.on("request", request => {
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || pathname === "/api" || pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/**", route => route.abort());
  await page.route("**/a78-fixture/backups.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.route(url => url.pathname === "/admin/backups/", route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">${styles}
      <link rel="stylesheet" href="/a78-fixture/backups.css">
      <style>
        .app-shell-search input { max-width: 30rem; color: var(--header-text); background: var(--header-control); }
        .app-shell-project > span { display: flex; gap: .5rem; align-items: center; }
        @media (width < 48rem) { .app-shell-search { display: none; } }
      </style></head><body><div id="fixture"></div>
      <script src="/a78-fixture/backups.js"></script></body></html>`,
  }));
  await page.goto(`/admin/backups/${query}`);
  return {
    trigger: button(page.getByRole("main"), "Add destination"),
    drawer: page.getByRole("dialog", { name: "Add destination", exact: true }),
    assertReadOnly: () => {
      expect(requests).toEqual([]);
      expect(errors).toEqual([]);
    },
  };
}

for (const [name, scheme, width, height] of [
  ["desktop-light", "light", 1440, 900], ["desktop-dark", "dark", 1440, 900],
  ["320-light", "light", 320, 720], ["320-dark", "dark", 320, 720],
]) {
  test(`A78 renders the verified reference in ${name}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    const { trigger, drawer, assertReadOnly } = await mount(page, "?add-destination=connected");
    await expect(drawer).toHaveCount(0);
    await trigger.click();
    await expect(drawer.getByRole("heading")).toBeFocused();
    await expect(drawer).toHaveAccessibleDescription("Connect storage for system or Orb backups.");
    await expect(drawer.getByLabel("Name", { exact: true })).toHaveValue("Offsite NAS");
    await expect(drawer.getByRole("combobox", { name: "Type" })).toHaveText("NFSv4");
    await expect(drawer.getByLabel("Server")).toHaveValue("nas-backup.local");
    await expect(drawer.getByLabel("Export path")).toHaveValue("/volume1/nephos");
    const external = drawer.getByRole("checkbox", { name: "This storage is independent of the cluster." });
    await expect(external).toBeChecked();
    await expect(external).toHaveAccessibleDescription("Required for system backups.");
    await expect(drawer.getByRole("status")).toHaveText("Connected");
    await expect(drawer.getByText("3 control nodes verified · 1.8 TiB available")).toBeVisible();
    await expect(button(drawer, "Test connection")).toBeEnabled();

    const submit = button(drawer, "Add destination");
    await expect(submit).toBeEnabled();
    await expect(submit).toBeInViewport({ ratio: 1 });
    const drawerWidth = Math.min(width, 520);
    const top = width === 320 ? 0 : 48;
    expect(await drawer.boundingBox()).toEqual({ x: width - drawerWidth, y: top, width: drawerWidth, height: height - top });
    expect(await drawer.evaluate(node => node.scrollWidth)).toBeLessThanOrEqual(drawerWidth);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    if (width === 1440) {
      for (const [label, expectedY] of [["Name", 186], ["Type", 266], ["Server", 346], ["Export path", 426]]) {
        const control = await drawer.getByLabel(label, { exact: true }).boundingBox();
        expect(Math.abs(control.x - 944)).toBeLessThanOrEqual(2);
        expect(Math.abs(control.y - expectedY)).toBeLessThanOrEqual(4);
        expect(control.height).toBe(32);
      }
    }
    await expect(drawer.getByLabel("Server")).toHaveCSS("font-family", /IBM Plex Mono/);
    await page.evaluate(() => globalThis.document.fonts.ready);
    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".add-destination h2" });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.some(font => font.familyName === "Inter Variable" && font.isCustomFont)).toBe(true);
    } finally {
      await cdp.detach();
    }
    await page.screenshot({ path: testInfo.outputPath(`a78-${name}.png`), animations: "disabled" });
    expect(await actions(page)).toEqual([]);
    assertReadOnly();
  });
}

test("requires a successful probe of the current draft and keeps the draft after rejection", async ({ page }) => {
  const { trigger, drawer, assertReadOnly } = await mount(page);
  await trigger.press("Enter");
  await page.keyboard.press("Tab");
  await expect(button(drawer, "Close add destination")).toBeFocused();
  await page.keyboard.press("Tab");
  const name = drawer.getByLabel("Name", { exact: true });
  await expect(name).toBeFocused();
  const check = button(drawer, "Test connection");
  const submit = button(drawer, "Add destination");
  await expect(check).toBeDisabled();
  await expect(submit).toBeDisabled();
  await name.fill("Secondary vault");
  const server = drawer.getByLabel("Server");
  await server.fill("offline.example");
  await drawer.getByLabel("Export path").fill("/archives/nephos");
  await check.click();
  await expect(drawer.getByRole("alert")).toContainText("server is unreachable");
  await expect(submit).toBeDisabled();
  await server.fill("ready.example");
  await check.click();
  await expect(drawer.getByText("1 control node verified · 64 GiB available")).toBeVisible();
  await expect(submit).toBeEnabled();
  const external = drawer.getByRole("checkbox");
  await external.check();
  await expect(drawer.getByText("Connected", { exact: true })).toHaveCount(0);
  await expect(submit).toBeDisabled();
  await check.click();
  await submit.click();
  await expect(drawer.getByRole("alert")).toHaveText("The mount identity changed. Test the connection again.");
  await expect(name).toHaveValue("Secondary vault");
  await expect(server).toHaveValue("ready.example");
  await expect(submit).toBeDisabled();

  const candidate = { name: "Secondary vault", kind: "nfs4", source: "ready.example:/archives/nephos", external: false };
  expect(await actions(page)).toEqual([
    { operation: "testBackupDestination", candidate: { ...candidate, source: "offline.example:/archives/nephos" } },
    { operation: "testBackupDestination", candidate },
    { operation: "testBackupDestination", candidate: { ...candidate, external: true } },
    { operation: "createBackupDestination", candidate: { ...candidate, external: true, mount_identity: "verified-mount" } },
  ]);
  assertReadOnly();
});

test("switches target fields, preserves input and reports a pending probe", async ({ page }) => {
  const { trigger, drawer, assertReadOnly } = await mount(page, "?add-destination=pending");
  await trigger.click();
  const type = drawer.getByRole("combobox", { name: "Type" });
  const select = async option => {
    await type.click();
    await page.getByRole("option", { name: option, exact: true }).click();
  };
  await drawer.getByLabel("Name", { exact: true }).fill("Mounted archive");
  await select("SMB3");
  await drawer.getByLabel("Server").fill("smb.example");
  await drawer.getByLabel("Share").fill("archives");
  await drawer.getByLabel("Username").fill("fixture-user");
  await expect(drawer.getByLabel("Password")).toHaveAttribute("type", "password");
  await drawer.getByLabel("Password").fill("example-only");
  await select("USB");
  await expect(drawer.getByLabel("Host ID")).toBeVisible();
  await expect(drawer.getByLabel("Filesystem UUID")).toBeVisible();
  await expect(drawer.getByLabel("Password")).toHaveCount(0);
  await select("SMB3");
  await expect(drawer.getByLabel("Share")).toHaveValue("archives");
  await select("Path");
  await drawer.getByLabel("Mount path", { exact: true }).fill("/mnt/archive");
  await drawer.getByLabel("Expected mount identity").fill("existing-mount");
  await button(drawer, "Test connection").click();
  await expect(button(drawer, "Testing…")).toHaveAttribute("aria-busy", "true");
  await expect(button(drawer, "Add destination")).toBeDisabled();
  expect(await actions(page)).toEqual([{
    operation: "testBackupDestination",
    candidate: { name: "Mounted archive", kind: "path", external: false, source: "/mnt/archive", mount_identity: "existing-mount" },
  }]);
  assertReadOnly();
});

test("restores the Add destination trigger and preserves the A70 and A71 handoffs", async ({ page }) => {
  const { trigger, drawer, assertReadOnly } = await mount(page, "?database-copy=running&folder-full=measured");
  for (const label of ["Cancel", "Close add destination", null]) {
    await trigger.press("Enter");
    await expect(drawer).toBeVisible();
    if (label) await button(drawer, label).click();
    else await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
  const copyTrigger = button(page, "Copy database now");
  await copyTrigger.press("Enter");
  const copy = page.getByRole("dialog", { name: "Database copy" });
  await expect(copy.getByText("Create a consistent database copy")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(copy).toHaveCount(0);
  await expect(copyTrigger).toBeFocused();
  await button(page, "web-1").press("Enter");
  const full = page.getByRole("dialog", { name: "Backup folder full" });
  await expect(full.getByText("2 of 2 TiB used")).toBeVisible();
  await button(full, "Manage destinations").click();
  await expect(full).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Backup destinations" })).toBeFocused();
  expect(await actions(page)).toEqual([]);
  await page.reload();
  await expect(trigger).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await actions(page)).toEqual([]);
  assertReadOnly();
});

test("omits the entry action for read-only inventory", async ({ page }) => {
  const { trigger, drawer, assertReadOnly } = await mount(page, "?alternate=1");
  await expect(page.getByRole("row", { name: /Offsite vault/ })).toBeVisible();
  await expect(trigger).toHaveCount(0);
  await expect(drawer).toHaveCount(0);
  expect(await actions(page)).toEqual([]);
  assertReadOnly();
});
