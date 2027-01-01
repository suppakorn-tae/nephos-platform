/* global document, localStorage */
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const reference = {
  project: "project-ml", projectName: "ml", now: "2026-12-15T14:20:00Z", canWrite: true,
  rows: [
    { orb: { id: "orb-db", name: "db-1" }, enabled: true, etag: '"db-v1"', schedule: "Every 1 day", next: "Tomorrow, 03:00" },
    { orb: { id: "orb-train", name: "train-3" }, enabled: false, etag: '"off-v1"' },
    { orb: { id: "orb-web", name: "web-1" }, enabled: true, etag: '"web-v1"', schedule: "Every 1 week", next: "Mon 21 Dec, 03:00" },
    { orb: { id: "orb-dev", name: "dev-1" }, enabled: false, etag: '"dev-off"' },
  ],
  destinations: [
    { id: "dest-home", name: "Home NAS" },
    { id: "dest-cold", name: "Cold Vault" },
  ],
  disks: [
    { role: "root", volume: { id: "vol-root", name: "train-3-root" }, size_bytes: 40 * 1024 ** 3 },
    { role: "data", volume: { id: "vol-data", name: "train-data" }, size_bytes: 500 * 1024 ** 3 },
  ],
  estimated_bytes: 395 * 1024 ** 3,
};
const alternate = {
  project: "project-ops", projectName: "Ops", now: "2026-12-18T09:05:00Z", canWrite: true,
  staleFirstSave: false,
  rows: [{ orb: { id: "orb-web", name: "web-1" }, enabled: false, etag: '"off-w1"' }],
  destinations: [
    { id: "dest-primary", name: "Primary NAS" },
    { id: "dest-offsite", name: "Offsite Vault" },
  ],
  disks: [
    { role: "root", volume: { id: "vol-web-root", name: "web-1-root" }, size_bytes: 20 * 1024 ** 3 },
    { role: "data", volume: { id: "vol-assets", name: "assets" }, size_bytes: 80 * 1024 ** 3 },
    { role: "data", volume: { id: "vol-logs", name: "logs" }, size_bytes: 120 * 1024 ** 3 },
  ],
  estimated_bytes: 150 * 1024 ** 3,
};
const denied = { ...reference, openDenied: true };
const conflict = { ...reference, staleFirstSave: true };

let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/turn-on-backups.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s9",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  await page.route("**/api/**", route => route.abort());
  const path = "/__s9/";
  await page.route(`**${path}**`, route => {
    const file = new URL(route.request().url()).pathname.slice(path.length);
    if (file && assets[file]) return route.fulfill({
      contentType: file.endsWith(".css") ? "text/css" : "text/javascript", body: assets[file],
    });
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${styles}
      <link rel="stylesheet" href="${path}turn-on-backups.css"></head>
      <body><div id="fixture"></div><script>window.s9Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")};</script>
      <script src="${path}turn-on-backups.js"></script></body></html>` });
  });
  await page.goto(path);
  const entry = page.getByRole("button", { name: "Turn on backups", exact: true }).first();
  await expect(entry).toBeVisible();
  return { entry, requests, errors };
}

const events = page => page.evaluate(() => globalThis.s9Events);
const dialog = page => page.locator("dialog.s9-turn-on");

async function openFrom(page, entry, name = "train-3") {
  await entry.press("Enter");
  const review = dialog(page);
  await expect(review).toBeVisible();
  await expect(review.getByRole("heading", { name: `Turn on backups for ${name}` })).toBeVisible();
  return review;
}

for (const [capture, colorScheme, width, height] of [
  ["light", "light", 1444, 900], ["dark", "dark", 1444, 900], ["narrow", "light", 320, 740],
]) {
  test(`S9 turns on backups for ${capture} with keyboard focus, theme and no mutations`, async ({ page }, testInfo) => {
    const context = page.context();
    await context.addInitScript(() => localStorage.setItem("nephos.theme", "system"));
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    if (width < 768) await page.setViewportSize({ width, height });
    if (capture === "dark") {
      await page.addInitScript(() => {
        const apply = () => document.documentElement.setAttribute("data-theme", "dark");
        if (document.documentElement) apply();
        else document.addEventListener("DOMContentLoaded", apply, { once: true });
      });
    }
    const { entry, requests, errors } = await mount(page, reference);
    const review = await openFrom(page, entry);

    // The drawer keeps the entry context and every control the PNG places in it.
    await expect(review.getByText("Back up all disks attached to this Orb.")).toBeVisible();
    await expect(review.getByRole("combobox", { name: "Destination" })).toContainText("Home NAS");
    const interval = review.getByRole("radio", { name: /Daily interval/ });
    const calendar = review.getByRole("radio", { name: /Weekly calendar/ });
    await expect(interval).toBeChecked();
    await expect(review.getByText("Every 1 day from enablement")).toBeVisible();
    await expect(review.getByText("Mondays at 03:00 UTC")).toBeVisible();
    await expect(calendar).not.toBeChecked();
    await expect(review.getByText("Wed, 16 Dec 2026 at 14:20 UTC")).toBeVisible();
    await expect(review.getByText("Estimated until you turn on backups.")).toBeVisible();
    await expect(review.getByLabel("Keep")).toHaveValue("7");
    await expect(review.getByText("Older copies are deleted after a new one finishes.")).toBeVisible();
    await expect(review.getByText("Root · train-3-root (40 GiB)")).toBeVisible();
    await expect(review.getByText("Data · train-data (500 GiB)")).toBeVisible();
    await expect(review.getByText("Disks attached later are included in future backups.")).toBeVisible();
    await expect(review.getByRole("checkbox", { name: "Start now" })).not.toBeChecked();
    await expect(review.getByText("Queue a backup now and keep the recurring schedule above.")).toBeVisible();
    await expect(review.getByText(/Estimated backup size for the disks above: 395 GiB\./)).toBeVisible();
    await expect(review.getByText("One compressed file per disk. train-3 keeps running.")).toBeVisible();
    const cancel = review.getByRole("button", { name: "Cancel" });
    const turnOn = review.getByRole("button", { name: "Turn on", exact: true });
    await expect(cancel).toBeEnabled();
    await expect(turnOn).toBeEnabled();
    await expect(review).toHaveCSS("background-color",
      colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    // The disabled policy ETag never leaks into the drawer.
    await expect(review).not.toContainText("off-v1");

    if (capture === "light" && width === 1444) {
      await page.evaluate(() => globalThis.document.fonts.ready);
      const cdp = await context.newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", {
        nodeId: root.nodeId, selector: ".s9-turn-on h2",
      });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.map(font => font.familyName)).toContain("Inter Variable");
      await cdp.detach();
    }

    if (capture === "narrow") {
      expect(await page.evaluate(() => document.documentElement.scrollWidth
        <= document.documentElement.clientWidth)).toBe(true);
      const bounds = await review.boundingBox();
      expect(Math.round(bounds.width)).toBe(320);
      for (const control of [review.getByRole("button", { name: "Close" }), cancel, turnOn,
        review.getByRole("button", { name: "Add one copy" })]) {
        const box = await control.boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
      }
    }

    const evidence = env.S9_EVIDENCE_DIR ?? testInfo.outputDir;
    await mkdir(evidence, { recursive: true });
    const screenshot = await page.screenshot({ path: join(evidence, `S9-${capture}.png`), animations: "disabled" });
    await testInfo.attach(`S9-${capture}`, { body: screenshot, contentType: "image/png" });

    // Keyboard focus starts on Close and Escape restores the row entry without submitting.
    await expect(review.getByRole("button", { name: "Close" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(review.getByRole("combobox", { name: "Destination" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(entry).toBeFocused();
    expect(await events(page)).toEqual([
      { kind: "open", project: "project-ml", orb: "orb-train" },
      { kind: "getBackupPolicy", project: "project-ml", orb: "orb-train" },
      { kind: "listWorkloadDestinations", project: "project-ml" },
      { kind: "cancel", project: "project-ml", orb: "orb-train" },
    ]);
    // Reloading never mutates the policy: the row returns to Off.
    await page.reload();
    await expect(page.getByRole("button", { name: "Turn on backups", exact: true })).toHaveCount(2);
    await expect(dialog(page)).toHaveCount(0);
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("S9 follows changed fixture values, permissions and the draft", async ({ page }) => {
  const { entry, requests, errors } = await mount(page, alternate);
  const review = await openFrom(page, entry, "web-1");
  // A different owner clock, destination list and disk inventory render through.
  await expect(review.getByRole("combobox", { name: "Destination" })).toContainText("Primary NAS");
  await expect(review.getByText("Sat, 19 Dec 2026 at 09:05 UTC")).toBeVisible();
  await expect(review.getByText("Root · web-1-root (20 GiB)")).toBeVisible();
  await expect(review.getByText("Data · assets (80 GiB)")).toBeVisible();
  await expect(review.getByText("Data · logs (120 GiB)")).toBeVisible();
  await expect(review.getByText(/Estimated backup size for the disks above: 150 GiB\./)).toBeVisible();

  // The steppers, calendar choice, Start now and destination all feed the draft.
  const keep = review.getByLabel("Keep");
  await review.getByRole("button", { name: "Add one copy" }).press("Enter");
  await review.getByRole("button", { name: "Add one copy" }).press("Enter");
  await expect(keep).toHaveValue("9");
  await review.getByRole("radio", { name: /Weekly calendar/ }).press("Space");
  await expect(review.getByText("Mon, 21 Dec 2026 at 03:00 UTC")).toBeVisible();
  // Switching back to the interval keeps the draft editable in both modes.
  await review.getByRole("radio", { name: /Daily interval/ }).press("Space");
  await expect(review.getByText("Sat, 19 Dec 2026 at 09:05 UTC")).toBeVisible();
  await review.getByRole("checkbox", { name: "Start now" }).press("Space");
  await expect(review.getByRole("checkbox", { name: "Start now" })).toBeChecked();
  // Start now keeps the recurring preview stable.
  await expect(review.getByText("Sat, 19 Dec 2026 at 09:05 UTC")).toBeVisible();
  await review.getByRole("combobox", { name: "Destination" }).press("Enter");
  await page.getByRole("option", { name: "Offsite Vault" }).click();
  await expect(review.getByRole("combobox", { name: "Destination" })).toContainText("Offsite Vault");

  // Submitting emits exactly the edited BackupPolicySet with the disabled policy ETag.
  await review.getByRole("button", { name: "Turn on", exact: true }).press("Enter");
  expect((await events(page)).at(-1)).toEqual({
    kind: "setBackupPolicy", project: "project-ops", orb: "orb-web", ifMatch: '"off-w1"',
    destination_id: "dest-offsite", keep_last: 9, start_now: true,
    mode: "interval", every_n: 1, unit: "day",
  });
  // The committed row replaces the Off badge with the server schedule and next run.
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Turn on backups", exact: true })).toHaveCount(0);
  await expect(page.getByText("Every 1 day")).toBeVisible();
  await expect(page.getByText("Sat, 19 Dec 2026 at 09:05 UTC")).toBeVisible();

  // Reopening after a cancel starts from the owner's fresh draft, not the old one.
  const again = page.getByRole("button", { name: "Turn on backups", exact: true });
  await expect(again).toHaveCount(0);
  await mount(page, alternate);
  const reopened = await openFrom(page, page.getByRole("button", { name: "Turn on backups", exact: true }), "web-1");
  await expect(reopened.getByLabel("Keep")).toHaveValue("7");
  await expect(reopened.getByRole("radio", { name: /Daily interval/ })).toBeChecked();
  await reopened.getByRole("button", { name: "Cancel" }).press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test("S9 withholds the save when the role cannot set the policy", async ({ page }) => {
  const { entry, requests, errors } = await mount(page, denied);
  const review = await openFrom(page, entry);
  await expect(review.getByText("You don’t have permission to turn on backups for this Orb.")).toBeVisible();
  await expect(review.getByRole("button", { name: "Turn on", exact: true })).toBeDisabled();
  // The read still succeeded: approved destination names remain visible.
  await expect(review.getByRole("combobox", { name: "Destination" })).toContainText("Home NAS");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test("S9 races first enablement, preserves the draft and retries with the refreshed ETag", async ({ page }) => {
  const { entry, requests, errors } = await mount(page, conflict);
  const review = await openFrom(page, entry);
  // The first save sends the disabled policy's ETag, including on first enablement.
  await review.getByLabel("Keep").fill("5");
  await review.getByRole("button", { name: "Add one copy" }).press("Enter");
  await review.getByRole("checkbox", { name: "Start now" }).press("Space");
  await review.getByRole("button", { name: "Turn on", exact: true }).press("Enter");
  expect((await events(page)).at(-1)).toEqual({
    kind: "setBackupPolicy", project: "project-ml", orb: "orb-train", ifMatch: '"off-v1"',
    destination_id: "dest-home", keep_last: 6, start_now: true,
    mode: "interval", every_n: 1, unit: "day",
  });

  // The 412 keeps the drawer open with the failure, request ID and a review of the
  // refreshed policy while the draft stays exactly as the owner left it.
  await expect(review).toBeVisible();
  await expect(review.getByText("Could not turn on backups")).toBeVisible();
  await expect(review.getByText(/The policy changed since this draft opened\./)).toBeVisible();
  await expect(review.getByText("s9-412")).toBeVisible();
  await expect(review.getByText(/Backups are still off for train-3 with a refreshed policy\./)).toBeVisible();
  await expect(review.getByLabel("Keep")).toHaveValue("6");
  await expect(review.getByRole("checkbox", { name: "Start now" })).toBeChecked();
  await expect(review.getByRole("button", { name: "Turn on", exact: true })).toBeEnabled();

  // Retrying after review sends the refreshed ETag and commits the policy.
  await review.getByRole("button", { name: "Turn on", exact: true }).press("Enter");
  expect((await events(page)).at(-1)).toEqual({
    kind: "setBackupPolicy", project: "project-ml", orb: "orb-train", ifMatch: '"off-v1-refreshed"',
    destination_id: "dest-home", keep_last: 6, start_now: true,
    mode: "interval", every_n: 1, unit: "day",
  });
  await expect(dialog(page)).toHaveCount(0);
  const trainRow = page.locator("li").filter({ hasText: "train-3" });
  await expect(trainRow.getByText("Every 1 day")).toBeVisible();
  await expect(trainRow.getByText("Wed, 16 Dec 2026 at 14:20 UTC")).toBeVisible();
  expect((await events(page)).filter(event => event.kind === "setBackupPolicy")).toHaveLength(2);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
