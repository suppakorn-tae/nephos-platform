// Exercises the C23 snapshot review without making API requests.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const projectId = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const orbId = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08";
const root = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09", name: "dev-1-root", kind: "root", size_gib: 20 };
const data = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b10", name: "dev-1-data", kind: "data", size_gib: 100 };
const reference = {
  project: "ml", projectLabel: "ml · Model training", role: "member", initialName: "before-docker-upgrade",
  idempotencyKey: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b21",
  orb: {
    id: orbId, project_id: projectId, name: "dev-1", state: "running", etag: '"orb-1"',
    home_node: { id: "forge", name: "forge-1" }, millivcpu: 2000, ram_mib: 4096,
    volumes: [root, data], created_at: "2026-12-01T08:00:00Z",
  },
  page: { total_size: 2, items: [
    { id: "upgrade", name: "before-upgrade", disks: [{ ...root, name: "root" }, data], takenLabel: "Today, 09:02",
      created_at: "2026-12-18T09:02:00Z", created_by: { id: "account-1", name: "Tae" }, space_used_bytes: 1288490189 },
    { id: "install", name: "clean-install", disks: [{ ...root, name: "root" }], takenLabel: "2 Dec 2026, 10:15",
      created_at: "2026-12-02T10:15:00Z", space_used_bytes: 4080218931 },
  ] },
};
const cache = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b11", name: "edge-cache-root", kind: "root", size_gib: 48 };
const alternate = {
  ...reference, project: "ops", projectLabel: "ops · Operations", initialName: "",
  orb: { ...reference.orb, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b12", name: "edge-cache",
    state: "stopped", home_node: { id: "west", name: "west-node" }, volumes: [cache] },
  page: { total_size: 0, items: [] },
};

const path = "/test-orb-snapshots/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orb-snapshots.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c23",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = { styles, css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text };
});

async function mount(page, fixture) {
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
      <title>C23 Take snapshot</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"></head><body><div id="fixture"></div>
      <script>globalThis.c23Data = ${JSON.stringify(fixture).replaceAll("<", "\\u003c")}</script>
      <script defer src="${path}fixture.js"></script></body></html>` });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const entry = page => page.getByRole("region", { name: /^Snapshots/ })
  .getByRole("button", { name: "Take snapshot", exact: true });
const dialog = page => page.getByRole("dialog", { name: /^Take a snapshot of / });
const submit = page => dialog(page).getByRole("button", { name: "Take snapshot", exact: true });
const actions = page => page.evaluate(() => globalThis.c23Actions);

for (const [capture, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`C23 renders the snapshot review in the ${capture} layout`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    await expect(page.getByRole("button", { name: "Snapshots", exact: true })).toHaveAttribute("aria-current", "page");
    const list = page.getByRole("table", { name: "Snapshots (2)" });
    await expect(list.getByRole("row")).toHaveCount(3);
    await expect(list.getByRole("row").nth(1)).toContainText("1.2 GiB");
    await expect(list.getByRole("button", { name: "Roll back before-upgrade" })).toBeVisible();
    await expect(list.getByRole("button", { name: "Create volume before-upgrade" })).toBeVisible();
    await expect(list.getByRole("button", { name: "Delete clean-install" })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Rows per page" })).toHaveText("25");
    await expect(page.getByText("1–2 of 2")).toBeVisible();

    await entry(page).press("Enter");
    const review = dialog(page);
    const name = review.getByRole("textbox", { name: "Name" });
    await expect(review).toHaveAccessibleName("Take a snapshot of dev-1");
    await expect(name).toBeFocused();
    await expect(name).toHaveValue("before-docker-upgrade");
    await expect(review.getByRole("checkbox", { name: "dev-1-root (20 GiB)" })).toBeChecked();
    await expect(review.getByRole("checkbox", { name: "dev-1-data (100 GiB)" })).toBeChecked();
    await expect(review).toHaveAccessibleDescription(
      "dev-1 keeps running. A snapshot stays on forge-1; use backups for an off-node copy.");
    const box = await review.boundingBox();
    expect(box.width).toBeLessThan(width);
    expect(box.x).toBeCloseTo((width - box.width) / 2, 0);
    expect(await review.evaluate(node => ({
      fits: node.scrollWidth === node.clientWidth,
      surface: globalThis.getComputedStyle(node).backgroundColor,
    }))).toEqual({ fits: true, surface: colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)" });
    if (width === 320) expect((await submit(page).boundingBox()).height).toBeGreaterThanOrEqual(44);

    await page.evaluate(() => globalThis.document.fonts.ready);
    if (capture === "light") {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root: documentNode } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: documentNode.nodeId, selector: ".take-snapshot-dialog h2" });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(/Inter/)]));
      await cdp.detach();
    }
    const screenshot = await page.screenshot({ path: testInfo.outputPath(`C23-${capture}.png`), animations: "disabled" });
    await testInfo.attach(`C23-${capture}`, { body: screenshot, contentType: "image/png" });

    await page.keyboard.press("Tab");
    await expect(review.getByRole("checkbox", { name: /dev-1-root/ })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(review).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
    await entry(page).click();
    await review.getByRole("button", { name: "Cancel" }).click();
    await expect(entry(page)).toBeFocused();
    await entry(page).click();
    await review.getByRole("button", { name: "Close take snapshot" }).click();
    await expect(review).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
    expect(await actions(page)).toEqual([]);

    await entry(page).click();
    await page.reload();
    await expect(entry(page)).toBeVisible();
    await expect(review).toHaveCount(0);
    expect(await actions(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C23 submits selected volume IDs and preserves the draft on rejection", async ({ page }) => {
  const failure = "A snapshot with this name already exists.";
  const requests = await mount(page, { ...reference, failure });
  await entry(page).click();
  const review = dialog(page);
  const name = review.getByRole("textbox", { name: "Name" });
  const rootDisk = review.getByRole("checkbox", { name: "dev-1-root (20 GiB)" });
  const dataDisk = review.getByRole("checkbox", { name: "dev-1-data (100 GiB)" });
  await name.fill(" ");
  await expect(submit(page)).toBeDisabled();
  await name.fill("  selected-disk  ");
  await rootDisk.press("Space");
  await dataDisk.press("Space");
  await expect(review.getByText("Select at least one disk.")).toBeVisible();
  await expect(submit(page)).toBeDisabled();
  await submit(page).press("Enter");
  expect(await actions(page)).toEqual([]);
  await dataDisk.press("Space");
  await submit(page).click();
  await expect(review.getByRole("alert")).toHaveText(failure);
  await expect(name).toHaveValue("  selected-disk  ");
  await expect(rootDisk).not.toBeChecked();
  await expect(dataDisk).toBeChecked();
  expect(await actions(page)).toEqual([["takeOrbSnapshot", {
    target: { project: projectId, orb: orbId },
    idempotencyKey: reference.idempotencyKey,
    body: { name: "selected-disk", volume_ids: [data.id] },
  }]]);
  expect(requests).toEqual([]);
});

test("C23 renders alternate data and guards the effective pool threshold", async ({ page }) => {
  const blockedReason = "The storage pool has reached its snapshot threshold.";
  const requests = await mount(page, { ...alternate, blockedReason });
  await expect(page.getByText("No snapshots yet.")).toBeVisible();
  await entry(page).click();
  const review = dialog(page);
  await expect(review).toHaveAccessibleName("Take a snapshot of edge-cache");
  await expect(review).toHaveAccessibleDescription("A snapshot stays on west-node; use backups for an off-node copy.");
  await expect(review.getByRole("checkbox", { name: "edge-cache-root (48 GiB)" })).toBeChecked();
  await expect(review.getByText(blockedReason)).toBeVisible();
  await review.getByRole("textbox", { name: "Name" }).fill("edge-checkpoint");
  await expect(submit(page)).toBeDisabled();
  await submit(page).press("Enter");
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
});

test("C23 lets a viewer read the list and change page size without taking snapshots", async ({ page }) => {
  const requests = await mount(page, { ...reference, role: "viewer" });
  await expect(entry(page)).toBeDisabled();
  await entry(page).press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete before-upgrade" })).toBeDisabled();
  await page.getByRole("combobox", { name: "Rows per page" }).click();
  await page.getByRole("option", { name: "50", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Rows per page" })).toHaveText("50");
  await page.getByRole("button", { name: "Sort by name" }).press("Enter");
  await expect(page.getByRole("columnheader", { name: "Sort by name" })).toHaveAttribute("aria-sort", "descending");
  await expect(page.getByRole("table").getByRole("row").nth(1)).toContainText("clean-install");
  expect(await actions(page)).toEqual([
    ["listSnapshots", { project: projectId, workload: orbId, page_size: 50, order_by: "name" }],
    ["listSnapshots", { project: projectId, workload: orbId, page_size: 50, order_by: "name desc" }],
  ]);
  expect(requests).toEqual([]);
});
