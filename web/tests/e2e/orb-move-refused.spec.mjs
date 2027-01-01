// Verifies C28 through the existing C12 More menu and C27 move review.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-c28/";
const ref = (id, name) => ({ id, name });
const reference = {
  orb: {
    ...ref("orb-dev", "dev-1"), project_id: "project-ml", etag: '"orb-1"', state: "running",
    home_node: ref("source", "forge-1"), millivcpu: 2000, ram_mib: 4096,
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
    recipes: [{ recipe: ref("docker", "Docker"), version: "27.3" }, { recipe: ref("python", "Python"), version: "3.13" }],
    created_at: "2026-12-02T17:00:00Z", created_by: ref("user", "Tae"), labels: { team: "ml", env: "dev" },
  },
  projectName: "ml · Model training",
  node: { ...ref("atlas", "atlas"), up: true, free_millivcpu: 21000, free_ram_mib: 59290 },
  clusterStatus: { status: "read_only", quorum: "lost", voters_up: 1, voters: 2, nodes_up: 1, nodes: 2 },
  refusal: { type: "about:blank", title: "Service unavailable", status: 503, code: "CLUSTER_READ_ONLY" },
  canMove: true,
  canConnect: true,
};
const alternate = {
  ...reference, projectName: "Operations", canConnect: false,
  orb: { ...reference.orb, ...ref("orb-cache", "edge-cache"), project_id: "project-ops",
    etag: '"orb-9"', state: "stopped", home_node: ref("east", "east-node") },
  node: { ...reference.node, ...ref("west", "west-node") },
  clusterStatus: { ...reference.clusterStatus, voters_up: 2, voters: 5, nodes_up: 3, nodes: 6 },
  refusal: { ...reference.refusal, request_id: "move-no-quorum" },
};

let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orb-move-refused.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c28",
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
      <title>C28 Change refused without quorum</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"></head><body><div id="fixture"></div>
      <script>globalThis.c28Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script defer src="${path}fixture.js"></script></body></html>` });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const actions = page => page.evaluate(() => globalThis.c28Actions);
const more = page => page.getByRole("button", { name: /^More actions/ });
const entry = page => page.getByRole("menuitem", { name: "Move to node" });
const drawer = page => page.getByRole("dialog", { name: /^Move .* to another node$/ });
const banner = page => page.getByRole("status").filter({ hasText: "The cluster is read-only." });
const toast = page => page.getByRole("complementary", { name: "Notifications" });
const dismiss = page => toast(page).getByRole("button", { name: /^Dismiss notification: Can’t move/ });

async function attemptMove(page, data) {
  await more(page).press("Enter");
  await expect(entry(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(drawer(page).getByRole("radio", { name: new RegExp(`^${data.node.name},`) })).toBeFocused();
  await drawer(page).getByRole("button", { name: data.orb.state === "running" ? "Stop and move" : "Move", exact: true }).press("Enter");
  await expect(drawer(page)).toHaveCount(0);
  await expect(more(page)).toBeFocused();
  await expect(toast(page).getByRole("alert")).toHaveText(`Can’t move ${data.orb.name} right now`);
}

for (const [capture, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`C28 shows the refusal and restores focus after dismissal (${capture})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    await expect(banner(page)).toHaveCount(0);
    await expect(toast(page)).toBeHidden();
    await attemptMove(page, reference);
    await expect(page.getByRole("banner").getByText("Cluster read-only")).toBeVisible();
    await expect(banner(page)).toContainText("Only 1 of 2 control nodes is up. dev-1 keeps running.");
    await expect(toast(page)).toContainText("The cluster has no quorum. Try again once it’s back.");
    await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Restart" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Copy SSH command" })).toBeEnabled();

    const warning = await banner(page).boundingBox();
    const tabs = await page.getByRole("navigation", { name: "Orb views" }).boundingBox();
    const cards = await page.locator(".orb-details-overview").boundingBox();
    const notification = await toast(page).boundingBox();
    expect(warning.y).toBeGreaterThan(tabs.y + tabs.height);
    expect(warning.y + warning.height).toBeLessThan(cards.y);
    expect(notification.x + notification.width).toBeLessThanOrEqual(width);
    expect(notification.y + notification.height).toBeLessThanOrEqual(900);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    await expect(page.locator(".orb-quorum-notice")).toHaveCSS("background-color",
      colorScheme === "dark" ? "rgb(44, 37, 22)" : "rgb(255, 246, 224)");

    await page.evaluate(() => globalThis.document.fonts.ready);
    if (capture === "light") {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [
        [".orb-quorum-banner strong", /^Inter/],
        [".orb-details-command code", /^IBM Plex Mono$/],
      ]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.some(font => family.test(font.familyName))).toBe(true);
      }
      await session.detach();
    }
    const filename = `U29-C28-${capture}.png`;
    await page.screenshot({ path: env.C28_EVIDENCE ? join(env.C28_EVIDENCE, filename) : testInfo.outputPath(filename) });

    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Console", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Copy SSH command" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dismiss(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(toast(page)).toBeHidden();
    await expect(banner(page)).toBeVisible();
    await expect(more(page)).toBeFocused();
    await more(page).press("Enter");
    await expect(entry(page)).toBeDisabled();
    await page.keyboard.press("Escape");

    const target = { project: reference.orb.project_id, orb: reference.orb.id };
    const intent = { target, ifMatch: reference.orb.etag, body: { node_id: reference.node.id } };
    expect(await actions(page)).toEqual([["move", target], ["moveOrb", intent], ["dismiss", intent]]);
    await page.reload();
    await expect(more(page)).toBeVisible();
    await expect(toast(page)).toBeHidden();
    expect(await actions(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C28 follows the current Orb, quorum counts and read permissions", async ({ page }) => {
  const requests = await mount(page, alternate);
  await attemptMove(page, alternate);
  await expect(banner(page)).toContainText("Only 2 of 5 control nodes are up.");
  await expect(banner(page)).not.toContainText("keeps running");
  await expect(toast(page)).toContainText("move-no-quorum");
  await expect(page.getByText("east-node", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Copy SSH command" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Console", exact: true })).toBeEnabled();
  await page.reload();
  await expect(more(page)).toBeVisible();
  await expect(toast(page)).toBeHidden();
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
});

test("C28 keeps the cluster warning visible when the move entry is denied", async ({ page }) => {
  const requests = await mount(page, { ...alternate, canMove: false });
  await expect(banner(page)).toBeVisible();
  await more(page).press("Enter");
  await expect(entry(page)).toBeDisabled();
  await expect(drawer(page)).toHaveCount(0);
  await expect(toast(page)).toBeHidden();
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
});
