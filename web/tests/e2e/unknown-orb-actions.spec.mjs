// Exercises C53 from the Unknown row through the C30 details return path.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-c53/";
const ref = name => ({ id: name, name });
const rows = [
  ["dev-1", "running", "Ubuntu 24.04", "n1.medium", 2, 4, "forge-1", "12-02", 21, 121],
  ["train-3", "running", "Ubuntu 24.04", "n1.large", 4, 8, "forge-1", "11-28", 30, 130],
  ["db-1", "unknown", "Debian 13", "n1.large", 4, 8, "forge-2", "11-20", 12],
  ["web-1", "running", "Rocky Linux 10", "n1.small", 1, 1, "hestia", "11-18", 13, 113],
  ["scratch-2", "stopped", "Alpine 3.22", "n1.small", 1, 1, "hestia", "11-14", 40],
  ["ci-runner", "failed", "Ubuntu 24.04", null, 6, 12, null, "11-10"],
].map(([name, state, image, size, cpu, ram, node, date, privateIp, publicIp]) => ({
  id: name, name, state, image: ref(image), size: size ? ref(size) : null, millivcpu: cpu * 1000,
  ram_mib: ram * 1024, home_node: ref(node ?? "—"), created_at: `2026-${date}T12:00:00Z`,
  interface: privateIp ? {
    private_ip: `10.0.1.${privateIp}`, public_ip: publicIp ? { address: `10.10.40.${publicIp}` } : null,
    vpc: ref("default"), subnet: ref("default-a"),
  } : null,
}));
const unknown = rows[2];
const project = "project-ml";
const commands = ["getOrb", "getNode", "listBackups"];
const reference = {
  projectName: "ml", member: true, request: { project, page_size: 25 },
  page: { items: rows, total_size: rows.length },
  nodes: ["forge-1", "forge-2", "hestia"].map(ref),
  allowedByOrb: {
    "dev-1": ["console", "stopOrb", "restartOrb"], "train-3": ["console", "stopOrb", "restartOrb"],
    "db-1": ["stopOrb", "restartOrb", "delete"], "web-1": ["console", "stopOrb", "restartOrb"],
    "scratch-2": ["startOrb", "delete"],
  },
  failedActionsByOrb: { "ci-runner": ["getOrb", "retryOrb", "deleteOrb"] },
  unknownActionsByOrb: { [unknown.id]: commands },
  unknownDetails: { [unknown.id]: { ...unknown, project_id: project, etag: '"v1"', volumes: [] } },
};

let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orbs-populated.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c53-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function enterOrbs(page) {
  const entry = page.viewportSize().width < 768
    ? page.getByRole("button", { name: "Open Orbs" })
    : page.getByRole("link", { name: "Orbs", exact: true });
  await entry.press("Enter");
}

async function mount(page, data) {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname === "/api" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>C53 Unknown Orb actions</title>
      ${styles}<link rel="stylesheet" href="${path}orbs-populated.css">
      <div id="fixture"></div><script>globalThis.c1Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}orbs-populated.js"></script>` });
    const asset = pathname.slice(path.length);
    if (pathname.startsWith(path) && assets[asset]) {
      return route.fulfill({ contentType: asset.endsWith(".js") ? "text/javascript" : "text/css", body: assets[asset] });
    }
    return route.continue();
  });
  await page.goto(path);
  await enterOrbs(page);
  return requests;
}

const rowFor = (page, orb) => page.getByRole("row").filter({
  has: page.getByRole("button", { name: orb.name, exact: true }),
});
const intents = page => page.evaluate(() => globalThis.c1Intents.filter(([kind]) => kind === "unknown-action"));

for (const [capture, width, colorScheme] of [["light", 1444, "light"], ["dark", 1444, "dark"], ["320px", 320, "light"]]) {
  test(`C53 opens Unknown details and restores keyboard focus (${capture})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    const row = rowFor(page, unknown);
    const actions = row.getByRole("cell").last().getByRole("button");
    const details = row.getByRole("button", { name: "View details for db-1" });
    const node = row.getByRole("button", { name: "Node status for db-1" });
    const backups = row.getByRole("button", { name: "View backups for db-1" });
    await expect(row.getByText("Unknown", { exact: true })).toBeVisible();
    await expect(actions).toHaveCount(3);
    await expect(page.getByRole("region", { name: "Orb results" }))
      .toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await row.getByRole("button", { name: unknown.name, exact: true }).focus();
    await page.keyboard.press("Tab");
    await expect(details).toBeFocused();
    await expect(details).toHaveCSS("outline-style", "solid");
    expect(await details.evaluate(button => globalThis.getComputedStyle(button, "::after").content)).toBe('"View details"');
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    const boxes = await Promise.all([details.boundingBox(), node.boundingBox(), backups.boundingBox()]);
    for (const [index, box] of boxes.entries()) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.height).toBeGreaterThanOrEqual(width === 320 ? 44 : 32);
      expect(box.y).toBe(boxes[0].y);
      if (index) expect(box.x).toBeGreaterThanOrEqual(boxes[index - 1].x + boxes[index - 1].width);
    }

    await page.evaluate(() => globalThis.document.fonts.ready);
    await page.screenshot({ fullPage: true, path: testInfo.outputPath(`C53-${capture}.png`) });
    if (capture === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [
        [".orbs-column-name .orbs-name .button-label", "Inter Variable"],
        [".orbs-column-privateIp code", "IBM Plex Mono"],
      ]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.some(font => font.familyName === family && font.isCustomFont)).toBe(true);
      }
      await session.detach();
    }

    await row.getByRole("checkbox").check();
    await details.press("Enter");
    const screen = page.getByRole("region", { name: unknown.name, exact: true });
    await expect(screen.getByRole("heading", { name: unknown.name })).toBeFocused();
    await expect(screen.getByRole("status")).toContainText("Nephos can’t reach forge-2.");
    await screen.getByRole("button", { name: "Orbs", exact: true }).press("Enter");
    await expect(details).toBeFocused();
    await expect(row.getByRole("checkbox")).toBeChecked();
    await page.keyboard.press("Tab");
    await expect(node).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(backups).toBeFocused();
    await page.keyboard.press("Enter");
    expect(await intents(page)).toEqual([
      ["unknown-action", { operation: "getOrb", project, orb: unknown.id }],
      ["unknown-action", { operation: "getNode", node: unknown.home_node.id }],
      ["unknown-action", { operation: "listBackups", project, workload: unknown.id }],
    ]);

    await page.reload();
    await enterOrbs(page);
    await expect(details).toBeVisible();
    await expect(screen).toHaveCount(0);
    expect(await intents(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C53 follows changed scope and permissions and leaves running rows on their normal actions", async ({ page }) => {
  const viewerProject = "project-edge";
  const alternate = { ...unknown, id: "orb-edge", name: "edge-cache", home_node: ref("north-9") };
  const denied = { ...alternate, id: "orb-denied", name: "denied-cache" };
  const running = rows[0];
  const requests = await mount(page, {
    projectName: "Edge", member: false, request: { project: viewerProject },
    page: { items: [alternate, denied, running], total_size: 3 },
    nodes: [alternate.home_node],
    allowedByOrb: { [denied.id]: ["details", "delete"], [running.id]: ["stopOrb"] },
    unknownActionsByOrb: { [alternate.id]: ["getOrb", "listBackups"], [denied.id]: [], [running.id]: commands },
    unknownDetails: { [alternate.id]: { ...alternate, project_id: viewerProject, etag: '"v2"', volumes: [] } },
  });
  const row = rowFor(page, alternate);
  const details = row.getByRole("button", { name: "View details for edge-cache" });
  const backups = row.getByRole("button", { name: "View backups for edge-cache" });
  await expect(row.getByRole("cell").last().getByRole("button")).toHaveCount(2);
  await expect(rowFor(page, denied).getByRole("button")).toHaveCount(1);
  await expect(rowFor(page, running).getByRole("button", { name: "Stop dev-1" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Node status for / })).toHaveCount(0);
  await details.press("Enter");
  const screen = page.getByRole("region", { name: alternate.name, exact: true });
  await expect(screen.getByRole("status")).toContainText("Nephos can’t reach north-9.");
  await screen.getByRole("button", { name: "Orbs", exact: true }).press("Enter");
  await expect(details).toBeFocused();
  await backups.press("Enter");
  expect(await intents(page)).toEqual([
    ["unknown-action", { operation: "getOrb", project: viewerProject, orb: alternate.id }],
    ["unknown-action", { operation: "listBackups", project: viewerProject, workload: alternate.id }],
  ]);
  expect(requests).toEqual([]);
});
