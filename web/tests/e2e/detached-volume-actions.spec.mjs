// Checks U31-S35 in the storage list with owner-supplied Volume data and permissions.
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
  allowedByVolume: { "volume-scratch-old": ["edit", "attach", "grow", "takeSnapshot", "deleteVolume"] },
};

const path = "/project/volumes/";
const fixturePath = "/s35-fixture/";
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/volumes.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s35",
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
        <title>S35 Detached volume actions</title>${styles}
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

for (const [capture, theme, width] of [["light", "light", 1444], ["dark", "dark", 1444], ["narrow", "dark", 320]]) {
  test(`S35 ${capture} opens from the detached row and returns focus on exit`, async ({ page }) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { unexpected, errors } = await mount(page, reference);
    const trigger = more(page, "scratch-old");
    const row = page.getByRole("row").filter({ has: trigger });
    await expect(row).toContainText("50 GiB");
    await expect(row.getByRole("button", { name: "Attach scratch-old" })).toBeEnabled();

    const menu = menuFor(page, "scratch-old");
    const items = menu.getByRole("menuitem");
    await expect(menu).toBeHidden();
    await trigger.click();
    await expect(items).toHaveText(["Grow", "Take snapshot", "Delete volume"]);
    await expect(menu).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    await expect(items.last()).toHaveCSS("color", theme === "dark" ? "rgb(242, 139, 130)" : "rgb(201, 48, 44)");

    const box = await menu.boundingBox();
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(904);
    if (width === 320) {
      for (const item of await items.all()) expect((await item.boundingBox()).height).toBeGreaterThanOrEqual(44);
    } else {
      const anchor = await trigger.boundingBox();
      expect(box.width).toBeCloseTo(220, 0);
      expect(box.height).toBeCloseTo(118, 0);
      expect(box.x + box.width).toBeCloseTo(anchor.x + anchor.width, 0);
      expect(box.y).toBeCloseTo(anchor.y + anchor.height + 4, 0);
    }

    if (env.U31_S35_EVIDENCE_DIR) {
      await mkdir(env.U31_S35_EVIDENCE_DIR, { recursive: true });
      await page.evaluate(() => globalThis.document.fonts.ready);
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      const { nodeId } = await session.send("DOM.querySelector", {
        nodeId: root.nodeId, selector: ".s35-volume-menu [data-slot='dropdown-menu-item']",
      });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts).toContainEqual(expect.objectContaining({ familyName: "Inter Variable", isCustomFont: true }));
      await session.detach();
      await page.screenshot({ path: join(env.U31_S35_EVIDENCE_DIR, `S35-${capture}.png`) });
    }

    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(await events(page)).toEqual([]);

    const expected = [];
    for (const [index, kind] of ["grow", "takeSnapshot", "reviewDelete"].entries()) {
      await trigger.press("Enter");
      await expect(items.first()).toBeFocused();
      for (let step = 0; step < index; step++) await page.keyboard.press("ArrowDown");
      await expect(items.nth(index)).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(menu).toBeHidden();
      await expect(trigger).toBeFocused();
      expected.push({
        kind, projectId: "project-ml", volumeId: "volume-scratch-old",
        ...(kind === "reviewDelete" && { ifMatch: '"revision-scratch-old"' }),
      });
      await expect.poll(() => events(page)).toEqual(expected);
    }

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

test("S35 follows per-volume permissions and requires a revision for deletion", async ({ page }) => {
  const archive = row("archive-ssd", "data", 384, 42, null, "atlas", "fast", 3);
  const retained = row("retained", "data", 32, 4, null, "atlas", "fast", 0);
  const stale = { ...row("old-import", "data", 48, 12, null, "atlas", "fast", 0), etag: undefined };
  const { unexpected, errors } = await mount(page, {
    ...reference, projectId: "project-rescue", projectName: "Rescue engineering", canWrite: false,
    rows: [archive, retained, stale],
    allowedByVolume: { [archive.id]: ["takeSnapshot"], [stale.id]: ["deleteVolume"] },
  });

  const trigger = more(page, archive.name);
  const archiveRow = page.getByRole("row").filter({ has: trigger });
  await expect(archiveRow).toContainText("384 GiB");
  await expect(archiveRow).toContainText("atlas");
  await expect(archiveRow.getByRole("button", { name: "Attach archive-ssd" })).toBeHidden();
  await trigger.press("Enter");
  const menu = menuFor(page, archive.name);
  await expect(menu.getByRole("menuitem", { name: "Grow" })).toBeDisabled();
  await expect(menu.getByRole("menuitem", { name: "Delete volume" })).toBeDisabled();
  await expect(menu.getByRole("menuitem", { name: "Take snapshot" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(trigger).toBeFocused();

  for (const volume of [retained, stale]) {
    const opener = more(page, volume.name);
    await opener.press("Enter");
    const denied = menuFor(page, volume.name);
    await expect(denied.getByRole("menuitem", { disabled: true })).toHaveCount(3);
    await page.keyboard.press("Escape");
    await expect(opener).toBeFocused();
  }
  expect(await events(page)).toEqual([
    { kind: "takeSnapshot", projectId: "project-rescue", volumeId: archive.id },
  ]);
  expect(unexpected).toEqual([]);
  expect(errors).toEqual([]);
});
