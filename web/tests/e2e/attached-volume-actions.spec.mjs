// Exercises S36 in the storage list with owner-supplied Volume data and permissions.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

function row(name, kind, size_gib, used, orb, node, pool, snapshot_count, state = "ready") {
  return {
    id: `volume-${name}`, name, kind, size_gib, state, snapshot_count,
    used_bytes: Math.round(size_gib * 1024 ** 3 * used / 100),
    attachment: orb ? "in_use" : "detached",
    attached_to: orb ? { id: `orb-${orb}`, name: orb } : null,
    node: { id: `node-${node}`, name: node },
    pool: { id: `pool-${pool}`, name: pool },
    etag: `"revision-${name}"`,
  };
}

const reference = {
  projectId: "project-ml", projectName: "ml", pageSize: 25, orderBy: "name desc", mode: "ready", canWrite: true,
  rows: [
    row("dev-1-root", "root", 20, 62, "dev-1", "forge-1", "nvme-thin", 2),
    row("dev-1-data", "data", 100, 18, "dev-1", "forge-1", "nvme-thin", 1),
    row("train-data", "data", 500, 71, "train-3", "forge-1", "nvme-thin", 0),
    row("db-1-data", "data", 200, 44, "db-1", "forge-2", "ssd-thin", 1, "unknown"),
    row("scratch-old", "data", 50, 5, null, "hestia", "hdd-thin", 0),
  ],
  allowedByVolume: { "volume-train-data": ["edit", "grow", "takeSnapshot", "reviewDetach"] },
};

const path = "/project/volumes/";
const fixturePath = "/s36-fixture/";
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/volumes.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s36",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data) {
  const unexpected = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname === "/api" || pathname.startsWith("/api/")) {
      unexpected.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname.startsWith(fixturePath)) {
      const file = pathname.slice(fixturePath.length);
      return route.fulfill({ contentType: file.endsWith(".css") ? "text/css" : "text/javascript", body: assets[file] });
    }
    if (pathname === path) return route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>S36 Attached data volume actions</title>${styles}
        <link rel="stylesheet" href="${fixturePath}volumes.css">
        <style>
          .app-shell-search input { width: min(100%, 30rem); color: var(--header-text); background: var(--header-control); }
          @media (width < 48rem) { .app-shell-search { display: none; } }
        </style></head><body><div id="fixture"></div>
        <script>globalThis.s1Fixture = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
        <script defer src="${fixturePath}volumes.js"></script></body></html>`,
    });
    return route.continue();
  });
  await page.goto(path);
  return { unexpected, errors };
}

const events = page => page.evaluate(() => globalThis.s1Events);
const more = (page, name) => page.getByRole("button", { name: `More actions for ${name}`, exact: true });
const menuFor = (page, name) => page.getByRole("menu", { name: `More actions for ${name}`, exact: true });

for (const [capture, theme, width] of [["light", "light", 1444], ["dark", "dark", 1444], ["320", "light", 320]]) {
  test(`S36 ${capture} opens the attached data volume menu and hands off both scoped intents`, async ({ page }) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { unexpected, errors } = await mount(page, reference);
    await expect(page.getByRole("table", { name: "Volumes (5)" }).getByRole("row")).toHaveCount(6);
    const trigger = more(page, "train-data");
    const menu = menuFor(page, "train-data");
    const snapshot = menu.getByRole("menuitem", { name: "Take snapshot" });
    const detach = menu.getByRole("menuitem", { name: "Detach" });
    await expect(menu).toBeHidden();
    const anchor = await trigger.boundingBox();
    await trigger.click();
    await expect(menu.getByRole("menuitem")).toHaveText(["Take snapshot", "Detach"]);
    await expect(menu).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await expect(detach).toHaveCSS("color", theme === "dark" ? "rgb(242, 139, 130)" : "rgb(201, 48, 44)");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    const box = await menu.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(904);
    if (width === 320) {
      expect((await snapshot.boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect((await detach.boundingBox()).height).toBeGreaterThanOrEqual(44);
    } else {
      expect(box.width).toBeCloseTo(220, 0);
      expect(box.height).toBeCloseTo(84, 0);
      expect(box.x + box.width).toBeCloseTo(anchor.x + anchor.width, 0);
      expect(box.y).toBeCloseTo(anchor.y + anchor.height + 4, 0);
    }
    if (env.U32_S36_EVIDENCE_DIR) {
      await mkdir(env.U32_S36_EVIDENCE_DIR, { recursive: true });
      await page.evaluate(() => globalThis.document.fonts.ready);
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      const { nodeId } = await session.send("DOM.querySelector", {
        nodeId: root.nodeId, selector: ".s36-volume-menu [data-slot='dropdown-menu-item']",
      });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts).toContainEqual(expect.objectContaining({ familyName: "Inter Variable", isCustomFont: true }));
      await session.detach();
      await page.screenshot({ path: join(env.U32_S36_EVIDENCE_DIR, `S36-${capture}.png`) });
    }

    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(await events(page)).toEqual([]);

    await trigger.press("Enter");
    await expect(snapshot).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(trigger).toBeFocused();
    await trigger.press("Enter");
    await page.keyboard.press("ArrowDown");
    await expect(detach).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(trigger).toBeFocused();
    expect(await events(page)).toEqual([
      { kind: "takeSnapshot", projectId: "project-ml", volumeId: "volume-train-data" },
      { kind: "reviewDetach", projectId: "project-ml", volumeId: "volume-train-data" },
    ]);

    await trigger.press("Enter");
    await expect(menu).toBeVisible();
    await page.reload();
    await expect(trigger).toBeVisible();
    await expect(menu).toBeHidden();
    expect(await events(page)).toEqual([]);
    expect(unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("S36 follows per-volume permissions and preserves root protection and detached deletion", async ({ page }) => {
  const root = row("boot-disk", "root", 64, 25, "batch-4", "atlas", "fast", 3);
  const left = row("archive", "data", 384, 42, "batch-4", "atlas", "fast", 1);
  const right = row("workspace", "data", 100, 12, "batch-4", "atlas", "fast", 0);
  const viewOnly = row("retained", "data", 32, 4, "batch-4", "atlas", "fast", 0);
  const spare = row("spare", "data", 48, 12, null, "atlas", "fast", 0);
  const { unexpected, errors } = await mount(page, {
    ...reference, projectId: "project-rescue", projectName: "Rescue engineering",
    rows: [root, left, right, viewOnly, spare],
    allowedByVolume: {
      [root.id]: ["reviewDetach", "deleteVolume"],
      [left.id]: ["takeSnapshot"],
      [right.id]: ["reviewDetach"],
      [viewOnly.id]: [],
      [spare.id]: ["deleteVolume"],
    },
  });

  await more(page, left.name).press("Enter");
  const snapshotMenu = menuFor(page, left.name);
  await expect(snapshotMenu.getByRole("menuitem", { name: "Detach" })).toBeDisabled();
  await expect(snapshotMenu.getByRole("menuitem", { name: "Take snapshot" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(more(page, left.name)).toBeFocused();

  await more(page, right.name).press("Enter");
  const detachMenu = menuFor(page, right.name);
  await expect(detachMenu.getByRole("menuitem", { name: "Take snapshot" })).toBeDisabled();
  await expect(detachMenu.getByRole("menuitem", { name: "Detach" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(more(page, right.name)).toBeFocused();

  await more(page, viewOnly.name).press("Enter");
  for (const name of ["Take snapshot", "Detach"]) {
    await expect(menuFor(page, viewOnly.name).getByRole("menuitem", { name })).toBeDisabled();
  }
  await page.keyboard.press("Escape");

  await more(page, root.name).press("Enter");
  const rootMenu = menuFor(page, root.name);
  await expect(rootMenu.getByRole("menuitem", { name: "Detach" })).toHaveCount(0);
  await expect(rootMenu.getByRole("menuitem", { name: "Delete volume" })).toBeDisabled();
  await page.keyboard.press("Escape");

  await more(page, spare.name).press("Enter");
  const detachedMenu = menuFor(page, spare.name);
  await expect(detachedMenu.getByRole("menuitem", { name: "Detach" })).toHaveCount(0);
  await expect(detachedMenu.getByRole("menuitem", { name: "Delete volume" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(more(page, spare.name)).toBeFocused();
  expect(await events(page)).toEqual([
    { kind: "takeSnapshot", projectId: "project-rescue", volumeId: left.id },
    { kind: "reviewDetach", projectId: "project-rescue", volumeId: right.id },
    { kind: "reviewDelete", projectId: "project-rescue", volumeId: spare.id, ifMatch: spare.etag },
  ]);
  expect(unexpected).toEqual([]);
  expect(errors).toEqual([]);
});
