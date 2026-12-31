// Exercises the C27 drawer from its C12 entry with production dashboard styles.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-c27/";
const ref = (id, name) => ({ id, name });
const source = ref("source", "forge-1");
const atlas = { ...ref("atlas", "atlas"), up: true, free_millivcpu: 21000, free_ram_mib: 59290 };
const hestia = { ...ref("hestia", "hestia"), up: true, free_millivcpu: 5000, free_ram_mib: 3789 };
const reference = {
  orb: {
    ...ref("orb-dev", "dev-1"), project_id: "project-ml", etag: '"orb-1"', state: "running",
    home_node: source, millivcpu: 2000, ram_mib: 4096,
    image: ref("ubuntu", "Ubuntu 24.04"), size: ref("medium", "n1.medium"),
    interface: {
      private_ip: "192.0.2.21", public_ip: { address: "198.51.100.21" },
      vpc: ref("vpc", "default"), subnet: ref("subnet", "default-a"),
      security_groups: [ref("default-group", "default"), ref("ssh-group", "ssh")],
    },
    connect: { ssh_command: "ssh ubuntu@198.51.100.21", inside_vpc_ip: "192.0.2.21" },
    volumes: [
      { ...ref("root", "dev-1-root"), kind: "root", size_gib: 20 },
      { ...ref("data", "dev-1-data"), kind: "data", size_gib: 100 },
    ],
    created_at: "2026-12-02T17:00:00Z", labels: { team: "ml", env: "dev" },
  },
  projectName: "ml · Model training", canEnter: true, canMove: true, selectedNodeId: atlas.id,
  nodes: { total_size: 4, items: [{ ...source, up: true }, atlas, hestia, { ...ref("down", "forge-2"), up: false }] },
  plan: {
    targets: [
      { node: atlas, up: true, fits: true, free_disk_gib: 920 },
      { node: hestia, up: true, fits: false, reason: "Too little RAM" },
    ],
    violations: [], estimated_downtime_s: 240, public_ip_kept: true,
  },
};
const west = { ...ref("west", "west-node"), up: true, free_millivcpu: 12000, free_ram_mib: 15360 };
const east = { ...ref("east", "east-node"), up: true, free_millivcpu: 8500 };
const alternate = {
  ...reference, projectName: "Operations", selectedNodeId: west.id,
  orb: {
    ...reference.orb, ...ref("orb-cache", "edge-cache"), project_id: "project-ops", etag: '"orb-9"',
    state: "stopped", interface: null, connect: undefined,
    home_node: ref("old", "old-node"), volumes: [{ ...ref("cache-root", "cache-root"), kind: "root", size_gib: 64 }],
  },
  nodes: { total_size: 2, items: [west, east] },
  plan: {
    targets: [{ node: west, up: true, fits: true, free_disk_gib: 350 }, { node: east, up: true, fits: true }],
    violations: [], estimated_downtime_s: 42, copy_bytes: 3 * 1024 ** 3,
  },
};

let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orb-move.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c27",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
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
      <title>C27 Move to node</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"></head><body><div id="fixture"></div>
      <script>globalThis.c27Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script defer src="${path}fixture.js"></script></body></html>` });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const actions = page => page.evaluate(() => globalThis.c27Actions);
const more = page => page.getByRole("button", { name: /^More actions/ });
const entry = page => page.getByRole("menuitem", { name: "Move to node", exact: true });
const drawer = page => page.getByRole("dialog", { name: /^Move .* to another node$/ });
const radio = (page, name) => drawer(page).getByRole("radio", { name });
const close = page => drawer(page).getByRole("button", { name: "Close" });

async function open(page) {
  await more(page).press("Enter");
  await expect(entry(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(drawer(page)).toBeVisible();
}

for (const [capture, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`C27 renders and exits from Orb Details (${capture})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    await expect(drawer(page)).toHaveCount(0);
    await expect(page.locator(".orb-move-overlay")).toHaveCount(0);
    await open(page);
    const panel = drawer(page);
    await expect(panel).toHaveAccessibleName("Move dev-1 to another node");
    await expect(panel).toHaveAccessibleDescription(/dev-1 stops, its disks copy over, then it starts there/);
    await expect(radio(page, /^atlas, free vCPU 21, free RAM 57.9 GiB, pool free 920 GiB$/)).toBeFocused();
    await expect(radio(page, /^atlas/)).toBeChecked();
    await expect(radio(page, /^hestia.*Too little RAM/)).toBeDisabled();
    await expect(panel).toContainText("dev-1 is already on forge-1. forge-2 is down.");
    await expect(panel).toContainText("20 GiB root + 100 GiB data");
    await expect(panel).toContainText("About 4 min");
    await expect(panel).toContainText("Stays 198.51.100.21");
    await expect(panel).toContainText("Live migration isn’t available yet.");
    const submit = panel.getByRole("button", { name: "Stop and move" });
    const cancel = panel.getByRole("button", { name: "Cancel" });
    await expect(submit).toBeEnabled();
    await expect(panel.getByRole("heading")).toHaveCSS("font-size", "17px");
    await expect(panel).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");

    expect(await panel.boundingBox()).toMatchObject({
      x: Math.max(0, width - 520), y: 48, width: Math.min(width, 520), height: 852,
    });
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    if (width === 320) {
      for (const control of [radio(page, /^atlas/).locator(".."), cancel, submit]) {
        const box = await control.boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      expect(await panel.locator(".orb-move-body").evaluate(body => body.scrollWidth === body.clientWidth)).toBe(true);
    }

    await page.evaluate(() => globalThis.document.fonts.ready);
    if (capture === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".orb-move-header h2", /Inter/], [".orb-move-impact code", /^IBM Plex Mono$/]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(family)]));
      }
      await session.detach();
    }
    const filename = `U29-C27-${capture}.png`;
    await page.screenshot({ path: env.C27_EVIDENCE ? join(env.C27_EVIDENCE, filename) : testInfo.outputPath(filename) });

    await page.keyboard.press("Shift+Tab");
    await expect(close(page)).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(submit).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(more(page)).toBeFocused();

    await open(page);
    await cancel.click();
    await expect(more(page)).toBeFocused();
    expect((await actions(page)).map(([action]) => action)).toEqual(["open", "cancel", "open", "cancel"]);
    await open(page);
    await page.reload();
    await expect(more(page)).toBeVisible();
    await expect(panel).toHaveCount(0);
    expect(await actions(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

for (const reject of [undefined, {
  type: "about:blank", title: "Precondition failed", status: 412, code: "PRECONDITION_FAILED",
  request_id: "move-conflict",
}]) {
  test(`C27 delegates the selected destination and ${reject ? "keeps the rejected draft" : "closes after acceptance"}`, async ({ page }) => {
    const requests = await mount(page, { ...alternate, reject });
    await open(page);
    const panel = drawer(page);
    await expect(panel).toHaveAccessibleName("Move edge-cache to another node");
    await expect(panel).toContainText("64 GiB root");
    await expect(panel).toContainText("Estimated transfer 3 GiB");
    await expect(panel).toContainText("About 42 s");
    await expect(radio(page, /^west-node/)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(radio(page, /^east-node, free vCPU 8.5, free RAM unavailable/)).toBeFocused();
    await expect(radio(page, /^east-node/)).toBeChecked();
    const submit = panel.getByRole("button", { name: "Move", exact: true });
    await submit.click();

    if (reject) {
      await expect(panel.getByRole("alert")).toContainText("Refresh and review the move again");
      await expect(panel.getByRole("alert")).toContainText("move-conflict");
      await expect(radio(page, /^east-node/)).toBeChecked();
      await expect(submit).toBeDisabled();
      await close(page).click();
    }
    await expect(panel).toHaveCount(0);
    await expect(more(page)).toBeFocused();
    const target = { project: alternate.orb.project_id, orb: alternate.orb.id };
    const intent = { target, ifMatch: alternate.orb.etag, body: { node_id: "east" } };
    expect(await actions(page)).toEqual([
      ["open", target], ["review", intent], ["moveOrb", intent], ...(reject ? [["cancel", target]] : []),
    ]);
    expect(requests).toEqual([]);
  });
}

test("C27 gates the entry and the reviewed action independently", async ({ page }) => {
  const requests = await mount(page, { ...alternate, canEnter: false, canMove: false });
  await more(page).press("Enter");
  await expect(entry(page)).toBeDisabled();
  await expect(drawer(page)).toHaveCount(0);
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
});

for (const [scenario, overrides, message] of [
  ["permission revoked", { canMove: false }, "Move is unavailable."],
  ["attached device", { orb: { ...alternate.orb, device: ref("gpu", "GPU") } }, "Detach GPU before moving this Orb."],
  ["missing plan", { plan: undefined }, "Waiting for a move plan."],
]) {
  test(`C27 keeps the review dismissible with ${scenario}`, async ({ page }) => {
    const requests = await mount(page, { ...alternate, ...overrides });
    await open(page);
    await expect(drawer(page)).toContainText(message);
    await expect(drawer(page).getByRole("button", { name: "Move", exact: true })).toBeDisabled();
    const focus = scenario === "missing plan" ? radio(page, /^west-node/) : close(page);
    await expect(focus).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(more(page)).toBeFocused();
    expect((await actions(page)).map(([action]) => action)).toEqual(["open", "cancel"]);
    expect(requests).toEqual([]);
  });
}
