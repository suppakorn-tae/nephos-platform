// Exercises the C30 entry, read-only actions and return path in the shared shell.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../../", import.meta.url));
const path = "/test-c30/";
let assets;

test.use({ timezoneId: "UTC" });

test.beforeAll(async () => {
  const html = await readFile(join(web, "out/index.html"), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [join(web, "tests/fixtures/orb-unknown.tsx")],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c30",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

async function open(page, query = "", name = "db-1") {
  const actions = [];
  const requests = [];
  await page.exposeFunction("c30Intent", (action, input) => actions.push([action, input]));
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path + "fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === path + "fixture.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>C30 Unknown fixture</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css">
      <script defer src="${path}fixture.js"></script></head><body><div id="fixture"></div></body></html>` });
    return route.continue();
  });
  await page.goto(path + query);
  const entry = page.getByRole("button", { name, exact: true });
  await expect(entry).toBeFocused();
  await page.keyboard.press("Enter");
  return { actions, requests, entry };
}

for (const [capture, width, colorScheme] of [["light", 1444, "light"], ["dark", 1444, "dark"], ["320px", 320, "light"]]) {
  test(`C30 opens from the Orb row and follows Flow 5 (${capture})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { actions, requests, entry } = await open(page);
    const screen = page.getByRole("region", { name: "db-1", exact: true });
    const heading = screen.getByRole("heading", { name: "db-1" });
    await expect(heading).toBeFocused();
    await expect(screen.getByText("Unknown", { exact: true })).toBeVisible();
    for (const name of ["Connect", "Stop", "Restart", "Console"]) {
      const control = screen.getByRole("button", { name, exact: true });
      await expect(control).toBeVisible();
      await expect(control).toBeDisabled();
    }
    const nav = screen.getByRole("navigation", { name: "Orb views" });
    await expect(nav.getByText("Details")).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("button")).toHaveText(["Observability", "Console", "Disks", "Networking", "Snapshots", "Backups", "Activity"]);
    await expect(screen.getByRole("status")).toContainText("Nephos can’t reach forge-2.");
    const facts = screen.getByRole("region", { name: "Last known" });
    const activity = screen.getByRole("region", { name: "Activity" });
    await expect(facts).toContainText("14:08");
    await expect(facts).toContainText("forge-2 · not answering");
    await expect(facts).toContainText("10.0.1.12");
    await expect(facts).toContainText("Every 1 day · last");
    await expect(activity.locator("li > span")).toHaveText(["forge-2 stopped answering", "db-1 marked Unknown", "Backup of db-1 finished"]);
    await expect(activity.locator("time").last()).toHaveAttribute("datetime", "2026-12-18T03:12:00Z");
    await expect(facts).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const [left, right] = await Promise.all([facts.boundingBox(), activity.boundingBox()]);
    if (width === 320) {
      expect(right.y).toBeGreaterThanOrEqual(left.y + left.height);
      expect(right.x).toBe(left.x);
    } else {
      expect(right.x).toBeGreaterThanOrEqual(left.x + left.width);
      expect(right.y).toBe(left.y);
    }
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    if (env.C30_EVIDENCE) {
      await mkdir(env.C30_EVIDENCE, { recursive: true });
      await page.evaluate(() => globalThis.document.fonts.ready);
      const devtools = await page.context().newCDPSession(page);
      await devtools.send("DOM.enable");
      await devtools.send("CSS.enable");
      const { root } = await devtools.send("DOM.getDocument");
      for (const [selector, family] of [[".orb-unknown-panels code", "IBM Plex Mono"], [".orb-details h1", "Inter"]]) {
        const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
      }
      await page.screenshot({ path: join(env.C30_EVIDENCE, `C30-${capture}.png`), fullPage: true });
    }

    const more = screen.getByRole("button", { name: "More actions for db-1" });
    await page.keyboard.press("Tab");
    await expect(more).toBeFocused();
    await page.keyboard.press("Enter");
    for (const name of ["Resize", "Delete"]) await expect(page.getByRole("menuitem", { name, exact: true })).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(more).toBeFocused();
    const nodeStatus = screen.getByRole("button", { name: "Node status" });
    await nav.getByRole("button", { name: "Activity" }).focus();
    await page.keyboard.press("Tab");
    await expect(nodeStatus).toBeFocused();
    await page.keyboard.press("Enter");
    await nav.getByRole("button", { name: "Backups" }).press("Enter");
    await page.reload();
    await expect(heading).toBeFocused();
    await screen.getByRole("navigation", { name: "Breadcrumb" }).getByRole("button", { name: "Orbs" }).press("Enter");
    await expect(entry).toBeFocused();
    await expect.poll(() => actions).toEqual([
      ["getOrb", { project: "project-ml", orb: "orb-db" }],
      ["listBackups", { project: "project-ml", workload: "orb-db" }],
      ["node-status", { project: "project-ml", nodeId: "node-2" }],
      ["Backups", { project: "project-ml", orb: "orb-db" }],
      ["back", { project: "project-ml" }],
    ]);
    expect(requests).toEqual([]);
  });
}

test("C30 follows different read data and viewer permissions", async ({ page }) => {
  const { actions, requests } = await open(page, "?viewer", "edge-cache");
  const screen = page.getByRole("region", { name: "edge-cache" });
  const facts = screen.getByRole("region", { name: "Last known" });
  await expect(facts.getByText("Unavailable", { exact: true })).toHaveCount(2);
  await expect(facts).toContainText("Every 2 weeks · last");
  await expect(facts.locator("time")).toHaveAttribute("datetime", "2026-12-14T05:42:00Z");
  await expect(screen.getByRole("status")).toContainText("Nephos can’t reach north-9.");
  await expect(screen.getByRole("region", { name: "Activity" }).locator("li")).toHaveCount(1);
  await expect(screen.getByRole("button", { name: "Node status" })).toHaveCount(0);
  await screen.getByRole("button", { name: "More actions for edge-cache" }).press("Enter");
  await expect(page.getByRole("menuitem", { name: "Copy ID" })).toBeDisabled();
  await expect.poll(() => actions).toEqual([
    ["getOrb", { project: "project-edge", orb: "orb-edge" }],
    ["listBackups", { project: "project-edge", workload: "orb-edge" }],
  ]);
  expect(requests).toEqual([]);
});

test("C30 keeps confirmed observations if backup history fails", async ({ page }) => {
  await open(page, "?history-denied");
  await expect(page.getByRole("region", { name: "Last known" })).toContainText("Backup history unavailable · Request ID backup-denied");
  await expect(page.getByRole("region", { name: "Activity" }).locator("li")).toHaveCount(2);
});

test("C30 does not expose Orb or backup data when the Orb read is denied", async ({ page }) => {
  const { actions, entry } = await open(page, "?denied");
  await expect(page.getByRole("heading", { name: "Orb unavailable" })).toBeFocused();
  await expect(page.getByRole("alert")).toContainText("You no longer have access to this Orb.");
  await expect(page.getByRole("region", { name: "Last known" })).toHaveCount(0);
  await expect.poll(() => actions).toEqual([["getOrb", { project: "project-ml", orb: "orb-db" }]]);
  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("button", { name: "Orbs" }).press("Enter");
  await expect(entry).toBeFocused();
});

test("A fresh running Orb read restores the normal Details controls", async ({ page }) => {
  const { requests } = await open(page, "?recovered");
  const screen = page.getByRole("region", { name: "db-1" });
  await expect(screen.getByText("Running", { exact: true })).toBeVisible();
  await expect(screen.getByRole("button", { name: "Node status" })).toHaveCount(0);
  await expect(screen.getByRole("button", { name: "Restart" })).toBeEnabled();
  expect(requests).toEqual([]);
});
