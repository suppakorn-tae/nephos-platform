// Checks S24 against exported dashboard styles and synthetic operation responses.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const project = "0193e0a4-b71c-7d3e-8a54-9f613c2d8e4b";
const row = (name, size, percent, node, pool, orb, state = "ready") => ({
  id: `volume-${name}`, name, size_gib: size, state,
  used_bytes: Math.round(size * 1024 ** 3 * percent / 100),
  node: { id: `node-${node}`, name: node }, pool: { id: `pool-${pool}`, name: pool },
  attachment: orb ? "in_use" : "detached",
  attached_to: orb ? { id: `orb-${orb}`, name: orb } : null,
});
const rows = [
  row("dev-1-root", 20, 62, "forge-1", "nvme-thin", "dev-1"),
  row("dev-1-data", 100, 18, "forge-1", "nvme-thin", "dev-1"),
  row("train-data", 500, 71, "forge-1", "nvme-thin", "train-3"),
  row("db-1-data", 200, 44, "forge-2", "ssd-thin", "db-1", "unknown"),
  row("scratch-old", 50, 5, "hestia", "hdd-thin"),
];
const accepted = {
  id: "0193e0a4-aa82-7f28-8022-e63b9ff46a83",
  kind: "volume.attach",
  state: "running",
  project_id: project,
  target: { type: "volume", id: "volume-scratch-old", name: "scratch-old" },
  created_by: { type: "account", id: "0193e0a4-6c1e-7b2a-9f61-3c2d8e4a1b07" },
  created_at: "2026-12-18T18:00:00Z",
  steps: [
    { seq: 2, name: "Attach disk to web-1", state: "running" },
    { seq: 3, name: "Confirm device visibility", state: "pending" },
    { seq: 1, name: "Check node and attachment", state: "done" },
  ],
};
const reference = { project, projectName: "ml", rows, accepted, orbName: "web-1", canViewOperation: true };
const alternate = {
  ...reference,
  rows: [row("archive-data", 384, 12, "recovery-node", "archive")],
  orbName: "builder",
  accepted: {
    ...accepted, id: "73612438-1cf4-4d27-a193-5519ed537efb", state: "failed",
    target: { type: "volume", id: "volume-archive-data", name: "archive-data" },
    steps: [
      { seq: 1, name: "Check node and attachment", state: "done" },
      { seq: 2, name: "Attach disk to builder", state: "failed", error: "The host did not confirm the device." },
    ],
    error: {
      type: "about:blank", title: "Node unavailable", status: 503, code: "NODE_UNAVAILABLE",
      detail: "Lost contact with recovery-node.", request_id: "0193e0a4-6c1e-7b2a-9f61-3c2d8e4a1b08",
    },
  },
  resume: true,
};

const path = "/test-attachment-progress/";
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/attachment-progress.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s24-fixture",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>S24 Attachment progress</title>
      ${styles}<link rel="stylesheet" href="${path}attachment-progress.css"></head><body>
      <div id="fixture"></div><script>globalThis.s24Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}attachment-progress.js"></script></body></html>` });
    if (pathname.startsWith(path)) {
      const file = pathname.slice(path.length);
      if (assets[file]) return route.fulfill({
        contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file],
      });
    }
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const panel = page => page.getByRole("dialog", { name: "Attachment progress" });
const entry = page => page.getByRole("button", { name: "Attach scratch-old", exact: true });
const actions = page => page.evaluate(() => globalThis.s24Actions);
const viewButton = dialog => dialog.getByRole("button", { name: "View operation" });

for (const [width, colorScheme] of [[1440, "light"], [1440, "dark"], [320, "light"]]) {
  test(`S24 renders running attachment progress at ${width}px in ${colorScheme} theme`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const narrow = width === 320;
    const requests = await mount(page, { ...reference, resume: narrow });
    const dialog = panel(page);
    if (!narrow) {
      await expect(dialog).toHaveCount(0);
      await entry(page).press("Enter");
    }
    await expect(dialog).toHaveAccessibleDescription("Operation summary");
    await expect(dialog.getByRole("heading", { name: "Attachment progress" })).toBeFocused();
    await expect(dialog.getByText("Attach scratch-old")).toBeVisible();
    await expect(dialog.locator(".operation-summary").getByText("Running")).toBeVisible();
    await expect(dialog.getByText("1 of 3")).toBeVisible();
    await expect(dialog.getByText(accepted.id)).toBeVisible();
    await expect(dialog.getByRole("listitem")).toHaveText([
      /Check node and attachment\s*Done/, /Attach disk to web-1\s*Running/, /Confirm device visibility\s*Waiting/,
    ]);
    await expect(dialog.getByRole("listitem").nth(1)).toHaveAttribute("aria-current", "step");
    await expect(dialog.getByText("You can close this panel")).toBeVisible();
    await expect(dialog.getByText("Mount the new device inside web-1 after it appears.")).toBeVisible();
    await expect(dialog).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await dialog.boundingBox()).toEqual(narrow
      ? { x: 0, y: 0, width: 320, height: 900 }
      : { x: 920, y: 48, width: 520, height: 852 });
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    const close = dialog.getByRole("button", { name: "Close", exact: true });
    const headerClose = dialog.getByRole("button", { name: "Close attachment progress" });
    const details = dialog.getByRole("region", { name: "Attachment progress details" });
    if (narrow) {
      expect(await details.evaluate(element => element.scrollWidth)).toBe(await details.evaluate(element => element.clientWidth));
      for (const control of [close, viewButton(dialog)]) {
        expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
    }
    await page.evaluate(() => globalThis.document.fonts.ready);
    if (!narrow && colorScheme === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".attachment-progress h2", /Inter/], [".attachment-progress .operation-summary code", /^IBM Plex Mono$/]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(family)]));
      }
      await session.detach();
    }
    await testInfo.attach("S24 attachment progress", { body: await page.screenshot(), contentType: "image/png" });
    for (const control of [headerClose, details, close, viewButton(dialog)]) {
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
    }
    await page.keyboard.press("Enter");
    const attach = { kind: "attach", projectId: project, volumeId: "volume-scratch-old" };
    expect(await actions(page)).toEqual([...(narrow ? [] : [attach]), { operation: accepted.id }]);

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    if (!narrow) {
      await expect(entry(page)).toBeFocused();
      await entry(page).press("Enter");
      await close.press("Enter");
      await expect(entry(page)).toBeFocused();
      await entry(page).press("Enter");
      await headerClose.press("Enter");
      await expect(entry(page)).toBeFocused();
    }
    await page.reload();
    if (narrow) await expect(dialog).toBeVisible();
    else await expect(entry(page)).toBeVisible();
    expect(await actions(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("S24 renders an alternate failed read-back and supplies the operation ID", async ({ page }) => {
  const requests = await mount(page, alternate);
  const dialog = panel(page);
  await expect(dialog.getByText("Attach archive-data")).toBeVisible();
  await expect(dialog.getByText("1 of 2")).toBeVisible();
  await expect(dialog.getByText(alternate.accepted.id)).toBeVisible();
  await expect(dialog.getByText("The host did not confirm the device.")).toBeVisible();
  await expect(dialog.getByRole("alert")).toContainText("Lost contact with recovery-node.");
  await expect(dialog.getByRole("alert")).toContainText("Check that the volume and the Orb share a node before retrying.");
  await expect(dialog.getByRole("alert")).toContainText(`Request ID ${alternate.accepted.error.request_id}`);
  await expect(dialog.getByText("You can close this panel")).toHaveCount(0);
  await viewButton(dialog).click();
  expect(await actions(page)).toEqual([{ operation: alternate.accepted.id }]);
  expect(requests).toEqual([]);
});

test("S24 keeps progress unknown before steps are recorded", async ({ page }) => {
  const requests = await mount(page, { ...reference, resume: true, accepted: { ...accepted, state: "queued", steps: [] } });
  const dialog = panel(page);
  await expect(dialog.getByText("Queued")).toBeVisible();
  await expect(dialog.getByText("Unknown", { exact: true })).toBeVisible();
  await expect(dialog.getByText("No operation steps have been recorded.")).toBeVisible();
  expect(requests).toEqual([]);
});

test("S24 shows completed steps and clears running guidance after success", async ({ page }) => {
  const steps = accepted.steps.map(step => ({ ...step, state: "done" }));
  const requests = await mount(page, { ...reference, resume: true, accepted: { ...accepted, state: "succeeded", steps } });
  const dialog = panel(page);
  await expect(dialog.getByText("Succeeded")).toBeVisible();
  await expect(dialog.getByText("3 of 3")).toBeVisible();
  await expect(dialog.getByText("You can close this panel")).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("S24 with lost operation access hides details and leaves dismissal available", async ({ page }) => {
  const requests = await mount(page, { ...alternate, canViewOperation: false });
  const dialog = panel(page);
  await expect(dialog.getByText("You don’t have access to this operation.")).toBeVisible();
  await expect(dialog.getByText(alternate.accepted.id)).toHaveCount(0);
  await expect(dialog.getByText("Attach archive-data")).toHaveCount(0);
  await expect(viewButton(dialog)).toBeDisabled();
  await viewButton(dialog).press("Enter");
  expect(await actions(page)).toEqual([]);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(requests).toEqual([]);
});
