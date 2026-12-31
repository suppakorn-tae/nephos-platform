// Exercises the N11 collection through the project DNS entry.
import { chooseOption } from "../choose-option.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../../", import.meta.url));
const fixturePath = "/test-n11/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(join(web, "out/index.html"), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [join(web, "tests/fixtures/dns-records.tsx")],
    bundle: true, jsx: "automatic", outdir: "/fixture-n11", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

async function mount(page, query = "") {
  await page.route("**/test-n11/fixture.js", route => route.fulfill({
    contentType: "text/javascript", body: assets.script,
  }));
  await page.route("**/test-n11/fixture.css", route => route.fulfill({
    contentType: "text/css", body: assets.css,
  }));
  await page.route(url => url.pathname === fixturePath, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U23-N11 DNS fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixturePath}fixture.css">
      <script defer src="${fixturePath}fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>`,
  }));
  await page.goto(fixturePath + query);
  await enter(page);
}

function enter(page) {
  return page.getByRole("link", { name: "DNS", exact: true }).press("Enter");
}

const panel = page => page.getByRole("region", { name: /^Records/ });
const filter = page => page.getByRole("searchbox", { name: "Filter records" });
const vpc = page => page.getByRole("combobox", { name: "VPC", exact: true });
const add = page => page.getByRole("button", { name: "Add record", exact: true });
const records = page => page.getByRole("table", { name: "DNS records" });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
});

test("N11 mounts from DNS, exposes keyboard controls and emits scoped action intents", async ({ page }) => {
  const actions = [];
  const reads = [];
  await page.exposeFunction("observeDnsAction", action => actions.push(action));
  await page.exposeFunction("observeDnsList", query => reads.push(query));
  await mount(page);
  await expect(page.locator(".dns-edit-hint")).toHaveCount(0);
  await expect(panel(page)).toHaveAccessibleName("Records (5)");
  await expect(page.getByRole("heading", { level: 1, name: "Records" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(vpc(page)).toBeFocused();
  await expect(vpc(page)).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Tab");
  await expect(add(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status", { name: "" }).filter({ hasText: "Add record requested" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(filter(page)).toBeFocused();
  const automatic = records(page).getByRole("row").filter({ hasText: "11.1.20.10.in-addr.arpa" });
  await expect(automatic.getByRole("button")).toHaveCount(1);
  await automatic.getByRole("button", { name: /^Copy/ }).press("Enter");
  await page.getByRole("button", { name: "Edit api.train-net" }).press("Enter");
  await page.getByRole("button", { name: "Delete api.train-net" }).press("Enter");
  const scope = { projectId: "project-ml", vpcId: "vpc-train" };
  await expect.poll(() => actions).toEqual([
    { ...scope, kind: "add" }, { ...scope, kind: "copy", recordId: "auto-ptr", value: "lb-1.train-net" },
    { ...scope, kind: "edit", recordId: "manual-cname" }, { ...scope, kind: "delete", recordId: "manual-cname" },
  ]);
  expect(reads).toEqual([{ ...scope, q: "", type: "", source: "", pageSize: 25 }]);
});

test("N11 keeps the selected scope on read failure and applies filter and column changes", async ({ page }) => {
  const reads = [];
  await page.exposeFunction("observeDnsList", query => reads.push(query));
  await mount(page, "?failure");
  await expect(page.getByRole("alert")).toContainText("dns-read-test");
  await page.getByRole("button", { name: "Retry" }).press("Enter");
  await expect(panel(page)).toHaveAccessibleName("Records (5)");
  expect(reads[1]).toEqual(reads[0]);
  await filter(page).fill("api");
  await expect(panel(page)).toHaveAccessibleName("Records (1)");
  await chooseOption(panel(page).getByRole("combobox", { name: "Type" }), "PTR");
  await expect(panel(page).getByRole("status")).toHaveText("No records match your filters.");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await chooseOption(panel(page).getByRole("combobox", { name: "Source" }), "user");
  await expect(panel(page)).toHaveAccessibleName("Records (3)");
  await records(page).getByRole("button", { name: "Sort by name" }).click();
  await expect(records(page).getByRole("columnheader", { name: "Sort by name" })).toHaveAttribute("aria-sort", "ascending");

  const columns = page.getByRole("button", { name: "Choose columns" });
  await columns.press("Enter");
  await page.getByRole("menuitemcheckbox", { name: "TTL" }).click();
  await expect(records(page).getByRole("columnheader", { name: "TTL" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(columns).toBeFocused();
  await chooseOption(vpc(page), "vpc-research");
  await expect(panel(page).getByRole("status")).toHaveText("No records match your filters.");
  await expect.poll(() => reads.at(-1)).toMatchObject({ vpcId: "vpc-research", source: "user", orderBy: "name asc" });
});

test("N11 follows alternate data, separate permissions and reload without mutation", async ({ page }) => {
  const actions = [];
  const requests = [];
  await page.exposeFunction("observeDnsAction", action => actions.push(action));
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });
  await mount(page, "?alternate");
  await expect(vpc(page)).toHaveAttribute("data-value", "vpc-edge");
  await expect(records(page)).toContainText("2001:db8::5");
  await expect(records(page)).toContainText("900");
  await expect(records(page)).toContainText("Jo");
  await expect(page.getByRole("button", { name: "Delete proxy.edge-net" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit proxy.edge-net" })).toHaveCount(0);
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(panel(page)).toContainText("2–2 of 2");
  await expect(page.getByRole("button", { name: "Edit owner.edge-net" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete owner.edge-net" })).toHaveCount(0);
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(panel(page)).toContainText("1–1 of 2");
  await chooseOption(page.getByRole("combobox", { name: "Rows per page" }), "25");
  await expect(panel(page)).toContainText("1–2 of 2");
  await page.reload();
  await expect(panel(page)).toHaveCount(0);
  await enter(page);
  await expect(panel(page)).toContainText("1–1 of 2");

  await page.goto(fixturePath + "?alternate&viewer");
  await enter(page);
  await expect(records(page)).toContainText("proxy.edge-net");
  await expect(page.getByRole("button", { name: /^(Add record|Edit |Delete )/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Copy proxy.edge-net" })).toBeVisible();
  expect(actions).toEqual([]);
  expect(requests).toEqual([]);
});

for (const [width, height, scheme] of [[1440, 900, "light"], [1440, 900, "dark"], [320, 640, "light"]]) {
  test(`N11 renders the collection at ${width}px in ${scheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await mount(page);
    await expect(add(page)).toBeVisible();
    await expect(records(page).getByRole("row")).toHaveCount(6);
    const box = await panel(page).boundingBox();
    if (width === 1440) {
      expect(box.x).toBe(80);
      expect(box.width).toBe(1336);
      expect(Math.abs(box.y - 201)).toBeLessThanOrEqual(5);
      const rows = await records(page).getByRole("row").all();
      for (const row of rows.slice(1)) {
        expect((await row.boundingBox()).height).toBe(40);
      }
    } else {
      const first = records(page).getByRole("row").nth(1);
      await expect(first.getByRole("cell", { name: "10.20.1.11" })).toBeVisible();
      expect(await first.evaluate(row => row.scrollWidth)).toBeLessThanOrEqual(box.width);
      expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    }
    await page.evaluate(() => globalThis.document.fonts.ready);
    const session = await page.context().newCDPSession(page);
    try {
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".dns-records h1", "Inter"], [".dns-panel tbody th code", "IBM Plex Mono"]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
      }
    } finally {
      await session.detach();
    }
    if (env.U23_N11_SCREENSHOTS) {
      await mkdir(env.U23_N11_SCREENSHOTS, { recursive: true });
      await page.getByRole("heading", { level: 1, name: "Records" }).evaluate(heading => heading.blur());
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: join(env.U23_N11_SCREENSHOTS, `U23-N11-${width}-${scheme}.png`), fullPage: width === 320,
      });
    }
  });
}

const editHint = page => page.locator(".dns-edit-hint:visible");

async function focusRecordEdit(page) {
  await page.getByRole("button", { name: "Copy 11.1.20.10.in-addr.arpa" }).focus();
  await page.keyboard.press("Tab");
  const edit = page.getByRole("button", { name: "Edit api.train-net" });
  await expect(edit).toBeFocused();
  await expect(edit).toHaveCSS("outline-style", "solid");
  await expect(editHint(page)).toHaveText("Edit record");
  return edit;
}

test("N32 enters from the DNS list, dismisses without moving focus and delegates row actions", async ({ page }) => {
  const actions = [];
  const requests = [];
  await page.exposeFunction("observeDnsAction", action => actions.push(action));
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });
  await mount(page, "?actions");
  await expect(editHint(page)).toHaveCount(0);
  const edit = await focusRecordEdit(page);
  const manual = records(page).getByRole("row").filter({ has: edit });
  const copy = manual.getByRole("button", { name: "Copy api.train-net" });
  const remove = manual.getByRole("button", { name: "Delete api.train-net" });
  await expect(copy).toBeVisible();
  await expect(remove).toBeVisible();
  await expect(records(page).getByRole("row").filter({ hasText: "10.20.1.11" }).getByRole("button")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(editHint(page)).toHaveCount(0);
  await expect(edit).toBeFocused();
  expect(actions).toEqual([]);
  await page.keyboard.press("Tab");
  await expect(copy).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(editHint(page)).toHaveText("Edit record");
  await page.keyboard.press("Enter");
  await copy.press("Enter");
  await remove.press("Enter");
  const scope = { projectId: "project-ml", vpcId: "vpc-train", recordId: "manual-cname" };
  await expect.poll(() => actions).toEqual([
    { ...scope, kind: "edit" }, { ...scope, kind: "copy", value: "lb-1.train-net" }, { ...scope, kind: "delete" },
  ]);
  await page.reload();
  await enter(page);
  await expect(manual).toBeVisible();
  await expect(editHint(page)).toHaveCount(0);
  expect(actions).toHaveLength(3);
  expect(requests).toEqual([]);
});

test("N32 follows alternate records and independent permissions", async ({ page }) => {
  const actions = [];
  await page.exposeFunction("observeDnsAction", action => actions.push(action));
  await mount(page, "?alternate&actions");
  await expect(records(page)).toContainText("2001:db8::5");
  await expect(page.getByRole("button", { name: "Delete proxy.edge-net" })).toBeVisible();
  await expect(page.locator(".dns-edit-hint")).toHaveCount(0);
  await page.getByRole("button", { name: "Next page" }).click();
  const edit = page.getByRole("button", { name: "Edit owner.edge-net" });
  await expect(page.getByRole("button", { name: "Delete owner.edge-net" })).toHaveCount(0);
  await edit.hover();
  await expect(editHint(page)).toHaveText("Edit record");
  await page.keyboard.press("Escape");
  await expect(editHint(page)).toHaveCount(0);
  await edit.press("Enter");
  await expect.poll(() => actions).toEqual([
    { kind: "edit", projectId: "project-edge", vpcId: "vpc-edge", recordId: "manual-label" },
  ]);

  await page.goto(fixturePath + "?alternate&viewer&actions");
  await enter(page);
  await expect(page.getByRole("button", { name: "Copy proxy.edge-net" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Add record|Edit |Delete )/ })).toHaveCount(0);
  await expect(page.locator(".dns-edit-hint")).toHaveCount(0);
});

for (const [width, height, scheme] of [[1440, 900, "light"], [1440, 900, "dark"], [320, 640, "light"]]) {
  test(`N32 aligns the focused Edit hint at ${width}px in ${scheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await mount(page, "?actions");
    const edit = await focusRecordEdit(page);
    const hint = await editHint(page).boundingBox();
    const button = await edit.boundingBox();
    const bounds = await panel(page).boundingBox();
    expect(hint.x).toBeGreaterThanOrEqual(bounds.x);
    expect(hint.x + hint.width).toBeLessThanOrEqual(bounds.x + bounds.width);
    expect(hint.x).toBeLessThan(button.x + button.width);
    expect(button.y - hint.y - hint.height).toBeGreaterThanOrEqual(0);
    expect(button.y - hint.y - hint.height).toBeLessThanOrEqual(6);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    if (width === 1440) {
      expect(bounds.x).toBe(80);
      expect(bounds.width).toBe(1336);
      expect(Math.abs(bounds.y - 201)).toBeLessThanOrEqual(5);
      expect((await records(page).getByRole("row").filter({ has: edit }).boundingBox()).height).toBe(40);
    }

    if (env.U23_N32_SCREENSHOTS) {
      await mkdir(env.U23_N32_SCREENSHOTS, { recursive: true });
      await page.evaluate(async () => {
        await globalThis.document.fonts.ready;
        globalThis.scrollTo(0, 0);
      });
      await page.screenshot({
        path: join(env.U23_N32_SCREENSHOTS, `U23-N32-${width}-${scheme}.png`), fullPage: width === 320,
      });
    }
  });
}
