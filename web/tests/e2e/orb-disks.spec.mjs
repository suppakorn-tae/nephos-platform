// Verifies C21 navigation, permissions, responsive layouts and exported theme styles.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../../", import.meta.url));
const fixturePath = "/test-c21/";
const disks = page => page.getByRole("region", { name: "Disks", exact: true });
const entry = page => page.getByRole("button", { name: "Disks", exact: true });
let assets;

test.beforeAll(async () => {
  const html = await readFile(join(web, "out/index.html"), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [join(web, "tests/fixtures/orb-disks.tsx")],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c21",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

async function open(page, query = "") {
  const intents = [];
  const requests = [];
  await page.exposeFunction("c21Intent", (action, input) => intents.push([action, input]));
  await page.route("**/*", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === fixturePath + "fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === fixturePath + "fixture.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (pathname === fixturePath) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>C21 Disks fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixturePath}fixture.css">
      <script defer src="${fixturePath}fixture.js"></script></head><body><div id="fixture"></div></body></html>` });
    return route.continue();
  });
  await page.goto(fixturePath + query);
  await expect(disks(page)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Details", exact: true })).toBeVisible();
  await entry(page).press("Enter");
  await expect(disks(page)).toBeVisible();
  await expect(entry(page)).toBeFocused();
  await expect(entry(page)).toHaveAttribute("aria-current", "page");
  return { intents, requests };
}

for (const [theme, width, colorScheme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320", 320, "light"]]) {
  test(`C21 renders from C12 with the shared theme and responsive rows (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { intents, requests } = await open(page);
    const panel = disks(page);
    await expect(page.getByRole("region", { name: "Details", exact: true })).toHaveCount(0);
    await expect(panel.getByRole("table", { name: "Disks" })).toBeVisible();
    const root = panel.getByRole("row").filter({ hasText: "dev-1-root" });
    const data = panel.getByRole("row").filter({ hasText: "dev-1-data" });
    for (const [row, values] of [[root, ["Root", "20 GiB", "62%", "nvme-thin", "Yes", "vda", "7.6 GiB"]],
      [data, ["Data", "100 GiB", "18%", "nvme-thin", "Yes", "vdb", "82 GiB"]]]) {
      for (const value of values) await expect(row.getByRole("cell", { name: value, exact: true })).toBeVisible();
    }
    await expect(panel.getByText("Disks stay on forge-1 with dev-1.")).toBeVisible();
    await expect(panel.locator(".orb-disks-panel")).toHaveCSS("background-color",
      colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const attach = panel.getByRole("button", { name: "Attach volume" });
    const create = panel.getByRole("button", { name: "Create volume" });
    await expect(create).toBeEnabled();
    if (width === 320) {
      const [name, device] = await Promise.all([root.getByRole("rowheader").boundingBox(), root.locator("code").boundingBox()]);
      expect(device.y).toBeGreaterThan(name.y + name.height);
      expect((await root.getByRole("cell", { name: "62%" }).boundingBox()).width).toBeGreaterThan(100);
      expect((await attach.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    if (env.C21_EVIDENCE) {
      await mkdir(env.C21_EVIDENCE, { recursive: true });
      await page.evaluate(() => globalThis.document.fonts.ready);
      const devtools = await page.context().newCDPSession(page);
      await devtools.send("DOM.enable");
      await devtools.send("CSS.enable");
      const { root: documentRoot } = await devtools.send("DOM.getDocument");
      for (const [selector, family] of [[".orb-disks code", "IBM Plex Mono"], [".orb-disks h2", "Inter"]]) {
        const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: documentRoot.nodeId, selector });
        const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
      }
      await entry(page).evaluate(element => element.blur());
      await page.screenshot({ path: join(env.C21_EVIDENCE, `C21-${theme}.png`), fullPage: true });
      await entry(page).focus();
    }
    await page.keyboard.press("Tab");
    await expect(attach).toBeFocused();
    await expect(attach).toHaveCSS("outline-style", "solid");
    await page.keyboard.press("Enter");
    await create.press("Enter");
    await root.getByRole("button", { name: "dev-1-root", exact: true }).press("Enter");
    await root.getByRole("button", { name: "Edit dev-1-root" }).press("Enter");
    await data.getByRole("button", { name: "Grow dev-1-data" }).press("Enter");
    await data.getByRole("button", { name: "Open snapshots for dev-1-data" }).press("Enter");
    const scope = { project: "project-ml", orb: "orb-dev" };
    const expected = [
      ["listVolumes", { project: scope.project, workload: scope.orb, attachment: "in_use" }],
      ["attachVolume", { ...scope, node: "node-1" }],
      ["createVolume", scope],
      ["openVolume", { ...scope, volume: "root" }],
      ["updateVolume", { ...scope, volume: "root", ifMatch: '"root-v2"' }],
      ["growVolume", { ...scope, volume: "data", ifMatch: '"data-v3"', size_gib: 100 }],
      ["openSnapshots", { ...scope, volume: "data" }],
    ];
    await expect.poll(() => intents).toEqual(expected);
    await page.reload();
    await expect(panel).toBeVisible();
    expect(intents).toEqual(expected);
    expect(requests).toEqual([]);
    await page.getByRole("button", { name: "Details", exact: true }).press("Enter");
    await expect(panel).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
    await expect.poll(() => intents.at(-1)).toEqual(["details", scope]);
  });
}

test("C21 follows scoped data, reading freshness and per-action access", async ({ page }) => {
  const { intents } = await open(page, "?alternate&viewer");
  const panel = disks(page);
  await expect(panel.getByText("Disks stay on forge-7 with archive-2.")).toBeVisible();
  await expect(panel.getByRole("row")).toHaveCount(4);
  await expect(panel.getByText("unrelated-disk")).toHaveCount(0);
  const root = panel.getByRole("row").filter({ hasText: "archive-2-root" });
  await expect(root).toContainText("archive-hdd");
  await expect(root).toContainText("32 GiB");
  await expect(root).toContainText("10%");
  await expect(root).toContainText("28.88 GiB");
  await expect(root).toContainText("No");
  for (const name of ["archive-2-data", "archive-2-logs"]) {
    const row = panel.getByRole("row").filter({ hasText: name });
    await expect(row.getByRole("cell", { name: "Unknown", exact: true })).toHaveCount(name.endsWith("logs") ? 3 : 2);
    await expect(row.locator(".orb-disk-track")).toHaveCount(0);
  }
  await expect(panel.getByRole("button", { name: "Attach volume" })).toBeDisabled();
  await expect(panel.getByRole("button", { name: "Create volume" })).toBeDisabled();
  await expect(panel.getByRole("button", { name: /^(Edit|Grow|Open snapshots)/ })).toHaveCount(0);
  await root.getByRole("button", { name: "archive-2-root" }).press("Enter");
  await expect.poll(() => intents).toEqual([
    ["listVolumes", { project: "project-ops", workload: "orb-archive", attachment: "in_use" }],
    ["openVolume", { project: "project-ops", orb: "orb-archive", volume: "root" }],
  ]);

  await page.goto(fixturePath + "?alternate&tab=disks");
  const unversioned = panel.getByRole("row").filter({ hasText: "archive-2-data" });
  await expect(root.getByRole("button", { name: "Edit archive-2-root" })).toBeEnabled();
  await expect(unversioned.getByRole("button", { name: /^(Edit|Grow)/ })).toHaveCount(0);
});

test("C21 keeps the Details exit available when the list is forbidden", async ({ page }) => {
  const { intents, requests } = await open(page, "?denied");
  const panel = disks(page);
  await expect(panel.getByRole("alert")).toContainText("You no longer have access to these disks.");
  await expect(panel.getByRole("alert")).toContainText("c21-denied");
  await expect(panel.getByRole("table")).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Create volume" })).toBeDisabled();
  await page.getByRole("button", { name: "Details", exact: true }).press("Enter");
  await expect(panel).toHaveCount(0);
  await expect(entry(page)).toBeFocused();
  expect(requests).toEqual([]);
  await expect.poll(() => intents.map(([action]) => action)).toEqual(["listVolumes", "details"]);
});
