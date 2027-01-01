// Checks the C26 to C42 refusal, keyboard recovery and reference layouts.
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
  recipes: [
    { recipe: ref("docker", "Docker"), version: "27.3" },
    { recipe: ref("python", "Python"), version: "3.13" },
  ],
  created_at: "2026-12-02T17:00:00Z", created_by: ref("tae", "Tae"), labels: { team: "ml", env: "dev" },
};
const size = (name, millivcpu, ram_mib) => ({
  id: `size-${name}`, series: "n1", name, full_name: `n1.${name}`, millivcpu, ram_mib,
});
const reference = {
  projectName: "ml · Model training", orb, canOpenOrbDetails: true,
  problem: { type: "about:blank", title: "Resize needs a stop", status: 422, code: "RESIZE_NEEDS_STOP" },
  sizes: [size("small", 1000, 1024), size("medium", 2000, 4096)],
  boot: { name: "n1.medium", millivcpu: 2000, ram_mib: 4096 },
  liveLimit: { millivcpu: 4000, ram_mib: 8192 },
  rootDiskGiB: 20,
};
const alternate = {
  ...reference, projectName: "Operations",
  orb: { ...orb, ...ref("orb-cache", "edge-cache"), project_id: "project-ops", etag: '"orb-9"',
    millivcpu: 4000, ram_mib: 8192 },
  sizes: [size("compact", 2000, 1536), size("large", 4000, 8192)],
  boot: { name: "n1.large", millivcpu: 4000, ram_mib: 8192 },
  canOpenOrbDetails: false,
};

const path = "/test-resize-needs-stop/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/resize-needs-stop.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c42",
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
      <title>C42 Resize needs a stop</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"></head><body><div id="fixture"></div>
      <script>globalThis.c42Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script defer src="${path}fixture.js"></script></body></html>` });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const panel = page => page.getByRole("dialog", { name: "Resize needs a stop" });
const more = page => page.getByRole("button", { name: /^More actions/ });
const actions = page => page.evaluate(() => globalThis.c42Actions);

async function reviewShrink(page, orbName = "dev-1") {
  await more(page).press("Enter");
  await expect(page.getByRole("menuitem", { name: "Resize", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  const review = page.getByRole("dialog", { name: `Resize ${orbName}` });
  await expect(review.getByRole("radio", { name: /Current$/ })).toBeFocused();
  await expect(panel(page)).toHaveCount(0);
  await page.keyboard.press("ArrowUp");
  await expect(review.getByRole("radio", { name: /Stop first$/ })).toBeChecked();
  await review.getByRole("button", { name: "Review stop" }).press("Enter");
  await expect(review).toHaveCount(0);
  await expect(panel(page)).toBeVisible();
  return panel(page);
}

for (const [capture, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`C42 renders the blocked resize in the ${capture} layout`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    const dialog = await reviewShrink(page);
    const title = dialog.getByRole("heading", { name: "Resize needs a stop" });
    const region = dialog.getByRole("region", { name: "Blocked resize details" });
    const closeIcon = dialog.getByRole("button", { name: "Close resize needs a stop" });
    const close = dialog.getByRole("button", { name: "Close", exact: true });
    const openDetails = dialog.getByRole("button", { name: "Open Orb details" });
    await expect(title).toBeFocused();
    await expect(dialog).toHaveAccessibleDescription("dev-1");
    await expect(dialog.locator("dt")).toHaveText(["Current", "Requested", "Power"]);
    await expect(dialog.locator("dd")).toHaveText(["2 vCPU · 4 GiB", "1 vCPU · 1 GiB", "Running"]);
    await expect(dialog.getByRole("alert")).toContainText("Orb is running");
    await expect(dialog.getByRole("alert")).toContainText(
      "Stop dev-1 from Orb details before reducing CPU or memory. The current size remains in effect.");
    await expect(openDetails).toBeEnabled();
    await expect(dialog).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await dialog.boundingBox()).toMatchObject(width === 320
      ? { x: 0, y: 0, width: 320, height: 900 }
      : { x: 920, y: 48, width: 520, height: 852 });
    expect(await region.evaluate(element => element.scrollWidth === element.clientWidth)).toBe(true);

    if (width === 320) {
      for (const control of [closeIcon, close, openDetails]) {
        const box = await control.boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
    }
    await page.evaluate(() => globalThis.document.fonts.ready);
    if (capture === "light") {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      for (const [selector, family] of [[".resize-needs-stop h2", /Inter/], [".orb-details-command code", /^IBM Plex Mono$/]]) {
        const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(family)]));
      }
      await cdp.detach();
    }
    const evidence = process.env.C42_EVIDENCE_DIR ?? testInfo.outputDir;
    await mkdir(evidence, { recursive: true });
    const screenshot = await page.screenshot({ path: join(evidence, `C42-${capture}.png`), animations: "disabled" });
    await testInfo.attach(`C42-${capture}`, { body: screenshot, contentType: "image/png" });

    for (const control of [closeIcon, region, close, openDetails]) {
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
    }
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect(more(page)).toBeFocused();
    expect(await actions(page)).toEqual([
      ["reviewResize", { target: { project: orb.project_id, orb: orb.id }, ifMatch: orb.etag,
        body: { size: { size_id: "size-small" } } }, "stop_required"],
      ["getOrb", { project: orb.project_id, orb: orb.id }],
    ]);
    await page.reload();
    await expect(more(page)).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
    expect(await actions(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C42 follows alternate capacity and scope and allows dismissal when recovery is unavailable", async ({ page }) => {
  const requests = await mount(page, alternate);
  const dialog = await reviewShrink(page, alternate.orb.name);
  await expect(dialog).toHaveAccessibleDescription("edge-cache");
  await expect(dialog.locator("dd")).toHaveText(["4 vCPU · 8 GiB", "2 vCPU · 1536 MiB", "Running"]);
  await expect(dialog.getByRole("alert")).toContainText("Stop edge-cache from Orb details");
  const openDetails = dialog.getByRole("button", { name: "Open Orb details" });
  await expect(openDetails).toBeDisabled();
  await openDetails.press("Enter");
  expect(await actions(page)).toEqual([
    ["reviewResize", { target: { project: "project-ops", orb: "orb-cache" }, ifMatch: '"orb-9"',
      body: { size: { size_id: "size-compact" } } }, "stop_required"],
  ]);

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(more(page)).toBeFocused();

  await reviewShrink(page, alternate.orb.name);
  await dialog.getByRole("button", { name: "Close resize needs a stop" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(more(page)).toBeFocused();

  await reviewShrink(page, alternate.orb.name);
  await dialog.getByRole("button", { name: "Close", exact: true }).press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(more(page)).toBeFocused();
  expect((await actions(page)).map(([action]) => action)).toEqual(["reviewResize", "reviewResize", "reviewResize"]);
  expect(requests).toEqual([]);
});
