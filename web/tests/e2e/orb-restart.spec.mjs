import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-orb-restart/";
const items = [
  ["dev-1", "running", "Ubuntu 24.04", "n1.medium", 2, 4, 21, "forge-1", "12-02"],
  ["train-3", "running", "Ubuntu 24.04", "n1.large", 4, 8, 30, "forge-1", "11-28"],
  ["db-1", "unknown", "Debian 13", "n1.medium", 2, 4, 12, "forge-2", "11-20"],
  ["web-1", "running", "Rocky Linux 10", "n1.small", 1, 1, 13, "hestia", "11-18"],
  ["scratch-2", "stopped", "Alpine 3.22", "n1.small", 1, 1, 40, "hestia", "11-14"],
  ["ci-runner", "failed", "Ubuntu 24.04", null, 6, 12, null, "forge-1", "11-10"],
].map(([name, state, image, size, cpu, ram, ip, node, date], index) => ({
  id: `orb-${index}`, name, state, image: { id: image, name: image }, size: size && { id: size, name: size },
  millivcpu: cpu * 1000, ram_mib: ram * 1024, home_node: { id: node, name: node }, created_at: `2026-${date}T12:00:00Z`,
  interface: ip && {
    private_ip: `10.0.1.${ip}`, public_ip: state === "running" ? { address: `10.10.40.1${ip}` } : null,
  },
}));

const reference = {
  project: "project-ml", projectName: "ml", page: { items, total_size: items.length }, canRestart: true,
  allowedByOrb: Object.fromEntries(items.map(orb => [orb.id, orb.state === "running"
    ? ["console", "stopOrb", "restartOrb", "takeOrbSnapshot"] : ["details", "restartOrb"]])),
  preconditions: { ifMatch: '"orb-v1"', idempotencyKey: "restart-dev-1" },
};

const alternateOrb = { ...items[0], id: "orb-etl", name: "nightly-etl-worker" };
const alternate = {
  ...reference, project: "project-data", projectName: "Data",
  page: { items: [alternateOrb], total_size: 1 }, allowedByOrb: { [alternateOrb.id]: ["restartOrb"] },
  preconditions: { ifMatch: '"orb-v5"', idempotencyKey: "restart-etl" },
};
const target = data => ({ operation: "restartOrb", project: data.project, orb: data.page.items[0].id });
const submission = data => ({ intent: target(data), ...data.preconditions, body: {} });

let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/orb-restart.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-c34",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data, restart = async () => ({ operationId: "operation-restart-42" })) {
  const requests = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  await page.exposeFunction("c34Restart", restart);
  await page.route("**/test-orb-restart/orb-restart.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.route(url => url.pathname === path, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>C34 Restart Orb</title>${styles}
      <link rel="stylesheet" href="${path}orb-restart.css"></head><body><div id="fixture"></div>
      <script>globalThis.c34Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}orb-restart.js"></script></body></html>`,
  }));
  await page.goto(path);
  return requests;
}

const events = page => page.evaluate(() => globalThis.c34Events);
const dialog = page => page.getByRole("alertdialog");
const entry = (page, name = items[0].name) => page.getByRole("button", { name: `Restart ${name}`, exact: true });
const confirm = page => dialog(page).getByRole("button", { name: "Restart", exact: true });

async function capture(page, name) {
  if (!env.C34_EVIDENCE_DIR) return;
  await page.evaluate(() => globalThis.document.fonts.ready);
  const session = await page.context().newCDPSession(page);
  await session.send("DOM.enable");
  await session.send("CSS.enable");
  const { root } = await session.send("DOM.getDocument");
  for (const [selector, postScriptName] of [
    [".orb-restart-header .confirm-dialog-title", "InterVariable"],
    [".orbs-list tbody code", "IBMPlexMono-Regular"],
  ]) {
    const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts).toEqual(expect.arrayContaining([expect.objectContaining({ postScriptName, isCustomFont: true })]));
  }
  await session.detach();
  await page.screenshot({ path: join(env.C34_EVIDENCE_DIR, `C34-restart-orb-${name}.png`) });
}

for (const [mode, width, scheme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["320", 320, "light"]]) {
  test(`C34 ${mode} opens from the Orb row, keeps keyboard focus and dismisses safely`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);
    const trigger = width === 320 ? page.getByRole("button", { name: "Actions for dev-1" }) : entry(page);
    const review = dialog(page);
    const cancel = review.getByRole("button", { name: "Cancel" });
    const close = review.getByRole("button", { name: "Close" });
    const open = async () => {
      await trigger.press("Enter");
      if (width === 320) {
        const menu = page.getByRole("menu", { name: "Actions for dev-1" });
        await expect(menu.getByRole("menuitem", { name: "Stop", exact: true })).toBeFocused();
        await page.keyboard.press("ArrowDown");
        await expect(menu.getByRole("menuitem", { name: "Restart", exact: true })).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(menu).toHaveCount(0);
      }
      await expect(cancel).toBeFocused();
    };

    await expect(review).toHaveCount(0);
    await open();
    await expect(review).toHaveAccessibleName("Restart dev-1?");
    await expect(review).toHaveAccessibleDescription(
      "Connections to dev-1 will close during the restart. Its disks and network addresses stay attached.",
    );
    await expect(close).toBeVisible();
    await expect(confirm(page)).toBeEnabled();
    await expect(review).toHaveCSS("background-color", scheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    const box = await review.boundingBox();
    expect(box.width).toBe(width === 320 ? 288 : 520);
    expect(box.x + box.width / 2).toBeCloseTo(width / 2);
    expect(box.y + box.height / 2).toBeCloseTo(450);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    await capture(page, mode);

    for (const control of [confirm(page), close, cancel]) {
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
    }
    await page.keyboard.press("Escape");
    await expect(review).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await open();
    await cancel.press("Enter");
    await expect(trigger).toBeFocused();
    await open();
    await close.click();
    await expect(trigger).toBeFocused();
    expect(await events(page)).toEqual(Array.from({ length: 3 }, () => [
      ["review", target(reference)], ["dismiss", target(reference)],
    ]).flat());

    await open();
    await page.reload();
    await expect(trigger).toBeVisible();
    await expect(review).toHaveCount(0);
    expect(await events(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("C34 sends the alternate Orb and preconditions once and hands off the accepted operation ID", async ({ page }) => {
  let accept;
  const pending = new Promise(resolve => { accept = resolve; });
  const requests = await mount(page, alternate, () => pending);
  await entry(page, alternateOrb.name).click();
  await expect(dialog(page)).toHaveAccessibleName(`Restart ${alternateOrb.name}?`);
  await expect(dialog(page)).toHaveAccessibleDescription(new RegExp(`Connections to ${alternateOrb.name}`));
  await confirm(page).click();
  const restarting = dialog(page).getByRole("button", { name: "Restarting…" });
  await expect(restarting).toBeDisabled();
  await restarting.press("Enter");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole("button", { name: "Cancel" })).toBeDisabled();
  await expect(dialog(page).getByRole("button", { name: "Close" })).toBeDisabled();
  expect(await events(page)).toEqual([["review", target(alternate)], ["restart", submission(alternate)]]);
  accept({ operationId: "operation-etl-7" });
  await expect(dialog(page)).toHaveCount(0);
  expect(await events(page)).toEqual([
    ["review", target(alternate)], ["restart", submission(alternate)], ["progress", "operation-etl-7"],
  ]);
  expect(requests).toEqual([]);
});

test("C34 preserves the review when the owner reports stale preconditions", async ({ page }) => {
  const failure = "The Orb changed. Refresh it before restarting.";
  const requests = await mount(page, alternate, async () => ({ failure }));
  const trigger = entry(page, alternateOrb.name);
  await trigger.click();
  await confirm(page).click();
  await expect(dialog(page).getByRole("alert")).toHaveText(failure);
  await expect(confirm(page)).toBeDisabled();
  await confirm(page).press("Enter");
  expect(await events(page)).toEqual([["review", target(alternate)], ["restart", submission(alternate)]]);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  expect(requests).toEqual([]);
});

test("C34 disables confirmation when the owner revokes permission while the review is open", async ({ page }) => {
  const requests = await mount(page, alternate);
  await entry(page, alternateOrb.name).click();
  await page.evaluate(() => globalThis.c34PermitRestart(false));
  await expect(dialog(page).getByRole("status")).toHaveText("You no longer have permission to restart this Orb.");
  await expect(confirm(page)).toBeDisabled();
  await confirm(page).press("Enter");
  expect(await events(page)).toEqual([["review", target(alternate)]]);
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Orbs (1)" })).toBeFocused();
  await expect(entry(page, alternateOrb.name)).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("C34 entry is absent for a viewer and when the Orb state cannot be restarted", async ({ page }) => {
  const nonRunning = ["pending", "failed", "unknown"].map(state => ({ ...alternateOrb, id: state, name: state, state }));
  const requests = await mount(page, {
    ...alternate, canRestart: false, page: { items: [alternateOrb, ...nonRunning], total_size: 4 },
    allowedByOrb: Object.fromEntries([alternateOrb, ...nonRunning].map(orb => [orb.id, ["restartOrb"]])),
  });
  await expect(page.getByRole("heading", { name: "Orbs (4)" })).toBeVisible();
  await expect(entry(page, alternateOrb.name)).toHaveCount(0);
  await page.evaluate(() => globalThis.c34PermitRestart(true));
  await expect(entry(page, alternateOrb.name)).toBeVisible();
  for (const orb of nonRunning) await expect(entry(page, orb.name)).toHaveCount(0);
  await expect(dialog(page)).toHaveCount(0);
  expect(await events(page)).toEqual([]);
  expect(requests).toEqual([]);
});
