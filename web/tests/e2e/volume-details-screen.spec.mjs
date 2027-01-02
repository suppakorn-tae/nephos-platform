// Checks S3's render-only volume details from the S1 entry action across themes, widths, permissions and failures.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const node = { id: "node-forge-1", name: "forge-1" };
const orb = { id: "orb-train-3", name: "train-3" };
const reference = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", name: "train-data",
  project_id: "project-ml", kind: "data", state: "ready", attachment: "in_use",
  size_gib: 500, used_bytes: 355 * 1024 ** 3,
  attached_to: orb, device_name: "vdb",
  node, pool: { id: "pool-nvme-thin", name: "nvme-thin" },
  delete_with_workload: false,
  created_by: { id: "user-mai", name: "Mai" },
  created_at: "2026-11-28T12:00:00Z",
  etag: '"train-data-v1"',
};
const detached = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", name: "scratch-old",
  project_id: "project-ml", kind: "data", state: "ready", attachment: "detached",
  size_gib: 50, used_bytes: 5 * 1024 ** 3,
  attached_to: null, device_name: null,
  node: { id: "node-hestia", name: "hestia" }, pool: { id: "pool-hdd-thin", name: "hdd-thin" },
  delete_with_workload: false,
  created_by: null,
  created_at: "2026-10-02T12:00:00Z",
  etag: '"scratch-old-v4"',
};
const start = "2026-12-17T18:00:00Z";
const end = "2026-12-18T18:00:00Z";
const interval = 720;
const points = (base, amplitude, noise) => Array.from({ length: 121 }, (_, i) => [
  Date.parse(start) + i * interval * 1000,
  Math.round(base + amplitude * Math.sin(i * .19) + noise * Math.cos(i * 2.53)),
]);
const throughput = {
  start, end,
  result: {
    metric: { unit: "MiB/s" },
    alignment_period_s: interval,
    series: [
      { labels: { direction: "read" }, points: points(220, 120, 40) },
      { labels: { direction: "write" }, points: points(90, 60, 25) },
    ],
  },
};
const owner = {
  projectId: "project-ml", projectName: "ml", volume: reference,
  backupPolicy: { workload: orb, enabled: false }, throughput, role: "member",
};
const scope = { project: "project-ml", volume: reference.id };
const sampleMax = Math.max(1, ...throughput.result.series.flatMap(series => series.points.map(([, value]) => value)));
const stepSize = 10 ** Math.floor(Math.log10(sampleMax / 4));
const ceiling = Math.ceil(sampleMax / (4 * stepSize)) * 4 * stepSize;

const path = "/test-volume-details/";
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/volume-details-screen.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s3-fixture",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data = owner) {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname === "/api" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>S3 Volume details</title>
      ${styles}<link rel="stylesheet" href="${path}volume-details-screen.css"></head><body>
      <div id="fixture"></div><script>globalThis.s3Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}volume-details-screen.js"></script></body></html>` });
    const filename = pathname.startsWith(path) && pathname.slice(path.length);
    if (Object.hasOwn(assets, filename)) return route.fulfill({
      contentType: filename.endsWith(".js") ? "text/javascript" : "text/css", body: assets[filename],
    });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const events = page => page.evaluate(() => globalThis.s3Events);

// Mounts S3 the way the owner does: the S1 Details entry action reads getVolume, then renders the screen.
async function open(page, data = owner) {
  const requests = await mount(page, data);
  await page.getByRole("button", { name: `Details for ${data.volume.name}`, exact: true }).click();
  const screen = page.locator(".volume-details");
  await expect(screen).toBeVisible();
  return { requests, screen };
}

const facts = screen => screen.getByRole("region", { name: "Details", exact: true });
const chart = screen => screen.getByRole("region", { name: "Disk throughput", exact: true });
const tabs = screen => screen.getByRole("navigation", { name: "Volume views" });
const crumb = screen => screen.getByRole("navigation", { name: "Breadcrumb", exact: true });

async function layout(page, screen, width) {
  await expect(screen.getByRole("heading", { level: 1 })).toHaveText("train-data");
  await expect(screen.locator(".status-badge")).toHaveText("In use");
  await expect(crumb(screen)).toContainText("ml");
  await expect(crumb(screen).getByRole("button", { name: "Volumes", exact: true })).toBeVisible();
  await expect(crumb(screen).locator("[aria-current='page']")).toHaveText("train-data");
  for (const label of ["Detach", "Grow", "Take snapshot"]) {
    await expect(screen.getByRole("button", { name: label, exact: true })).toBeVisible();
  }
  await expect(screen.getByRole("button", { name: "More actions for train-data", exact: true })).toBeVisible();
  // createSnapshot is deferred to v0.5.0, so the command stays visible and disabled.
  await expect(screen.getByRole("button", { name: "Take snapshot", exact: true })).toHaveAttribute("aria-disabled", "true");
  await expect(tabs(screen).locator("[aria-current='page']")).toHaveText("Details");
  for (const tab of ["Snapshots", "Observability", "Activity"]) {
    await expect(tabs(screen).getByRole("button", { name: tab, exact: true })).toBeVisible();
  }
  const details = facts(screen);
  expect(await details.locator("dt").allTextContents()).toEqual(
    ["Size", "Used", "Attached to", "Node", "Pool", "Created", "Delete with Orb", "Backups", "ID"]);
  await expect(details).toContainText("500 GiB");
  await expect(details).toContainText("355 GiB (71%)");
  await expect(details.getByRole("button", { name: "train-3 · vdb", exact: true })).toBeVisible();
  await expect(details).toContainText("forge-1");
  await expect(details).toContainText("nvme-thin");
  await expect(details.locator("time")).toHaveAttribute("datetime", reference.created_at);
  await expect(details.locator("time")).toHaveText("28 Nov 2026");
  await expect(details).toContainText("by Mai");
  await expect(details.locator("dd").nth(6)).toHaveText("No");
  await expect(details).toContainText("Through train-3 · off");
  await expect(details).toContainText(reference.id);
  const throughputPanel = chart(screen);
  await expect(throughputPanel).toContainText("Last 1 day · MiB/s");
  await expect(throughputPanel.getByRole("img")).toHaveAttribute("aria-label",
    /read, latest sample \d+ MiB\/s; write, latest sample \d+ MiB\/s/);
  expect(await throughputPanel.locator(".volume-details-scale span").allTextContents()).toEqual(
    [1, .75, .5, .25, 0].map(tick => String(Number((tick * ceiling).toFixed(2)))));
  expect(await throughputPanel.locator(".volume-details-legend li").allTextContents()).toEqual(["read", "write"]);
  await expect(throughputPanel.locator(".volume-details-times span")).toHaveText(
    ["18:00", "18 Dec", "06:00", "12:00", "18:00"]);
  await expect(screen.locator(".volume-details-banner")).toHaveText(
    "train-data lives on forge-1. It can only attach to Orbs on forge-1. Moving train-3 moves this volume with it.");
  const detailsBox = await details.boundingBox();
  const throughputBox = await throughputPanel.boundingBox();
  expect(detailsBox && throughputBox).toBeTruthy();
  if (width >= 640) {
    // The design places the details card and the throughput card side by side on wide screens.
    expect(throughputBox.x).toBeGreaterThan(detailsBox.x);
    expect(Math.abs(throughputBox.y - detailsBox.y)).toBeLessThan(8);
  } else {
    expect(throughputBox.y).toBeGreaterThanOrEqual(detailsBox.y + detailsBox.height);
  }
}

async function interactions(page, screen) {
  const detach = screen.getByRole("button", { name: "Detach", exact: true });
  const grow = screen.getByRole("button", { name: "Grow", exact: true });
  const snapshot = screen.getByRole("button", { name: "Take snapshot", exact: true });
  const more = screen.getByRole("button", { name: "More actions for train-data", exact: true });
  // Keyboard focus walks the header in reading order.
  await crumb(screen).getByRole("button", { name: "Volumes", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(detach).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(grow).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(snapshot).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(more).toBeFocused();
  await detach.press("Enter");
  await grow.press("Enter");
  expect(await events(page)).toEqual([
    { kind: "details", projectId: "project-ml", volumeId: reference.id },
    { kind: "getVolume", ...scope },
    { kind: "reviewDetach", ...scope },
    { kind: "grow", ...scope },
  ]);
  const before = await events(page);
  await snapshot.press("Enter");
  expect(await events(page)).toEqual(before);
  await more.click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  const edit = menu.getByRole("menuitem", { name: "Edit volume", exact: true });
  await expect(edit).toBeVisible();
  await edit.click();
  await expect(menu).toHaveCount(0);
  expect(await events(page)).toContainEqual({ kind: "edit", ...scope });
  await more.click();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(more).toBeFocused();
  await facts(screen).getByRole("button", { name: "train-3 · vdb", exact: true }).click();
  expect(await events(page)).toContainEqual({ kind: "openOrb", ...scope, orbId: orb.id });
  // Tabs keep the authorized header and selection while the owner swaps the view.
  await tabs(screen).getByRole("button", { name: "Snapshots", exact: true }).click();
  expect(await events(page)).toContainEqual({ kind: "tab", tab: "Snapshots", ...scope });
  await expect(screen.getByRole("heading", { level: 1 })).toHaveText("train-data");
  await expect(screen.getByRole("heading", { name: "Snapshots", exact: true })).toBeVisible();
  await expect(tabs(screen).locator("[aria-current='page']")).toHaveText("Snapshots");
  await tabs(screen).getByRole("button", { name: "Details", exact: true }).click();
  await expect(tabs(screen).locator("[aria-current='page']")).toHaveText("Details");
  await expect(facts(screen)).toBeVisible();
  // Back restores the list through the owner's entry contract.
  await crumb(screen).getByRole("button", { name: "Volumes", exact: true }).click();
  expect(await events(page)).toContainEqual({ kind: "backToVolumes", ...scope });
  await expect(screen).toHaveCount(0);
  await expect(page.getByRole("button", { name: `Details for ${reference.name}`, exact: true })).toBeVisible();
  // Reloading returns to the entry list; S3 is render-only and holds no state of its own.
  await page.reload();
  await expect(page.getByRole("button", { name: `Details for ${reference.name}`, exact: true })).toBeVisible();
  expect(await events(page)).toEqual([]);
}

for (const [capture, colorScheme, width] of [["light", "light", 1444], ["dark", "dark", 1444], ["320", "light", 320]]) {
  test(`S3 renders the reference volume at ${width}px in the ${capture} theme`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { requests, screen } = await open(page);
    await layout(page, screen, width);
    if (width === 320) {
      for (const control of [
        crumb(screen).getByRole("button", { name: "Volumes", exact: true }),
        screen.getByRole("button", { name: "Detach", exact: true }),
        screen.getByRole("button", { name: "Grow", exact: true }),
        screen.getByRole("button", { name: "Take snapshot", exact: true }),
        screen.getByRole("button", { name: "More actions for train-data", exact: true }),
        tabs(screen).getByRole("button", { name: "Snapshots", exact: true }),
      ]) {
        expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
      expect(await screen.evaluate(element => element.scrollWidth)).toBe(
        await screen.evaluate(element => element.clientWidth));
    }
    await page.evaluate(() => globalThis.document.fonts.ready);
    await testInfo.attach(`S3 ${width}px ${capture}`, { body: await page.screenshot(), contentType: "image/png" });
    if (process.env.S3_EVIDENCE) {
      await mkdir(process.env.S3_EVIDENCE, { recursive: true });
      await page.screenshot({ path: join(process.env.S3_EVIDENCE, `s3-volume-details-${capture}.png`) });
    }
    if (width === 1444 && colorScheme === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".volume-details h1", /Inter/], [".volume-details code", /IBM Plex Mono/]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toEqual(
          expect.arrayContaining([expect.stringMatching(family)]));
      }
      await session.detach();
      await interactions(page, screen);
    }
    expect(requests).toEqual([]);
  });
}

test("S3 follows the detached volume inputs and keeps the deferred reads explicit", async ({ page }) => {
  const { requests, screen } = await open(page, { ...owner, volume: detached, backupPolicy: null, throughput: undefined });
  await expect(screen.getByRole("heading", { level: 1 })).toHaveText("scratch-old");
  await expect(screen.locator(".status-badge")).toHaveText("Available");
  await expect(screen.getByRole("button", { name: "Detach", exact: true })).toHaveCount(0);
  await expect(screen.getByRole("button", { name: "Grow", exact: true })).toBeVisible();
  const details = facts(screen);
  await expect(details.locator("dd").nth(0)).toHaveText("50 GiB");
  await expect(details.locator("dd").nth(1)).toHaveText("5 GiB (10%)");
  await expect(details.locator("dd").nth(2)).toHaveText("—");
  await expect(details.locator("time")).toHaveAttribute("datetime", detached.created_at);
  await expect(details.locator("dd").nth(5)).toHaveText("2 Oct 2026");
  await expect(details.locator("dd").nth(5)).not.toContainText(" by ");
  await expect(details.locator("dd").nth(7)).toHaveText("—");
  await expect(details.getByRole("button", { name: /train-3/ })).toHaveCount(0);
  await expect(screen.locator(".volume-details-banner")).toHaveText(
    "scratch-old lives on hestia. It can only attach to Orbs on hestia.");
  // queryMetrics is deferred to v0.6.0, so the panel stays explicit without a read.
  await expect(chart(screen)).toContainText("Metrics unavailable.");
  expect(requests).toEqual([]);
});

test("S3 keeps write commands disabled for a viewer", async ({ page }) => {
  const { requests, screen } = await open(page, { ...owner, role: "viewer" });
  for (const label of ["Detach", "Grow", "Take snapshot"]) {
    await expect(screen.getByRole("button", { name: label, exact: true })).toHaveAttribute("aria-disabled", "true");
  }
  const before = await events(page);
  for (const label of ["Detach", "Grow", "Take snapshot"]) {
    await screen.getByRole("button", { name: label, exact: true }).press("Enter");
  }
  expect(await events(page)).toEqual(before);
  await screen.getByRole("button", { name: "More actions for train-data", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Edit volume", exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");
  // Views stay browsable; the owner decides which actions each role may run.
  await tabs(screen).getByRole("button", { name: "Activity", exact: true }).click();
  expect(await events(page)).toContainEqual({ kind: "tab", tab: "Activity", ...scope });
  await expect(screen.getByRole("heading", { name: "Activity", exact: true })).toBeVisible();
  await expect(screen.getByRole("heading", { level: 1 })).toHaveText("train-data");
  expect(requests).toEqual([]);
});

test("S3 reports lost access and load failure with the request ID", async ({ page }) => {
  const { requests, screen } = await open(page, { ...owner, read: "forbidden" });
  const alert = screen.getByRole("alert");
  await expect(alert).toContainText("You no longer have access to this volume.");
  await expect(alert).toContainText("Request ID s3-forbidden-1");
  await expect(alert.locator("code")).toHaveText("s3-forbidden-1");
  await expect(screen.getByRole("heading", { level: 1 })).toHaveCount(0);
  await expect(tabs(screen)).toHaveCount(0);
  await expect(crumb(screen).locator("[aria-current='page']")).toHaveCount(0);
  await crumb(screen).getByRole("button", { name: "Volumes", exact: true }).click();
  expect(await events(page)).toContainEqual({ kind: "backToVolumes", ...scope });
  await expect(screen).toHaveCount(0);

  const second = await open(page, { ...owner, read: "failed" });
  await expect(second.screen.getByRole("alert")).toContainText("Volume details could not be loaded.");
  await expect(second.screen.getByRole("alert")).toContainText("Request ID s3-failed-1");
  expect(second.requests).toEqual([]);
  expect(requests).toEqual([]);
});
