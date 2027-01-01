// Checks the C26 to C41 transition, resize operation data, permissions, keyboard use and reference layouts.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const ref = (id, name = id) => ({ id, name });
const orb = {
  ...ref("orb-dev", "dev-1"), project_id: "project-ml", etag: '"orb-1"', state: "running",
  home_node: ref("forge-1"), millivcpu: 2000, ram_mib: 4096,
  image: ref("ubuntu", "Ubuntu 24.04"), size: ref("medium", "n1.medium"),
  interface: {
    private_ip: "10.0.1.21", public_ip: { address: "10.10.40.121" },
    vpc: ref("default"), subnet: ref("default-a"), security_groups: [ref("default"), ref("ssh")],
  },
  connect: { ssh_command: "ssh ubuntu@10.10.40.121", inside_vpc_ip: "10.0.1.21" },
  volumes: [
    { ...ref("root", "dev-1-root"), kind: "root", size_gib: 20 },
    { ...ref("data", "dev-1-data"), kind: "data", size_gib: 100 },
  ],
  created_at: "2026-12-02T17:00:00Z", labels: { team: "ml", env: "dev" },
};
const size = (name, vcpu, ram) => ({
  id: `size-${name}`, series: "n1", name, full_name: `n1.${name}`, millivcpu: vcpu * 1000, ram_mib: ram * 1024,
});
// The steps arrive out of order; the drawer sorts them by seq like C39 and C40.
const operation = {
  id: "0193e0a4-6b44-706a-8f15-7af890cb411f",
  kind: "orb.resize", state: "running", project_id: orb.project_id, target: { type: "orb", ...ref(orb.id, orb.name) },
  created_by: { type: "account", id: "operator-1" }, created_at: "2026-12-03T12:00:00Z",
  steps: [
    { seq: 2, name: "Apply CPU and memory changes", state: "running" },
    { seq: 1, name: "Check quota and boot limits", state: "done" },
    { seq: 3, name: "Read back the new size", state: "pending" },
  ],
};
const reference = {
  projectName: "ml · Model training", orb, operation, canViewOperation: true,
  sizes: [size("small", 1, 1), size("medium", 2, 4), size("large", 4, 8)],
  current: { millivcpu: 2000, ram_mib: 4096 },
  boot: { name: "n1.medium", millivcpu: 2000, ram_mib: 4096 },
  liveLimit: { millivcpu: 4000, ram_mib: 8192 },
  rootDiskGiB: 20, ifMatch: '"orb-1"',
};
const alternateOrb = {
  ...orb, ...ref("orb-cache", "edge-cache"), project_id: "project-ops", etag: '"orb-9"',
  interface: { ...orb.interface, public_ip: { address: "192.0.2.37" } },
};
const alternate = {
  ...reference, projectName: "Operations", orb: alternateOrb,
  operation: {
    ...operation, id: "73612438-1cf4-4d27-a193-5519ed537efb",
    project_id: alternateOrb.project_id, target: { type: "orb", ...ref(alternateOrb.id, alternateOrb.name) },
    steps: [{ seq: 1, name: "Check quota and boot limits", state: "done" },
      { seq: 2, name: "Apply CPU and memory changes", state: "running" }],
  },
};

const path = "/test-resize-in-progress/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/resize-in-progress.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c41",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = { styles, css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text };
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
    if (pathname === path + "fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === path + "fixture.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>C41 Resize in progress</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"></head><body><div id="fixture"></div>
      <script>globalThis.c41Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script defer src="${path}fixture.js"></script></body></html>` });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const panel = page => page.getByRole("dialog", { name: "Resize in progress" });
const more = page => page.getByRole("button", { name: /^More actions/ });
const actions = page => page.evaluate(() => globalThis.c41Actions);

// Accepts a live growth through C26 and returns the C41 progress drawer.
async function acceptResize(page, { orbName = "dev-1", sizeName = "n1.large" } = {}) {
  await more(page).press("Enter");
  const item = page.getByRole("menuitem", { name: "Resize", exact: true });
  await expect(item).toBeFocused();
  await page.keyboard.press("Enter");
  const review = page.getByRole("dialog", { name: new RegExp(`^Resize ${orbName}$`) });
  await expect(review).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
  const current = review.getByRole("radio", { name: /^n1\.medium.*Current$/ });
  await expect(current).toBeFocused();
  await page.keyboard.press("ArrowDown");
  const choice = review.getByRole("radio", { name: new RegExp(`^${sizeName}, \\d+ vCPU.*Live`) });
  await expect(choice).toBeFocused();
  await expect(choice).toBeChecked();
  const submit = review.getByRole("button", { name: "Resize now" });
  await expect(submit).toBeEnabled();
  await submit.press("Enter");
  await expect(review).toHaveCount(0);
  return panel(page);
}

for (const [capture, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`C41 renders the accepted resize in the ${capture} layout`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    const dialog = await acceptResize(page);
    const title = dialog.getByRole("heading", { name: "Resize in progress" });
    const close = dialog.getByRole("button", { name: "Close", exact: true });
    const view = dialog.getByRole("button", { name: "View operation" });
    await expect(title).toBeFocused();
    await expect(dialog.getByText("Resize dev-1", { exact: true })).toBeVisible();
    await expect(dialog.locator("dd").filter({ hasText: /^Running$/ })).toBeVisible();
    await expect(dialog.getByText("1 of 3", { exact: true })).toBeVisible();
    await expect(dialog.getByText(operation.id, { exact: true })).toBeVisible();
    await expect(dialog.getByRole("listitem")).toHaveText([
      /Check quota and boot limits\s*Done/, /Apply CPU and memory changes\s*Running/,
      /Read back the new size\s*Waiting/,
    ]);
    await expect(dialog.locator('[aria-current="step"]')).toContainText("Apply CPU and memory changes");
    await expect(dialog.getByText("You can close this panel")).toBeVisible();
    await expect(dialog.getByText("The requested size fits the boot limits. The Orb can stay running.")).toBeVisible();
    expect(await dialog.evaluate(element => ({
      overflow: element.scrollWidth > element.clientWidth,
      bounds: element.getBoundingClientRect().right,
      background: globalThis.getComputedStyle(element).backgroundColor,
    }))).toEqual({ overflow: false, bounds: width,
      background: colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)",
    });
    await expect(close).toBeVisible();
    await expect(view).toBeEnabled();

    if (width === 320) {
      for (const control of [close, view]) {
        const box = await control.boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      expect(await dialog.getByRole("region", { name: "Resize progress details" }).evaluate(body => body.scrollWidth === body.clientWidth)).toBe(true);
    }
    await page.evaluate(() => globalThis.document.fonts.ready);
    if (capture === "light") {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      for (const [selector, family] of [[".resize-in-progress h2", /Inter/],
        [".resize-in-progress .operation-summary code", /^IBM Plex Mono$/]]) {
        const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(family)]));
      }
      await cdp.detach();
    }
    const evidence = process.env.C41_EVIDENCE_DIR ?? testInfo.outputDir;
    await mkdir(evidence, { recursive: true });
    const screenshot = await page.screenshot({ path: join(evidence, `C41-${capture}.png`), animations: "disabled" });
    await testInfo.attach(`C41-${capture}`, { body: screenshot, contentType: "image/png" });

    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: "Close resize in progress" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("region", { name: "Resize progress details" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(view).toBeFocused();
    await page.keyboard.press("Enter");
    expect(await actions(page)).toEqual([
      ["resizeOrb", { target: { project: orb.project_id, orb: orb.id }, ifMatch: orb.etag, body: { size: { size_id: "size-large" } } }, "live"],
      ["getOperation", { operation: operation.id }],
    ]);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(more(page)).toBeFocused();
    await page.reload();
    await expect(more(page)).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
    expect(await actions(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C41 follows alternate operation data and withholds the record without permission", async ({ page }) => {
  const pending = await mount(page, alternate);
  const dialog = await acceptResize(page, { orbName: "edge-cache" });
  await expect(dialog.getByText("Resize edge-cache", { exact: true })).toBeVisible();
  await expect(dialog.getByText("1 of 2", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("listitem")).toHaveText([
    /Check quota and boot limits\s*Done/, /Apply CPU and memory changes\s*Running/,
  ]);
  const view = dialog.getByRole("button", { name: "View operation" });
  await view.press("Enter");
  expect((await actions(page)).at(-1)).toEqual(["getOperation", { operation: alternate.operation.id }]);
  await dialog.getByRole("button", { name: "Close", exact: true }).press("Enter");
  await expect(more(page)).toBeFocused();
  expect(pending).toEqual([]);

  await page.unroute("**/*");
  const denied = await mount(page, { ...alternate, canViewOperation: false });
  await acceptResize(page, { orbName: "edge-cache" });
  await expect(dialog.getByText("You don’t have access to this operation.")).toBeVisible();
  await expect(dialog.getByText(alternate.operation.id)).toHaveCount(0);
  await expect(dialog.getByRole("list")).toHaveCount(0);
  await expect(view).toBeDisabled();
  await view.press("Enter");
  expect((await actions(page)).map(([action]) => action)).toEqual(["resizeOrb"]);
  expect(denied).toEqual([]);
});

test("C41 keeps the failed step and support reference from the observed operation", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const requests = await mount(page, { ...reference, operation: {
    ...operation, state: "failed",
    steps: [
      { seq: 1, name: "Check quota and boot limits", state: "done" },
      { seq: 2, name: "Apply CPU and memory changes", state: "failed", error: "The node could not commit the new size." },
      { seq: 3, name: "Read back the new size", state: "skipped" },
    ],
    error: { type: "about:blank", title: "Resize failed", status: 500,
      code: "INTERNAL", detail: "forge-1 dropped the resize task.", request_id: "req-resize-dev" },
  } });
  const dialog = await acceptResize(page);
  await expect(dialog.locator("dd").filter({ hasText: /^Failed$/ })).toBeVisible();
  await expect(dialog.getByText("1 of 3", { exact: true })).toBeVisible();
  await expect(dialog.locator('[aria-current="step"]')).toContainText("Apply CPU and memory changes");
  await expect(dialog.getByRole("listitem").nth(1)).toContainText("The node could not commit the new size.");
  await expect(dialog.getByRole("alert")).toContainText("What to do next");
  await expect(dialog.getByRole("alert")).toContainText("forge-1 dropped the resize task.");
  await expect(dialog.getByRole("alert")).toContainText("Check the Orb’s current size and power state before retrying.");
  await expect(dialog.getByRole("alert")).toContainText("req-resize-dev");
  await expect(dialog.getByText("You can close this panel")).toHaveCount(0);
  // The failure notice keeps the shared error tint with dark design text, as C40's does.
  const notice = dialog.locator(".resize-in-progress-next");
  await expect(notice).toHaveCSS("background-color", "rgb(253, 237, 236)");
  await expect(notice).toHaveCSS("color", "rgb(20, 24, 32)");
  expect(requests).toEqual([]);
});
