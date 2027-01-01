// Checks C45 against exported dashboard styles and synthetic operation responses.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const ref = (id, name = id) => ({ id, name });
const project = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const dev = ref("0193e0a4-813e-7e86-8cf9-50ae21855ad3", "dev-1");
const row = (orb, state, image, node, millivcpu, ram_mib, size, privateIp, publicIp) => ({
  ...orb, state, image: ref(image), home_node: ref(node), millivcpu, ram_mib,
  size: size ? ref(size) : null,
  created_at: "2026-12-02T17:00:00Z",
  interface: privateIp ? { private_ip: privateIp, public_ip: publicIp ? { address: publicIp } : null } : null,
});
const rows = [
  row(dev, "running", "Ubuntu 24.04", "forge-1", 2000, 4096, "n1.medium", "10.0.1.21", "10.10.40.121"),
  row(ref("train", "train-3"), "running", "Ubuntu 24.04", "forge-1", 4000, 8192, "n1.large", "10.0.1.30", "10.10.40.130"),
  row(ref("db", "db-1"), "unknown", "Debian 13", "forge-2", 4000, 8192, "n1.large", "10.0.1.12"),
  row(ref("web", "web-1"), "running", "Rocky Linux 10", "hestia", 1000, 1024, "n1.small", "10.0.1.13", "10.10.40.113"),
  row(ref("scratch", "scratch-2"), "stopped", "Alpine 3.22", "hestia", 1000, 1024, "n1.small", "10.0.1.40"),
  row(ref("runner", "ci-runner"), "failed", "Ubuntu 24.04", "hestia", 6000, 12288),
];
const accepted = {
  id: "0193e0a4-f3de-7a8a-8412-5c29c0eaac7a",
  kind: "orb.start",
  state: "running",
  project_id: project,
  target: { type: "orb", ...dev },
  created_by: { type: "account", id: "0193e0a4-6c1e-7b2a-9f61-3c2d8e4a1b07" },
  created_at: "2026-12-03T12:00:00Z",
  steps: [
    { seq: 3, name: "Start the VM", state: "running" },
    { seq: 1, name: "Check host capacity", state: "done" },
    { seq: 4, name: "Confirm running state", state: "pending" },
    { seq: 2, name: "Prepare volumes and network", state: "done" },
  ],
};
const reference = { project, projectName: "ml", page: { items: rows, total_size: rows.length }, accepted, canViewOperation: true };
const worker = ref("0193e0a4-813e-7e86-8cf9-50ae21855ad4", "batch-worker");
const alternate = {
  ...reference,
  page: { items: [row(worker, "unknown", "Debian 13", "atlas", 1000, 1024)], total_size: 1 },
  accepted: {
    ...accepted, id: "73612438-1cf4-4d27-a193-5519ed537efb", state: "failed",
    target: { type: "orb", ...worker },
    steps: [
      { seq: 1, name: "Check host capacity", state: "done" },
      { seq: 2, name: "Start the VM", state: "failed", error: "No node had 1 GiB of RAM free." },
    ],
    error: {
      type: "about:blank", title: "No capacity", status: 422, code: "NO_CAPACITY",
      detail: "forge-2 had only 9 GiB of RAM free.", request_id: "0193e0a4-6c1e-7b2a-9f61-3c2d8e4a1b08",
    },
  },
  resume: true,
};

const path = "/test-start-progress/";
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/start-progress.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c45-fixture",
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
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>C45 Start progress</title>
      ${styles}<link rel="stylesheet" href="${path}start-progress.css"></head><body>
      <div id="fixture"></div><script>globalThis.c45Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}start-progress.js"></script></body></html>` });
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

const panel = page => page.getByRole("dialog", { name: "Start progress" });
const entry = page => page.getByRole("button", { name: "Start dev-1", exact: true });
const actions = page => page.evaluate(() => globalThis.c45Actions);
const viewButton = dialog => dialog.getByRole("button", { name: "View operation" });

for (const [width, colorScheme] of [[1440, "light"], [1440, "dark"], [320, "light"]]) {
  test(`C45 renders running progress at ${width}px in ${colorScheme} theme`, async ({ page }, testInfo) => {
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
    await expect(dialog.getByRole("heading", { name: "Start progress" })).toBeFocused();
    await expect(dialog.getByText("Start dev-1")).toBeVisible();
    await expect(dialog.locator(".operation-summary").getByText("Running")).toBeVisible();
    await expect(dialog.getByText("2 of 4")).toBeVisible();
    await expect(dialog.getByText(accepted.id)).toBeVisible();
    await expect(dialog.getByRole("listitem")).toHaveText([
      /Check host capacity\s*Done/, /Prepare volumes and network\s*Done/,
      /Start the VM\s*Running/, /Confirm running state\s*Waiting/,
    ]);
    await expect(dialog.getByRole("listitem").nth(2)).toHaveAttribute("aria-current", "step");
    await expect(dialog.getByText("You can close this panel")).toBeVisible();
    await expect(dialog.getByText("The console is available as soon as the VM starts.")).toBeVisible();
    await expect(dialog).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await dialog.boundingBox()).toEqual(narrow
      ? { x: 0, y: 0, width: 320, height: 900 }
      : { x: 920, y: 48, width: 520, height: 852 });
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);

    const close = dialog.getByRole("button", { name: "Close", exact: true });
    const headerClose = dialog.getByRole("button", { name: "Close start progress" });
    const details = dialog.getByRole("region", { name: "Start progress details" });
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
      for (const [selector, family] of [[".start-progress h2", /Inter/], [".start-progress .operation-summary code", /^IBM Plex Mono$/]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(family)]));
      }
      await session.detach();
    }
    await testInfo.attach("C45 progress", { body: await page.screenshot(), contentType: "image/png" });
    for (const control of [headerClose, details, close, viewButton(dialog)]) {
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
    }
    await page.keyboard.press("Enter");
    const start = { operation: "startOrb", orb: dev.id, project };
    expect(await actions(page)).toEqual([...(narrow ? [] : [start]), { operation: accepted.id }]);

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

test("C45 renders an alternate failed read-back and supplies the operation ID", async ({ page }) => {
  const requests = await mount(page, alternate);
  const dialog = panel(page);
  await expect(dialog.getByText("Start batch-worker")).toBeVisible();
  await expect(dialog.getByText("1 of 2")).toBeVisible();
  await expect(dialog.getByText(alternate.accepted.id)).toBeVisible();
  await expect(dialog.getByText("No node had 1 GiB of RAM free.")).toBeVisible();
  await expect(dialog.getByRole("alert")).toContainText("forge-2 had only 9 GiB of RAM free.");
  await expect(dialog.getByRole("alert")).toContainText(`Request ID ${alternate.accepted.error.request_id}`);
  await expect(dialog.getByText("You can close this panel")).toHaveCount(0);
  await viewButton(dialog).click();
  expect(await actions(page)).toEqual([{ operation: alternate.accepted.id }]);
  expect(requests).toEqual([]);
});

test("C45 keeps progress unknown before steps are recorded", async ({ page }) => {
  const requests = await mount(page, { ...reference, resume: true, accepted: { ...accepted, state: "queued", steps: [] } });
  const dialog = panel(page);
  await expect(dialog.getByText("Queued")).toBeVisible();
  await expect(dialog.getByText("Unknown", { exact: true })).toBeVisible();
  await expect(dialog.getByText("No operation steps have been recorded.")).toBeVisible();
  expect(requests).toEqual([]);
});

test("C45 shows completed steps and clears running guidance after success", async ({ page }) => {
  const steps = accepted.steps.map(step => ({ ...step, state: "done" }));
  const requests = await mount(page, { ...reference, resume: true, accepted: { ...accepted, state: "succeeded", steps } });
  const dialog = panel(page);
  await expect(dialog.getByText("Succeeded")).toBeVisible();
  await expect(dialog.getByText("4 of 4")).toBeVisible();
  await expect(dialog.getByText("You can close this panel")).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("C45 with lost operation access hides details and leaves dismissal available", async ({ page }) => {
  const requests = await mount(page, { ...alternate, canViewOperation: false });
  const dialog = panel(page);
  await expect(dialog.getByText("You don’t have access to this operation.")).toBeVisible();
  await expect(dialog.getByText(alternate.accepted.id)).toHaveCount(0);
  await expect(dialog.getByText("Start batch-worker")).toHaveCount(0);
  await expect(viewButton(dialog)).toBeDisabled();
  await viewButton(dialog).press("Enter");
  expect(await actions(page)).toEqual([]);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(requests).toEqual([]);
});
