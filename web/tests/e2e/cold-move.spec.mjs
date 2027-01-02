// Checks the C27 to C39 transition, operation data, permissions, keyboard use and reference layouts.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const ref = (id, name = id) => ({ id, name });
const destination = ref("atlas");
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
const operation = {
  id: "0193e0a4-813e-7e86-8cf9-50ae21855ad3",
  kind: "moveOrb", state: "running", project_id: orb.project_id, target: { type: "orb", ...ref(orb.id, orb.name) },
  created_by: { type: "account", id: "operator-1" }, created_at: "2026-12-03T12:00:00Z",
  steps: [
    { seq: 3, name: "Copy the root and data disks", state: "running" },
    { seq: 1, name: "Check capacity and pool access", state: "done" },
    { seq: 4, name: "Start dev-1 on atlas", state: "pending" },
    { seq: 2, name: "Stop dev-1", state: "done" },
  ],
};
const reference = { projectName: "ml · Model training", orb, destination, operation, canViewOperation: true };
const alternateOrb = {
  ...orb, ...ref("orb-cache", "edge-cache"), project_id: "project-ops", etag: '"orb-9"',
  interface: { ...orb.interface, public_ip: { address: "192.0.2.37" } },
};
const alternate = {
  ...reference, projectName: "Operations", orb: alternateOrb, destination: ref("west", "west-node"),
  operation: {
    ...operation, id: "73612438-1cf4-4d27-a193-5519ed537efb",
    project_id: alternateOrb.project_id, target: { type: "orb", ...ref(alternateOrb.id, alternateOrb.name) },
    steps: [{ seq: 1, name: "Prepare the destination pool", state: "done" },
      { seq: 2, name: "Copy cache volume", state: "running" }],
  },
};

const path = "/test-cold-move/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/cold-move.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c39",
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
      <title>C39 Cold move</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"></head><body><div id="fixture"></div>
      <script>globalThis.c39Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script defer src="${path}fixture.js"></script></body></html>` });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const panel = page => page.getByRole("dialog", { name: "Cold move" });
const more = page => page.getByRole("button", { name: /^More actions/ });
const actions = page => page.evaluate(() => globalThis.c39Actions);

async function acceptMove(page, node) {
  await more(page).press("Enter");
  const item = page.getByRole("menuitem", { name: "Move to node" });
  await expect(item).toBeFocused();
  await page.keyboard.press("Enter");
  const review = page.getByRole("dialog", { name: /^Move .* to another node$/ });
  await expect(review).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
  const target = review.getByRole("radio", { name: new RegExp(`^${node}, free vCPU`) });
  // C27 assigns initial focus on the next animation frame.
  await expect(target).toBeFocused();
  await page.keyboard.press("Space");
  await expect(target).toBeChecked();
  const submit = review.getByRole("button", { name: "Stop and move" });
  await expect(submit).toBeEnabled();
  await submit.press("Enter");
  await expect(review).toHaveCount(0);
  return panel(page);
}

for (const [capture, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`C39 renders accepted cold move in the ${capture} layout`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    const dialog = await acceptMove(page, destination.name);
    const title = dialog.getByRole("heading", { name: "Cold move" });
    const close = dialog.getByRole("button", { name: "Close", exact: true });
    const view = dialog.getByRole("button", { name: "View operation" });
    await expect(title).toBeFocused();
    await expect(dialog.getByText("Move dev-1 to atlas", { exact: true })).toBeVisible();
    await expect(dialog.locator("dd").filter({ hasText: /^Running$/ })).toBeVisible();
    await expect(dialog.getByText("2 of 4", { exact: true })).toBeVisible();
    await expect(dialog.getByText(operation.id, { exact: true })).toBeVisible();
    await expect(dialog.getByRole("listitem")).toHaveText([
      /Check capacity and pool access\s*Done/, /Stop dev-1\s*Done/,
      /Copy the root and data disks\s*Running/, /Start dev-1 on atlas\s*Waiting/,
    ]);
    await expect(dialog.locator('[aria-current="step"]')).toContainText("Copy the root and data disks");
    await expect(dialog.getByText("You can close this panel")).toBeVisible();
    await expect(dialog.getByText(/The Orb is offline during the move/)).toContainText("10.10.40.121");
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
      expect(await dialog.getByRole("region", { name: "Cold move progress details" }).evaluate(body => body.scrollWidth === body.clientWidth)).toBe(true);
    }
    await page.evaluate(() => globalThis.document.fonts.ready);
    if (capture === "light") {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      for (const [selector, family] of [[".cold-move h2", /Inter/], [".cold-move .operation-summary code", /^IBM Plex Mono$/]]) {
        const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(family)]));
      }
      await cdp.detach();
    }
    const evidence = process.env.C39_EVIDENCE_DIR ?? testInfo.outputDir;
    await mkdir(evidence, { recursive: true });
    const screenshot = await page.screenshot({ path: join(evidence, `C39-${capture}.png`), animations: "disabled" });
    await testInfo.attach(`C39-${capture}`, { body: screenshot, contentType: "image/png" });

    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: "Close cold move" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("region", { name: "Cold move progress details" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(view).toBeFocused();
    await page.keyboard.press("Enter");
    expect(await actions(page)).toEqual([
      ["moveOrb", { target: { project: orb.project_id, orb: orb.id }, ifMatch: orb.etag, body: { node_id: destination.id } }],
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

test("C39 follows alternate operation data and withholds the record without permission", async ({ page }) => {
  const pending = await mount(page, alternate);
  const dialog = await acceptMove(page, alternate.destination.name);
  await expect(dialog.getByText("Move edge-cache to west-node", { exact: true })).toBeVisible();
  await expect(dialog.getByText("1 of 2", { exact: true })).toBeVisible();
  await expect(dialog.getByText("192.0.2.37", { exact: true })).toBeVisible();
  const view = dialog.getByRole("button", { name: "View operation" });
  await view.press("Enter");
  expect((await actions(page)).at(-1)).toEqual(["getOperation", { operation: alternate.operation.id }]);
  await dialog.getByRole("button", { name: "Close", exact: true }).press("Enter");
  await expect(more(page)).toBeFocused();
  expect(pending).toEqual([]);

  await page.unroute("**/*");
  const denied = await mount(page, { ...alternate, canViewOperation: false });
  await acceptMove(page, alternate.destination.name);
  await expect(dialog.getByText("You don’t have access to this operation.")).toBeVisible();
  await expect(dialog.getByText(alternate.operation.id)).toHaveCount(0);
  await expect(dialog.getByRole("list")).toHaveCount(0);
  await expect(view).toBeDisabled();
  await view.press("Enter");
  expect((await actions(page)).map(([action]) => action)).toEqual(["moveOrb"]);
  expect(denied).toEqual([]);
});

test("C39 preserves the failed step and support reference from the observed operation", async ({ page }) => {
  const requests = await mount(page, { ...alternate, operation: {
    ...alternate.operation, state: "failed",
    steps: [
      alternate.operation.steps[0],
      { seq: 2, name: "Copy cache volume", state: "failed", error: "The destination stopped responding." },
    ],
    error: { type: "about:blank", title: "Node unavailable", status: 503,
      code: "NODE_UNAVAILABLE", request_id: "req-move-cache" },
  } });
  const dialog = await acceptMove(page, alternate.destination.name);
  await expect(dialog.getByRole("alert")).toContainText("Check both nodes");
  await expect(dialog.getByRole("alert")).toContainText("req-move-cache");
  await expect(dialog.getByRole("listitem").last()).toContainText("The destination stopped responding.");
  await expect(dialog.getByText("You can close this panel")).toHaveCount(0);
  expect(requests).toEqual([]);
});
