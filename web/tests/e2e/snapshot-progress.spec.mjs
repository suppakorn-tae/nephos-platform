// Checks C43 against exported dashboard styles and synthetic operation responses.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const ref = (id, name = id) => ({ id, name });
const orb = {
  ...ref("0193e0a4-813e-7e86-8cf9-50ae21855ad3", "dev-1"), project_id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", etag: '"orb-1"', state: "running",
  home_node: ref("forge-1"), millivcpu: 2000, ram_mib: 4096,
  image: ref("ubuntu", "Ubuntu 24.04"), size: ref("medium", "n1.medium"),
  interface: {
    private_ip: "10.0.1.21", public_ip: { address: "10.10.40.121" },
    vpc: ref("default"), subnet: ref("default-a"), security_groups: [ref("default"), ref("ssh")],
  },
  connect: { ssh_command: "ssh ubuntu@10.10.40.121", inside_vpc_ip: "10.0.1.21" },
  volumes: [
    { ...ref("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09", "dev-1-root"), kind: "root", size_gib: 20 },
    { ...ref("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b10", "dev-1-data"), kind: "data", size_gib: 100 },
  ],
  recipes: [{ recipe: ref("docker", "Docker"), version: "27.3" }, { recipe: ref("python", "Python"), version: "3.13" }],
  created_at: "2026-12-02T17:00:00Z", created_by: ref("operator-1", "Tae"), labels: { team: "ml", env: "dev" },
};
const accepted = {
  id: "0193e0a4-52ba-744b-8176-91e6ff5ce648",
  kind: "orb.snapshot", state: "running", project_id: orb.project_id,
  target: { type: "orb", id: orb.id, name: orb.name },
  created_by: { kind: "account", name: "Tae", id: "0193e0a4-6c1e-7b2a-9f61-3c2d8e4a1b07" },
  created_at: "2026-12-18T09:02:00Z",
  steps: [
    { seq: 3, name: "Snapshot dev-1-data", state: "running" },
    { seq: 1, name: "Check both volumes", state: "done" },
    { seq: 4, name: "Record the snapshot set", state: "pending" },
    { seq: 2, name: "Snapshot dev-1-root", state: "done" },
  ],
};
const reference = {
  orb, projectName: "ml · Model training", accepted, canViewOperation: true,
  idempotencyKey: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b21",
};
const alternate = {
  ...reference, projectName: "ops · Operations", resume: true,
  orb: {
    ...orb, ...ref("0193e0a4-813e-7e86-8cf9-50ae21855ad4", "edge-cache"),
    home_node: ref("atlas"), volumes: [{ ...orb.volumes[0], name: "edge-cache-root" }],
  },
  accepted: {
    ...accepted, id: "73612438-1cf4-4d27-a193-5519ed537efb", state: "failed",
    target: { type: "orb", id: "0193e0a4-813e-7e86-8cf9-50ae21855ad4", name: "edge-cache" },
    steps: [
      { seq: 1, name: "Check the root volume", state: "done" },
      { seq: 2, name: "Snapshot edge-cache-root", state: "failed", error: "The storage pool stopped responding." },
    ],
    error: {
      type: "about:blank", title: "Node unavailable", status: 503, code: "NODE_UNAVAILABLE",
      detail: "Lost contact with atlas.", request_id: "0193e0a4-6c1e-7b2a-9f61-3c2d8e4a1b08",
    },
  },
};

const path = "/test-snapshot-progress/";
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/snapshot-progress.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c43-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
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
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>C43 Snapshot progress</title>
      ${styles}<link rel="stylesheet" href="${path}snapshot-progress.css"></head><body>
      <div id="fixture"></div><script>globalThis.c43Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}snapshot-progress.js"></script></body></html>` });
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

const panel = page => page.getByRole("dialog", { name: "Snapshot progress" });
const tab = page => page.getByRole("button", { name: "Snapshots", exact: true });
async function acceptSnapshot(page) {
  await tab(page).press("Enter");
  await page.getByRole("button", { name: "Take snapshot", exact: true }).press("Enter");
  const review = page.getByRole("dialog", { name: /^Take a snapshot of / });
  await review.getByRole("textbox", { name: "Name" }).fill("before-upgrade");
  await review.getByRole("button", { name: "Take snapshot", exact: true }).press("Enter");
  await expect(review).toHaveCount(0);
}
const actions = page => page.evaluate(() => globalThis.c43Actions);
const viewButton = dialog => dialog.getByRole("button", { name: "View operation" });

for (const [width, colorScheme] of [[1440, "light"], [1440, "dark"], [320, "light"]]) {
  test(`C43 renders running progress at ${width}px in ${colorScheme} theme`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const narrow = width === 320;
    const requests = await mount(page, { ...reference, resume: narrow });
    const dialog = panel(page);
    if (!narrow) {
      await expect(dialog).toHaveCount(0);
      await acceptSnapshot(page);
    }
    await expect(dialog).toHaveAccessibleDescription("Operation summary");
    await expect(dialog.getByRole("heading", { name: "Snapshot progress" })).toBeFocused();
    await expect(dialog.getByText("Snapshot dev-1", { exact: true })).toBeVisible();
    await expect(dialog.locator(".operation-summary").getByText("Running")).toBeVisible();
    await expect(dialog.getByText("2 of 4")).toBeVisible();
    await expect(dialog.getByText(accepted.id)).toBeVisible();
    await expect(dialog.getByRole("listitem")).toHaveText([
      /Check both volumes\s*Done/, /Snapshot dev-1-root\s*Done/,
      /Snapshot dev-1-data\s*Running/, /Record the snapshot set\s*Waiting/,
    ]);
    await expect(dialog.getByRole("listitem").nth(2)).toHaveAttribute("aria-current", "step");
    await expect(dialog.getByText("You can close this panel")).toBeVisible();
    await expect(dialog.getByText("Both disks stay on forge-1. Use a backup to keep a separate copy.")).toBeVisible();
    await expect(dialog).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await dialog.boundingBox()).toEqual(narrow
      ? { x: 0, y: 0, width: 320, height: 900 }
      : { x: 920, y: 48, width: 520, height: 852 });
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    const close = dialog.getByRole("button", { name: "Close", exact: true });
    const headerClose = dialog.getByRole("button", { name: "Close snapshot progress" });
    const details = dialog.getByRole("region", { name: "Snapshot progress details" });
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
      for (const [selector, family] of [[".snapshot-progress h2", /Inter/], [".snapshot-progress .operation-summary code", /^IBM Plex Mono$/]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(family)]));
      }
      await session.detach();
    }
    await testInfo.attach("C43 progress", { body: await page.screenshot(), contentType: "image/png" });
    for (const control of [headerClose, details, close, viewButton(dialog)]) {
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
    }
    await page.keyboard.press("Enter");
    const take = {
      target: { project: orb.project_id, orb: orb.id }, idempotencyKey: reference.idempotencyKey,
      body: { name: "before-upgrade", volume_ids: orb.volumes.map(volume => volume.id) },
    };
    expect(await actions(page)).toEqual([...(narrow ? [] : [take]), { operation: accepted.id }]);

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    if (!narrow) {
      await expect(tab(page)).toBeFocused();
      await acceptSnapshot(page);
      await close.press("Enter");
      await expect(tab(page)).toBeFocused();
      await acceptSnapshot(page);
      await headerClose.press("Enter");
      await expect(tab(page)).toBeFocused();
    }
    await page.reload();
    if (narrow) await expect(dialog).toBeVisible();
    else await expect(tab(page)).toBeVisible();
    expect(await actions(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C43 renders an alternate failed read-back and supplies the operation ID", async ({ page }) => {
  const requests = await mount(page, alternate);
  const dialog = panel(page);
  await expect(dialog.getByText("Snapshot edge-cache", { exact: true })).toBeVisible();
  await expect(dialog.getByText("1 of 2")).toBeVisible();
  await expect(dialog.getByText(alternate.accepted.id)).toBeVisible();
  await expect(dialog.getByText("The storage pool stopped responding.")).toBeVisible();
  await expect(dialog.getByRole("alert")).toContainText("Lost contact with atlas.");
  await expect(dialog.getByRole("alert")).toContainText(`Request ID ${alternate.accepted.error.request_id}`);
  await expect(dialog.getByText("You can close this panel")).toHaveCount(0);
  await viewButton(dialog).click();
  expect(await actions(page)).toEqual([{ operation: alternate.accepted.id }]);
  expect(requests).toEqual([]);
});

test("C43 keeps progress unknown before steps are recorded", async ({ page }) => {
  const requests = await mount(page, { ...alternate, accepted: { ...alternate.accepted, state: "queued", steps: [] } });
  const dialog = panel(page);
  await expect(dialog.getByText("Queued")).toBeVisible();
  await expect(dialog.getByText("Unknown", { exact: true })).toBeVisible();
  await expect(dialog.getByText("No operation steps have been recorded.")).toBeVisible();
  await expect(dialog.getByText("The disk stays on atlas. Use a backup to keep a separate copy.")).toBeVisible();
  expect(requests).toEqual([]);
});

test("C43 shows completed steps and clears running guidance after success", async ({ page }) => {
  const steps = accepted.steps.map(step => ({ ...step, state: "done" }));
  const requests = await mount(page, { ...reference, resume: true, accepted: { ...accepted, state: "succeeded", steps } });
  const dialog = panel(page);
  await expect(dialog.getByText("Succeeded")).toBeVisible();
  await expect(dialog.getByText("4 of 4")).toBeVisible();
  await expect(dialog.getByText("You can close this panel")).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("C43 with lost operation access hides details and leaves dismissal available", async ({ page }) => {
  const requests = await mount(page, { ...alternate, canViewOperation: false });
  const dialog = panel(page);
  await expect(dialog.getByText("You don’t have access to this operation.")).toBeVisible();
  await expect(dialog.getByText(alternate.accepted.id)).toHaveCount(0);
  await expect(dialog.getByText("Snapshot edge-cache")).toHaveCount(0);
  await expect(viewButton(dialog)).toBeDisabled();
  await viewButton(dialog).press("Enter");
  expect(await actions(page)).toEqual([]);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(requests).toEqual([]);
});
