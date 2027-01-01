// U36-A71 · Exercise the admin failure drawer over the shared A21 fixture.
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
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-a71",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, state = "measured", runName = "web-1") {
  const requests = [];
  const errors = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/**", route => route.abort());
  await page.route("**/a71-fixture/backups.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.route(url => url.pathname === "/admin/backups/", route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">${styles}
      <link rel="stylesheet" href="/a71-fixture/backups.css">
      <style>
        .app-shell-search input { max-width: 30rem; color: var(--header-text); background: var(--header-control); }
        .app-shell-project > span { display: flex; gap: .5rem; align-items: center; }
        @media (width < 48rem) { .app-shell-search { display: none; } }
      </style></head><body><div id="fixture"></div>
      <script src="/a71-fixture/backups.js"></script></body></html>`,
  }));
  await page.goto(`/admin/backups/?folder-full=${state}`);
  return { requests, errors,
    trigger: page.getByRole("button", { name: runName, exact: true }),
    drawer: page.getByRole("dialog", { name: "Backup folder full", exact: true }),
  };
}

for (const [name, scheme, width] of [
  ["light", "light", 1444], ["dark", "dark", 1444], ["320px", "light", 320],
]) {
  test(`A71 renders measured capacity in ${name}`, async ({ page }, testInfo) => {
    const height = width === 320 ? 640 : 904;
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    const { drawer, trigger, requests, errors } = await mount(page);
    await expect(trigger).toBeVisible();
    await expect(drawer).toHaveCount(0);
    await trigger.press("Enter");
    await expect(drawer.getByRole("heading", { name: "Backup folder full" })).toBeFocused();
    await expect(drawer).toHaveAccessibleDescription("Backup history");
    await expect(drawer.locator("dl")).toContainText("web-1 · 13:51");
    await expect(drawer.locator("dl")).toContainText("ml");
    const capacity = drawer.getByRole("region", { name: "Home NAS" });
    await expect(capacity).toContainText("2 of 2 TiB used");
    await expect(capacity).toContainText("0 TiB free");
    await expect(capacity.locator(".backup-folder-track > span")).toHaveAttribute("style", /100%/);
    await expect(drawer.getByRole("region", { name: "Retry the backup" })).toContainText(
      "Free space or choose another destination. Then retry the backup.");
    await expect(drawer.getByRole("button", { name: "Close", exact: true })).toBeVisible();
    await expect(drawer.getByRole("button", { name: "Manage destinations" })).toBeInViewport({ ratio: 1 });

    const top = width === 320 ? 0 : 48;
    const drawerWidth = Math.min(width, 520);
    const box = await drawer.boundingBox();
    expect(box.x + box.width).toBe(width);
    expect(box.y).toBe(top);
    expect(box.y + box.height).toBe(height);
    expect(box.width).toBe(drawerWidth + 1);
    expect(await drawer.evaluate(node => node.scrollWidth)).toBeLessThanOrEqual(drawerWidth);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    await page.evaluate(() => globalThis.document.fonts.ready);
    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      for (const [selector, family] of [
        [".backup-folder-full h2", "Inter Variable"], [".a21-destinations code", "IBM Plex Mono"],
      ]) {
        const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts).toEqual(expect.arrayContaining([
          expect.objectContaining({ familyName: family, isCustomFont: true }),
        ]));
      }
    } finally {
      await cdp.detach();
    }
    await page.screenshot({ path: testInfo.outputPath(`a71-${name}.png`), animations: "disabled" });
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("dismisses to the run or hands off to destinations without retrying", async ({ page }) => {
  const { drawer, trigger, requests, errors } = await mount(page);
  for (const label of [null, "Close", "Close backup folder full"]) {
    await trigger.press("Enter");
    await expect(drawer).toBeVisible();
    if (label) await drawer.getByRole("button", { name: label, exact: true }).click();
    else await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
  expect(await page.evaluate(() => globalThis.a71ManagedDestinations)).toBe(0);
  await trigger.press("Enter");
  await drawer.getByRole("button", { name: "Manage destinations" }).press("Enter");
  await expect(drawer).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Backup destinations" })).toBeFocused();
  expect(await page.evaluate(() => globalThis.a71ManagedDestinations)).toBe(1);
  expect(await page.evaluate(() => globalThis.a21Actions)).toEqual(
    Array.from({ length: 4 }, () => ({ kind: "viewRun", runId: "run-1" })));
  await page.reload();
  await expect(trigger).toBeVisible();
  await expect(drawer).toHaveCount(0);
  expect(await page.evaluate(() => globalThis.a21Actions)).toEqual([]);
  expect(await page.evaluate(() => globalThis.a71ManagedDestinations)).toBe(0);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

for (const state of ["changed", "unmeasured"]) {
  test(`uses owner data for ${state} capacity`, async ({ page }) => {
    const { drawer, trigger, requests, errors } = await mount(page, state, "ci-worker");
    await trigger.press("Enter");
    await expect(drawer.locator("dl")).toContainText("ci-worker · 09:07");
    await expect(drawer.locator("dl")).toContainText("course-sen201");
    const capacity = drawer.getByRole("region", { name: "Offsite vault" });
    await expect(capacity).toContainText("128 GiB free");
    if (state === "changed") {
      await expect(capacity).toContainText("384 of 512 GiB used");
      await expect(capacity.locator(".backup-folder-track > span")).toHaveAttribute("style", /75%/);
    } else {
      await expect(capacity).toContainText("Usage unavailable");
      await expect(capacity.locator(".backup-folder-track")).toHaveCount(0);
    }
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("the owner does not expose the admin failure without access", async ({ page }) => {
  const { drawer, trigger, requests, errors } = await mount(page, "restricted");
  await expect(page.getByText("No recent runs.")).toBeVisible();
  await expect(trigger).toHaveCount(0);
  await expect(drawer).toHaveCount(0);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
