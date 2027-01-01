// Exercises C31 in the shared shell with both themes and permission variants.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../../", import.meta.url));
const path = "/test-c31/";
let assets;

test.use({ timezoneId: "UTC" });

test.beforeAll(async () => {
  const html = await readFile(join(web, "out/index.html"), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [join(web, "tests/fixtures/orb-failed.tsx")],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c31",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

async function open(page, query = "") {
  const actions = [];
  const requests = [];
  await page.exposeFunction("c31Intent", (action, input) => actions.push([action, input]));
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
      <title>C31 Failed fixture</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css">
      <script defer src="${path}fixture.js"></script></head><body><div id="fixture"></div></body></html>` });
    return route.continue();
  });

  await page.goto(path + query);
  const entry = page.getByRole("button", { name: "View failure" });
  await expect(entry).toBeFocused();
  await page.keyboard.press("Enter");
  return { actions, requests, entry };
}

for (const [capture, width, colorScheme] of [["light", 1444, "light"], ["dark", 1444, "dark"], ["320", 320, "light"]]) {
  test(`C31 opens, delegates retry and restores focus on exit (${capture})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { actions, requests, entry } = await open(page);
    const screen = page.getByRole("region", { name: "ci-runner" });
    const heading = screen.getByRole("heading", { name: "ci-runner" });
    const scope = { project: "project-ml", orb: "orb-ci" };
    await expect(heading).toBeFocused();
    await expect(screen.getByText("Failed", { exact: true })).toBeVisible();
    const retry = screen.getByRole("button", { name: "Retry", exact: true });
    const smaller = screen.getByRole("button", { name: "Retry with a smaller size" });
    const more = screen.getByRole("button", { name: "More actions for ci-runner" });
    const views = screen.getByRole("navigation", { name: "Orb views" });
    await expect(views.getByText("Details")).toHaveAttribute("aria-current", "page");
    await expect(views.getByRole("button")).toHaveText(["Observability", "Console", "Disks", "Networking", "Snapshots", "Backups", "Activity"]);
    await expect(screen.getByRole("alert")).toContainText("No node had 12 GiB of RAM free");
    const history = screen.getByRole("region", { name: "What happened" });
    await expect(history.getByRole("columnheader")).toHaveText(["When", "Step", "Message"]);
    await expect(history.getByRole("row")).toHaveCount(3);
    await expect(history).toContainText("10 Nov, 03:12:01");
    await expect(history).toContainText("forge-2 with 9.25 vCPU, 9 GiB.");
    await expect(history).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    const cells = history.getByRole("row").nth(1).getByRole("cell");
    const [when, message] = await Promise.all([cells.nth(0).boundingBox(), cells.nth(2).boundingBox()]);
    if (width === 320) {
      expect(message.y).toBeGreaterThanOrEqual(when.y + when.height);
      expect(message.x).toBe(when.x);
    } else {
      expect(message.y).toBe(when.y);
      expect(message.x).toBeGreaterThan(when.x);
    }

    if (env.C31_EVIDENCE) {
      await mkdir(env.C31_EVIDENCE, { recursive: true });
      await page.evaluate(() => globalThis.document.fonts.ready);
      await page.screenshot({ path: join(env.C31_EVIDENCE, `C31-${capture}.png`), fullPage: true });
    }

    await page.keyboard.press("Tab");
    await expect(retry).toBeFocused();
    await expect(retry).toHaveCSS("outline-style", "solid");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(more).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem", { name: "Copy ID" })).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(more).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(views.getByRole("button", { name: "Console" })).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(views.getByRole("button", { name: "Activity" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(smaller).toBeFocused();
    await page.keyboard.press("Enter");
    await page.reload();
    await expect(heading).toBeFocused();
    await screen.getByRole("button", { name: "Orbs" }).press("Enter");
    await expect(entry).toBeFocused();
    await expect.poll(() => actions).toEqual([
      ["getOrb", scope],
      ["retryOrb", { ...scope, ifMatch: '"ci-v2"', mode: "current-size" }],
      ["Console", scope],
      ["retryOrb", { ...scope, ifMatch: '"ci-v2"', mode: "smaller-size" }],
      ["back", { project: scope.project }],
    ]);
    expect(requests).toEqual([]);
  });
}

test("C31 renders the viewer's Orb and suppresses write intents", async ({ page }) => {
  const { actions, requests } = await open(page, "?viewer");
  const screen = page.getByRole("region", { name: "render-worker" });
  await expect(screen.getByRole("alert")).toContainText("The image clone failed on atlas.");
  await expect(screen.getByRole("table")).toContainText("15 Dec, 09:41:32");
  await expect(screen.getByRole("table")).toContainText("Image version is unavailable.");
  await expect(screen.getByRole("button", { name: "Retry", exact: true })).toBeDisabled();
  await expect(screen.getByRole("button", { name: "Retry with a smaller size" })).toHaveCount(0);
  await screen.getByRole("button", { name: "More actions for render-worker" }).press("Enter");
  await expect(page.getByRole("menuitem", { name: "Copy ID" })).toBeDisabled();
  await expect.poll(() => actions).toEqual([["getOrb", { project: "project-art", orb: "orb-render" }]]);
  expect(requests).toEqual([]);
});

test("C31 reports missing diagnostics and requires an ETag to offer retry", async ({ page }) => {
  await open(page, "?missing");
  await expect(page.getByRole("alert")).toContainText("The failure reason is unavailable.");
  await expect(page.getByText("No failure history available.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry", exact: true })).toBeDisabled();
});
