// Verifies S4 from the volume Attach action with the compiled dashboard styles and a test owner.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const ref = name => ({ id: name, name });
const row = (name, node, size, used, orb, pool) => ({
  ...ref(name), node: ref(node), size_gib: size, used_bytes: Math.floor(size * (2 ** 30) * used),
  attached_to: orb ? ref(orb) : null, attachment: orb ? "in_use" : "detached",
  state: name === "db-1-data" ? "unknown" : "ready", pool: ref(pool),
});
const rows = [
  row("dev-1-root", "forge-1", 20, .62, "dev-1", "nvme-thin"),
  row("dev-1-data", "forge-1", 100, .18, "dev-1", "nvme-thin"),
  row("train-data", "forge-1", 500, .71, "train-3", "nvme-thin"),
  row("db-1-data", "forge-2", 200, .44, "db-1", "ssd-thin"),
  row("scratch-old", "hestia", 50, .05, null, "hdd-thin"),
];
const running = {
  ...ref("web-1"), status: "Running", statusTone: "success", diskSlots: { used: 1, total: 8 },
  preview: { device: "vdb", hotAttach: true, formatCommand: "sudo mkfs.ext4 /dev/vdb" },
};
const stopped = {
  ...ref("scratch-2"), status: "Stopped", statusTone: "neutral", diskSlots: { used: 1, total: 8 },
  unavailableReason: "Start this Orb before attaching a volume.",
};
const reference = {
  projectId: "ml-id", projectName: "ml", currentVolume: rows.at(-1), rows,
  candidates: [running, stopped], workloadId: running.id,
  ifMatch: '"s4-original"', idempotencyKey: "original-attach", canAttach: true,
};
const otherVolume = row("archive-2027", "cedar-4", 128, 0, null, "archive-pool");
const otherOrb = {
  ...ref("worker-9"), status: "Running", statusTone: "success", diskSlots: { used: 4, total: 16 },
  preview: { device: "vde", hotAttach: true },
};
const alternate = {
  ...reference, projectId: "archive-project", projectName: "archive", rows: [otherVolume],
  currentVolume: { ...otherVolume, name: "archive-current" },
  candidates: [{ ...running, preview: { device: "vdc", hotAttach: true } }, otherOrb], workloadId: "",
};

const path = "/test-s4/";
let assets;
let styles;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const hrefs = [...html.matchAll(/<link\b(?=[^>]*\brel="stylesheet")[^>]*\bhref="([^"]+\.css)"[^>]*>/g)];
  expect(hrefs.length).toBeGreaterThan(0);
  styles = new Map(await Promise.all(hrefs.map(async ([, href]) => [
    href, await readFile(new URL("../../out" + href, import.meta.url), "utf8"),
  ])));
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/volume-attach.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-s4",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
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
    if (styles.has(pathname)) return route.fulfill({ contentType: "text/css", body: styles.get(pathname) });
    if (pathname === path + "fixture.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (pathname === path + "fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>S4 Attach volume</title>
      ${[...styles.keys()].map(href => `<link rel="stylesheet" href="${href}">`).join("")}
      <link rel="stylesheet" href="${path}fixture.css"></head><body><div id="fixture"></div>
      <script>globalThis.s4Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script defer src="${path}fixture.js"></script></body></html>` });
    return route.continue();
  });
  await page.goto(path);
  return requests;
}

const entry = (page, name = "scratch-old") => page.getByRole("button", { name: `Attach ${name}`, exact: true });
const drawer = page => page.getByRole("dialog");
const submit = page => drawer(page).getByRole("button", { name: "Attach", exact: true });
const radio = (page, name) => drawer(page).getByRole("radio", { name });
const events = page => page.evaluate(() => globalThis.s4Events);

for (const [scheme, width] of [["light", 1444], ["dark", 1444], ["light", 320]]) {
  test(`S4 ${scheme} at ${width}px opens by keyboard, shows the review and restores focus`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 904 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    const requests = await mount(page);

    await entry(page).press("Enter");
    await expect(drawer(page)).toHaveAccessibleName("Attach scratch-old");
    await expect(drawer(page)).toHaveAccessibleDescription(/only Orbs on hestia can use it/);
    await expect(radio(page, "web-1")).toBeChecked();
    await expect(radio(page, "web-1")).toBeFocused();
    await expect(radio(page, "web-1")).toHaveAccessibleDescription("Running 1 of 8 slots");
    await expect(radio(page, "scratch-2")).toBeDisabled();
    await expect(drawer(page).getByText("Yes, web-1 keeps running")).toBeVisible();
    await expect(drawer(page).getByText("vdb", { exact: true })).toBeVisible();
    await expect(drawer(page).getByText("sudo mkfs.ext4 /dev/vdb")).toBeVisible();
    await expect(submit(page)).toBeEnabled();
    await expect(drawer(page)).toHaveCSS("background-color", scheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await drawer(page).evaluate(element => element.scrollWidth)).toBe(await drawer(page).evaluate(element => element.clientWidth));
    const box = await drawer(page).boundingBox();
    expect(box.width).toBe(width === 320 ? 320 : 520);
    expect(box.x + box.width).toBe(width);
    expect(box.y).toBe(48);
    if (width === 320) expect((await submit(page).boundingBox()).height).toBeGreaterThanOrEqual(44);

    await page.evaluate(() => globalThis.document.fonts.ready);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument");
    for (const [selector, family] of [
      [".volume-attach-command code", /^IBM Plex Mono$/], [".volume-attach-drawer h2", /^Inter(?: Variable)?$/],
    ]) {
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(family)]));
    }
    await page.screenshot({ path: testInfo.outputPath(`S4-attach-volume-${scheme}-${width}.png`) });

    const copy = drawer(page).getByRole("button", { name: "Copy format command" });
    await page.keyboard.press("Tab");
    await expect(copy).toBeFocused();
    await copy.press("Enter");
    await expect.poll(() => events(page)).toContainEqual({ kind: "copy", input: "sudo mkfs.ext4 /dev/vdb" });
    await page.keyboard.press("Tab");
    const cancel = drawer(page).getByRole("button", { name: "Cancel" });
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(submit(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(drawer(page)).toHaveCount(0);
    await expect(entry(page)).toBeFocused();

    await entry(page).press("Enter");
    await cancel.click();
    await expect(entry(page)).toBeFocused();
    await entry(page).press("Enter");
    await expect(drawer(page)).toBeVisible();
    expect((await events(page)).map(event => event.kind)).toEqual(["getVolume", "copy", "getVolume", "getVolume"]);
    await page.reload();
    await expect(entry(page)).toBeVisible();
    await expect(drawer(page)).toHaveCount(0);
    expect(await events(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("S4 retains the chosen Orb on 412 and submits again only after fresh review", async ({ page }) => {
  const refreshed = {
    candidates: [alternate.candidates[0], { ...otherOrb, preview: { device: "vdf", hotAttach: true } }],
    ifMatch: '"s4-refreshed"', idempotencyKey: "refreshed-attach",
  };
  const requests = await mount(page, { ...alternate, outcome: "stale", refreshed });
  await entry(page, otherVolume.name).press("Enter");
  await expect(drawer(page)).toHaveAccessibleName("Attach archive-current");
  await expect(drawer(page)).toHaveAccessibleDescription(/on cedar-4/);
  await expect(submit(page)).toBeDisabled();
  await expect(radio(page, "web-1")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(radio(page, otherOrb.name)).toBeChecked();
  await expect(radio(page, otherOrb.name)).toHaveAccessibleDescription("Running 4 of 16 slots");
  await expect(drawer(page).getByText("vde", { exact: true })).toBeVisible();
  await expect(drawer(page).getByRole("button", { name: "Copy format command" })).toHaveCount(0);
  await submit(page).click();
  await expect(drawer(page).getByRole("alert")).toContainText("The volume changed");
  await expect(radio(page, otherOrb.name)).toBeChecked();
  await expect(submit(page)).toBeDisabled();
  await submit(page).press("Enter");
  await drawer(page).getByRole("button", { name: "Refresh and review" }).press("Enter");
  await expect(radio(page, otherOrb.name)).toBeFocused();
  await expect(radio(page, otherOrb.name)).toBeChecked();
  await expect(drawer(page).getByText("vdf", { exact: true })).toBeVisible();
  const intents = async () => (await events(page)).filter(event => event.kind === "attachVolume").map(event => event.input);
  const target = { projectId: alternate.projectId, volumeId: otherVolume.id, body: { workload_id: otherOrb.id } };
  const first = { ...target, ifMatch: alternate.ifMatch, idempotencyKey: alternate.idempotencyKey };
  expect(await intents()).toEqual([first]);
  await submit(page).click();
  await expect(drawer(page)).toHaveCount(0);
  expect(await intents()).toEqual([first, { ...target, ifMatch: refreshed.ifMatch, idempotencyKey: refreshed.idempotencyKey }]);
  expect(requests).toEqual([]);
});

test("S4 keeps a rejected attach alert without refresh and stays dismissible", async ({ page }) => {
  const requests = await mount(page, { ...reference, outcome: "rejected" });
  await entry(page).press("Enter");
  await expect(radio(page, "web-1")).toBeFocused();
  await submit(page).click();
  await expect(drawer(page).getByRole("alert"))
    .toContainText("This attachment was rejected. Review the candidate Orbs and try again.");
  await expect(drawer(page).getByRole("button", { name: "Refresh and review" })).toHaveCount(0);
  await expect(radio(page, "web-1")).toBeEnabled();
  await expect(submit(page)).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry(page)).toBeFocused();
  expect((await events(page)).map(event => event.kind)).toEqual(["getVolume", "attachVolume"]);
  const intent = (await events(page)).find(event => event.kind === "attachVolume").input;
  expect(intent).toEqual({
    projectId: reference.projectId, volumeId: rows.at(-1).id,
    ifMatch: reference.ifMatch, idempotencyKey: reference.idempotencyKey,
    body: { workload_id: running.id },
  });
  expect(requests).toEqual([]);
});

test("S4 reflects the current permission and stays dismissible", async ({ page }) => {
  const requests = await mount(page, { ...alternate, canAttach: false, workloadId: otherOrb.id });
  await entry(page, otherVolume.name).press("Enter");
  await expect(drawer(page).getByRole("status")).toHaveText("Attach is unavailable.");
  await expect(drawer(page).getByRole("button", { name: "Cancel" })).toBeFocused();
  await expect(radio(page, otherOrb.name)).toBeDisabled();
  await expect(submit(page)).toBeDisabled();
  await submit(page).press("Enter");
  await drawer(page).getByRole("button", { name: "Close", exact: true }).click();
  await expect(entry(page, otherVolume.name)).toBeFocused();
  expect(await events(page)).toEqual([{ kind: "getVolume", input: otherVolume.id }]);
  expect(requests).toEqual([]);
});

test("S4 blocks duplicate submission while the owner is sending the request", async ({ page }) => {
  await mount(page, { ...reference, outcome: "pending" });
  await entry(page).press("Enter");
  await submit(page).click();
  const busy = drawer(page).getByRole("button", { name: "Attaching…" });
  await expect(busy).toHaveAttribute("aria-busy", "true");
  await expect(radio(page, "web-1")).toBeDisabled();
  await busy.press("Enter");
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toBeVisible();
  expect((await events(page)).map(event => event.kind)).toEqual(["getVolume", "attachVolume"]);
});
