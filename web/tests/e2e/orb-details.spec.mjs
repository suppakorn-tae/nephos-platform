import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../../", import.meta.url));
const path = "/test-c12/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(join(web, "out/index.html"), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [join(web, "tests/fixtures/orb-details.tsx")],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c12",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

async function open(page, query = "", name = "dev-1") {
  const actions = [];
  const requests = [];
  await page.exposeFunction("c12Intent", (action, input) => actions.push([action, input]));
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
      <title>C12 Orb details fixture</title>${assets.styles}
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

for (const [theme, width, colorScheme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320", 320, "light"]]) {
  test(`C12 opens from C1 and renders the details shell (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { actions, requests, entry } = await open(page);
    const heading = page.getByRole("heading", { name: "dev-1", exact: true });
    await expect(heading).toBeFocused();
    const screen = page.getByRole("region", { name: "dev-1", exact: true });
    await expect(screen).toContainText("Hostname dev-1");
    await expect(screen).toContainText("Running");
    for (const name of ["Rename", "Connect", "Stop", "Restart", "More actions for dev-1", "Edit labels", "Copy SSH command", "Turn on"]) {
      await expect(screen.getByRole("button", { name, exact: true })).toBeEnabled();
    }
    const nav = screen.getByRole("navigation", { name: "Orb views" });
    await expect(nav.getByText("Details")).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("button")).toHaveText(["Observability", "Console", "Disks", "Networking", "Snapshots", "Backups", "Activity"]);
    const facts = screen.getByRole("region", { name: "Details" });
    await expect(facts).toContainText("Ubuntu 24.04");
    await expect(facts).toContainText("n1.medium · 2 vCPU · 4 GiB");
    await expect(facts).toContainText("dev-1-data · 100 GiB");
    await expect(facts).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const connect = screen.getByRole("region", { name: "Connect" });
    await expect(connect).toContainText("ssh ubuntu@10.10.40.121");
    const boxes = await Promise.all([facts, connect, screen.getByRole("region", { name: "CPU utilization" }),
      screen.getByRole("region", { name: "Memory used" })].map(locator => locator.boundingBox()));
    for (const [first, second] of [[boxes[0], boxes[1]], [boxes[2], boxes[3]]]) {
      if (width === 320) {
        expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
        expect(second.x).toBe(first.x);
      } else {
        expect(second.x).toBeGreaterThanOrEqual(first.x + first.width);
        expect(second.y).toBe(first.y);
      }
    }
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    if (env.C12_EVIDENCE) {
      await mkdir(env.C12_EVIDENCE, { recursive: true });
      await page.evaluate(() => globalThis.document.fonts.ready);
      const devtools = await page.context().newCDPSession(page);
      await devtools.send("DOM.enable");
      await devtools.send("CSS.enable");
      const { root } = await devtools.send("DOM.getDocument");
      for (const [selector, family] of [[".orb-details-command code", "IBM Plex Mono"], [".orb-details h1", "Inter"]]) {
        const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
      }
      await page.screenshot({ path: join(env.C12_EVIDENCE, `C12-${theme}.png`), fullPage: true });
    }

    await page.keyboard.press("Tab");
    const rename = screen.getByRole("button", { name: "Rename" });
    await expect(rename).toBeFocused();
    await page.keyboard.press("Enter");
    await screen.getByRole("button", { name: "Edit labels" }).press("Enter");
    await nav.getByRole("button", { name: "Console" }).press("Enter");
    await screen.getByRole("button", { name: "Turn on" }).press("Enter");
    await page.reload();
    await expect(heading).toBeFocused();
    await screen.getByRole("navigation", { name: "Breadcrumb" }).getByRole("button", { name: "Orbs" }).press("Enter");
    await expect(entry).toBeFocused();
    const target = { project: "project-ml", orb: "orb-dev" };
    await expect.poll(() => actions).toEqual([
      ["getOrb", target],
      ["open-rename", { target, ifMatch: '"dev-1-v3"', field: "name" }],
      ["open-edit-labels", { target, ifMatch: '"dev-1-v3"', field: "labels" }],
      ["console", target],
      ["open-backup-policy", target],
      ["back", { project: "project-ml" }],
    ]);
    expect(requests).toEqual([]);
  });
}

test("C12 reflects a different Orb, metric results and viewer permissions", async ({ page }) => {
  const { actions, requests } = await open(page, "?viewer", "edge-cache");
  const screen = page.getByRole("region", { name: "edge-cache", exact: true });
  await expect(screen.getByRole("heading", { name: "edge-cache" })).toBeFocused();
  for (const copy of ["Hostname cache-original", "Stopped", "Alpine 3.22", "4 vCPU · 8 GiB", "forge-9", "env: staging",
    "SSH command unavailable.", "No samples in this range.", "Metrics unavailable."]) {
    await expect(screen).toContainText(copy);
  }
  await expect(screen.getByRole("region", { name: "Backups" })).toContainText("On");
  await expect(screen.getByRole("img", { name: "edge-cache, latest sample 73 %" })).toBeVisible();
  for (const name of ["Rename", "Start"]) await expect(screen.getByRole("button", { name, exact: true })).toBeDisabled();
  for (const name of ["Stop", "Restart", "Edit labels", "Turn on", "Copy SSH command"]) {
    await expect(screen.getByRole("button", { name, exact: true })).toHaveCount(0);
  }
  await screen.getByRole("button", { name: "More actions for edge-cache" }).press("Enter");
  await expect(page.getByRole("menuitem", { name: "Resize" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect.poll(() => actions).toEqual([["getOrb", { project: "project-edge", orb: "orb-edge" }]]);
  expect(requests).toEqual([]);
});

test("C12 reports lost access and allows a keyboard exit", async ({ page }) => {
  const { entry, requests } = await open(page, "?denied");
  await expect(page.getByRole("heading", { name: "Orb unavailable" })).toBeFocused();
  await expect(page.getByRole("alert")).toContainText("You no longer have access to this Orb.");
  await expect(page.getByRole("navigation", { name: "Orb views" })).toHaveCount(0);
  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("button", { name: "Orbs" }).press("Enter");
  await expect(entry).toBeFocused();
  expect(requests).toEqual([]);
});

test("C12 shows the stale update response and the request ID", async ({ page }) => {
  const { actions, requests } = await open(page, "?stale");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Orb details changed. Refresh before trying again.");
  await expect(alert).toContainText("update-conflict-1");
  await expect(page.getByRole("button", { name: "Rename" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Edit labels" })).toHaveCount(0);
  await alert.getByRole("button", { name: "Refresh details" }).press("Enter");
  const target = { project: "project-ml", orb: "orb-dev" };
  await expect.poll(() => actions).toEqual([["getOrb", target], ["refresh", target]]);
  expect(requests).toEqual([]);
});
