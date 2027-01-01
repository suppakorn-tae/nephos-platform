// Exercises S22 against the static export with a synthetic create response and operation read-back.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const ref = (name, id = name) => ({ id, name });
const projectId = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const node = ref("forge-1");
const pool = ref("nvme-thin", "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08");
const row = (name, size, used, node, pool, orb, snapshot_count, state = "ready") => ({
  ...ref(name), size_gib: size, used_bytes: Math.round(size * 1024 ** 3 * used / 100),
  node, pool, attachment: orb ? "in_use" : "detached", attached_to: orb ? ref(orb) : null, snapshot_count, state,
});
const operation = {
  id: "0193e0a4-b42b-7b45-8967-54322b06b497",
  kind: "volume.create", state: "running", project_id: projectId,
  target: { type: "volume", ...ref("dev-1-recovery", "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09") },
  created_by: { kind: "account", name: "Tae", id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b10" },
  created_at: "2026-12-02T17:00:00Z",
  steps: [
    { seq: 2, name: "Create the thin volume", state: "running" },
    { seq: 1, name: "Reserve pool space", state: "done" },
    { seq: 3, name: "Confirm size and location", state: "pending" },
  ],
};
const reference = {
  projectId, projectName: "ml",
  rows: [
    row("dev-1-root", 20, 62, node, pool, "dev-1", 2),
    row("dev-1-data", 100, 18, node, pool, "dev-1", 1),
    row("train-data", 500, 71, node, pool, "train-3", 0),
    row("db-1-data", 200, 44, ref("forge-2"), ref("ssd-thin"), "db-1", 0, "unknown"),
    row("scratch-old", 50, 5, ref("hestia"), ref("hdd-thin"), null, 0),
  ],
  draft: { name: operation.target.name, size_gib: "200", pool_id: pool.id, attach_to: "" },
  pool: { pool: { ...pool, state: "healthy", usage: .62, free_disk_gib: 780 }, node, nodeUp: true },
  accepted: { operation, resource: { node } },
  canCreate: true, canViewOperation: true,
};
const failed = {
  ...operation, id: "73612438-1cf4-4d27-a193-5519ed537efb", state: "failed",
  target: { type: "volume", ...ref("archive", "c3918543-93df-49be-9b99-fc4f7330ea8f") },
  steps: [
    { seq: 1, name: "Reserve pool space", state: "done" },
    { seq: 2, name: "Allocate the disk", state: "failed", error: "The storage node stopped responding." },
  ],
  error: {
    type: "about:blank", title: "Storage unavailable", status: 503, code: "NODE_UNAVAILABLE",
    detail: "Lost contact with atlas.", request_id: "0e8a172b-da6c-4a36-9e9a-dc54124d7e40",
  },
};

const path = "/test-volume-creation/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles, "the dashboard export links its compiled styles").toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/volume-creation.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s22",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

async function mount(page, data = reference) {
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
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>S22 Volume creation</title>
      ${assets.styles}<link rel="stylesheet" href="${path}fixture.css"></head><body>
      <div id="fixture"></div><script>globalThis.s22Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}fixture.js"></script></body></html>` });
    if (pathname === `${path}fixture.js`) return route.fulfill({ contentType: "text/javascript", body: assets.js });
    if (pathname === `${path}fixture.css`) return route.fulfill({ contentType: "text/css", body: assets.css });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const panel = page => page.getByRole("dialog", { name: "Volume creation" });
const entry = page => page.getByRole("button", { name: "Create volume", exact: true });
const view = dialog => dialog.getByRole("button", { name: "View operation" });

for (const [width, colorScheme] of [[1440, "light"], [1440, "dark"], [320, "light"]]) {
  test(`S22 renders accepted creation at ${width}px in ${colorScheme} theme`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const narrow = width === 320;
    const requests = await mount(page, { ...reference, resume: narrow });
    const dialog = panel(page);
    if (!narrow) {
      await expect(dialog).toHaveCount(0);
      await entry(page).press("Enter");
      const draft = page.getByRole("dialog", { name: "Create volume" });
      await expect(draft.getByRole("textbox", { name: "Name", exact: true })).toBeFocused();
      await entry(draft).press("Enter");
      expect(await page.evaluate(() => globalThis.s22Creates)).toEqual([{
        projectId, idempotencyKey: expect.any(String),
        body: { name: operation.target.name, size_gib: 200, pool_id: pool.id },
      }]);
    }
    await expect(dialog).toHaveAccessibleDescription("Operation summary");
    await expect(dialog.getByRole("heading", { name: "Volume creation" })).toBeFocused();
    await expect(dialog.getByText("Create dev-1-recovery")).toBeVisible();
    await expect(dialog.locator(".operation-summary").getByText("Running")).toBeVisible();
    await expect(dialog.getByText("1 of 3")).toBeVisible();
    await expect(dialog.getByText(operation.id)).toBeVisible();
    const steps = dialog.getByRole("listitem");
    await expect(steps).toHaveText([
      /Reserve pool space\s*Done/, /Create the thin volume\s*Running/, /Confirm size and location\s*Waiting/,
    ]);
    await expect(steps.nth(1)).toHaveAttribute("aria-current", "step");
    await expect(dialog.getByText("You can close this panel")).toBeVisible();
    await expect(dialog.getByText("The new volume will be available on forge-1.")).toBeVisible();
    await expect(dialog).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await dialog.boundingBox()).toEqual(narrow
      ? { x: 0, y: 0, width: 320, height: 900 }
      : { x: 920, y: 48, width: 520, height: 852 });
    const details = dialog.getByRole("region", { name: "Volume creation details" });
    const close = dialog.getByRole("button", { name: "Close", exact: true });
    if (narrow) {
      expect(await details.evaluate(element => element.scrollWidth)).toBe(await details.evaluate(element => element.clientWidth));
      for (const control of [close, view(dialog)]) {
        expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
    }
    await page.evaluate(() => globalThis.document.fonts.ready);
    if (!narrow && colorScheme === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".volume-creation h2", /Inter/], [".volume-creation code", /^IBM Plex Mono$/]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toContainEqual(expect.stringMatching(family));
      }
      await session.detach();
    }
    await testInfo.attach(`s22-${width}-${colorScheme}`, { body: await page.screenshot(), contentType: "image/png" });

    for (const control of [dialog.getByRole("button", { name: "Close volume creation" }), details, close, view(dialog)]) {
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
    }
    if (narrow) {
      await close.press("Enter");
    } else {
      await page.keyboard.press("Escape");
      await expect(entry(page)).toBeFocused();
    }
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => globalThis.s22Views)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("S22 resumes a failed read-back and views the observed operation by ID", async ({ page }) => {
  const requests = await mount(page, { ...reference, observed: failed, resume: true, canCreate: false });
  await page.reload();
  const dialog = panel(page);
  await expect(dialog.getByText("Create archive")).toBeVisible();
  await expect(dialog.getByText("1 of 2")).toBeVisible();
  await expect(dialog.getByText(failed.id)).toBeVisible();
  await expect(dialog.getByRole("listitem").filter({ hasText: "Allocate the disk" })).toHaveAttribute("aria-current", "step");
  await expect(dialog.getByText("The storage node stopped responding.")).toBeVisible();
  await expect(dialog.getByRole("alert")).toContainText(failed.error.detail);
  await expect(dialog.getByRole("alert")).toContainText(failed.error.request_id);
  await view(dialog).press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(entry(page)).toBeDisabled();
  expect(await page.evaluate(() => globalThis.s22Views)).toEqual([{ operation: failed.id }]);
  expect(await page.evaluate(() => globalThis.s22Creates)).toEqual([]);
  expect(requests).toEqual([]);
});

test("S22 hides operation details when scope no longer permits the read", async ({ page }) => {
  const requests = await mount(page, { ...reference, resume: true, canCreate: false, canViewOperation: false });
  const dialog = panel(page);
  await expect(dialog.getByText("You don’t have access to this operation.")).toBeVisible();
  await expect(dialog.getByText(operation.id)).toHaveCount(0);
  await expect(view(dialog)).toBeDisabled();
  await view(dialog).press("Enter");
  await dialog.getByRole("button", { name: "Close volume creation" }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => globalThis.s22Views)).toEqual([]);
  expect(requests).toEqual([]);
});

test("S22 keeps progress unknown until steps are recorded", async ({ page }) => {
  await mount(page, {
    ...reference, resume: true, observed: { ...operation, state: "queued", steps: [], target: { ...operation.target, name: undefined } },
  });
  const dialog = panel(page);
  await expect(dialog.getByText(`Create ${operation.target.id}`)).toBeVisible();
  await expect(dialog.getByText("Queued")).toBeVisible();
  await expect(dialog.getByText("Unknown")).toBeVisible();
  await expect(dialog.getByText("No operation steps have been recorded.")).toBeVisible();
  await expect(dialog.getByText("Volume creation continues in the background.")).toBeVisible();
});

test("S22 shows completed steps and removes running guidance after success", async ({ page }) => {
  await mount(page, {
    ...reference, resume: true,
    observed: { ...operation, state: "succeeded", steps: operation.steps.map(step => ({ ...step, state: "done" })) },
  });
  const dialog = panel(page);
  await expect(dialog.getByText("Succeeded")).toBeVisible();
  await expect(dialog.getByText("3 of 3")).toBeVisible();
  await expect(dialog.getByText("You can close this panel")).toHaveCount(0);
});
