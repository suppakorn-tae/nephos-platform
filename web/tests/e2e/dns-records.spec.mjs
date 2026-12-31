// Exercises the DNS collection, row actions and editor through the project DNS entry.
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
const editor = page => page.getByRole("dialog", { name: "Edit DNS record" });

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

test("N33 delegates only explicit saves and keeps the draft through a stale response and refresh", async ({ page }) => {
  const updates = [];
  const requests = [];
  await page.exposeFunction("observeDnsUpdate", request => updates.push(request));
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });
  await mount(page, "?actions&editor&stale");
  const edit = await focusRecordEdit(page);
  await edit.press("Enter");
  const drawer = editor(page);
  const value = drawer.getByLabel("Value");
  const ttl = drawer.getByLabel("TTL in seconds");
  const save = drawer.getByRole("button", { name: "Save record" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByLabel("Name")).toHaveValue("api");
  await expect(drawer.getByLabel("Name")).toHaveAttribute("readonly", "");
  await expect(drawer).toContainText("CNAME");
  await expect(value).toHaveValue("lb-1.train-net");
  await expect(value).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(ttl).toBeFocused();
  await ttl.fill("86401");
  await expect(ttl).toHaveAttribute("aria-invalid", "true");
  await expect(save).toBeDisabled();
  await ttl.fill("720");
  await value.fill("lb-2.train-net");
  await value.press("Enter");
  const intent = { projectId: "project-ml", vpcId: "vpc-train", recordId: "manual-cname",
    ifMatch: '"dns-current"', body: { value: "lb-2.train-net", ttl: 720 } };
  await expect.poll(() => updates).toEqual([intent]);
  await expect(drawer.getByRole("alert")).toContainText("dns-edit-test");
  await expect(save).toBeDisabled();
  await value.press("Enter");
  expect(updates).toHaveLength(1);
  await drawer.getByRole("button", { name: "Refresh record" }).press("Enter");
  await expect(value).toHaveValue("lb-2.train-net");
  await expect(ttl).toHaveValue("720");
  await save.press("Enter");
  await expect.poll(() => updates).toEqual([intent, { ...intent, ifMatch: '"dns-fresh"' }]);
  await expect(drawer).toHaveCount(0);
  await expect(edit).toBeFocused();
  await expect(records(page)).toContainText("lb-1.train-net");

  await edit.press("Enter");
  await value.fill("unsaved.train-net");
  await page.reload();
  await enter(page);
  await expect(drawer).toHaveCount(0);
  await edit.press("Enter");
  await expect(value).toHaveValue("lb-1.train-net");
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(edit).toBeFocused();
  expect(updates).toHaveLength(2);
  expect(requests).toEqual([]);
});

test("N33 follows alternate record data and a revoked edit permission", async ({ page }) => {
  const updates = [];
  await page.exposeFunction("observeDnsUpdate", request => updates.push(request));
  await mount(page, "?alternate&editor&revoked");
  await page.getByRole("button", { name: "Next page" }).click();
  const edit = page.getByRole("button", { name: "Edit owner.edge-net" });
  await edit.press("Enter");
  const drawer = editor(page);
  const close = drawer.getByRole("button", { name: "Close edit DNS record" });
  await expect(close).toBeFocused();
  await expect(drawer).toContainText("edge-net");
  await expect(drawer).toContainText("TXT");
  await expect(drawer.getByLabel("Name")).toHaveValue("owner");
  await expect(drawer.getByLabel("Value")).toHaveValue("edge team");
  await expect(drawer.getByLabel("Value")).toHaveAttribute("readonly", "");
  await expect(drawer.getByLabel("TTL in seconds")).toHaveValue("120");
  await expect(drawer.getByRole("status")).toContainText("You don’t have permission");
  await expect(drawer.getByRole("button", { name: "Save record" })).toBeDisabled();
  await drawer.getByRole("button", { name: "Cancel" }).press("Enter");
  await expect(drawer).toHaveCount(0);
  await expect(edit).toBeFocused();
  expect(updates).toEqual([]);
});

for (const [width, height, scheme] of [[1440, 900, "light"], [1440, 900, "dark"], [320, 640, "light"]]) {
  test(`N33 fits the reference drawer at ${width}px in ${scheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await mount(page, "?editor");
    await page.getByRole("button", { name: "Edit api.train-net" }).press("Enter");
    const drawer = editor(page);
    const save = drawer.getByRole("button", { name: "Save record" });
    const value = drawer.getByLabel("Value");
    await expect(value).toBeFocused();
    await value.fill("lb-2.train-net");
    await expect(drawer.getByLabel("TTL in seconds")).toHaveValue("300");
    await expect(drawer.getByText(/Clients may continue using the old value/)).toBeInViewport({ ratio: 1 });
    await expect(save).toBeInViewport();
    const box = await drawer.boundingBox();
    expect(box).toEqual({ x: Math.max(0, width - 520), y: 48, width: Math.min(width, 520), height: height - 48 });
    expect(await drawer.evaluate(element => element.scrollWidth === element.clientWidth)).toBe(true);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    expect(await drawer.evaluate(element => {
      const channels = globalThis.getComputedStyle(element).backgroundColor.match(/\d+/g)?.slice(0, 3).map(Number);
      return channels?.every(channel => channel < 128);
    })).toBe(scheme === "dark");
    if (env.U23_N33_SCREENSHOTS) {
      await mkdir(env.U23_N33_SCREENSHOTS, { recursive: true });
      await page.evaluate(() => globalThis.document.fonts.ready);
      await page.mouse.move(0, 0);
      await page.screenshot({ path: join(env.U23_N33_SCREENSHOTS, `U23-N33-${width}-${scheme}.png`) });
    }
  });
}

const deletion = page => page.getByRole("alertdialog", { name: /^Delete / });
const remove = (page, name = "api.train-net") => page.getByRole("button", { name: `Delete ${name}` });

test("N34 reviews the selected record, restores focus on dismissal and delegates only explicit confirmation", async ({ page }) => {
  const actions = [];
  const deletes = [];
  const requests = [];
  await page.exposeFunction("observeDnsAction", action => actions.push(action));
  await page.exposeFunction("observeDnsDelete", request => deletes.push(request));
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });
  await mount(page, "?deletion&stale");
  const dialog = deletion(page);
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  const close = dialog.getByRole("button", { name: "Close" });
  const confirm = dialog.getByRole("button", { name: "Delete record" });
  await expect(dialog).toHaveCount(0);
  await remove(page).press("Enter");
  await expect(dialog).toHaveAccessibleDescription(
    "This removes the manual CNAME. The A and PTR records created for lb-1 stay in place.",
  );
  await expect(dialog).toHaveAccessibleName("Delete api.train-net?");
  await expect(cancel).toBeFocused();
  await expect(cancel).toHaveCSS("outline-style", "solid");
  await expect(close).toBeVisible();
  await expect(confirm).toBeVisible();
  await expect.poll(() => actions).toEqual([
    { kind: "delete", projectId: "project-ml", vpcId: "vpc-train", recordId: "manual-cname" },
  ]);
  await page.keyboard.press("Tab");
  await expect(confirm).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(remove(page)).toBeFocused();

  await remove(page).press("Enter");
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(remove(page)).toBeFocused();
  await remove(page).click();
  await close.click();
  await expect(dialog).toHaveCount(0);
  await expect(remove(page)).toBeFocused();
  await remove(page).press("Enter");
  await page.reload();
  await enter(page);
  await expect(dialog).toHaveCount(0);
  expect(deletes).toEqual([]);

  await remove(page).press("Enter");
  await confirm.press("Enter");
  const intent = { projectId: "project-ml", vpcId: "vpc-train", recordId: "manual-cname", ifMatch: '"dns-delete-current"' };
  await expect.poll(() => deletes).toEqual([intent]);
  await expect(dialog.getByRole("alert")).toContainText("dns-delete-test");
  await expect(confirm).toBeDisabled();
  await confirm.press("Enter");
  expect(deletes).toHaveLength(1);
  await dialog.getByRole("button", { name: "Refresh record" }).press("Enter");
  await expect(confirm).toBeEnabled();
  expect(deletes).toHaveLength(1);
  await confirm.press("Enter");
  await expect.poll(() => deletes).toEqual([intent, { ...intent, ifMatch: '"dns-delete-fresh"' }]);
  await expect(dialog).toHaveCount(0);
  await expect(remove(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Records" })).toBeFocused();
  await expect(records(page)).toContainText("lb-1.train-net");
  await expect(records(page)).toContainText("11.1.20.10.in-addr.arpa");
  expect(requests).toEqual([]);
});

test("N34 follows alternate record data and current delete permission", async ({ page }) => {
  const deletes = [];
  await page.exposeFunction("observeDnsDelete", request => deletes.push(request));
  await mount(page, "?alternate&deletion&revoked");
  const trigger = remove(page, "proxy.edge-net");
  await trigger.press("Enter");
  const dialog = deletion(page);
  await expect(dialog).toHaveAccessibleName("Delete proxy.edge-net?");
  await expect(dialog).toHaveAccessibleDescription("This removes the manual AAAA. Automatic A and PTR records stay in place.");
  await expect(dialog.getByRole("status")).toContainText("You don’t have permission");
  const confirm = dialog.getByRole("button", { name: "Delete record" });
  await expect(confirm).toBeDisabled();
  await confirm.press("Enter");
  await dialog.getByRole("button", { name: "Cancel" }).press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await page.goto(fixturePath + "?alternate&deletion&viewer");
  await enter(page);
  await expect(trigger).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
  expect(deletes).toEqual([]);
});

for (const [width, height, scheme] of [[1440, 900, "light"], [1440, 900, "dark"], [320, 640, "light"]]) {
  test(`N34 fits the reference confirmation at ${width}px in ${scheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await mount(page, "?deletion");
    await remove(page).press("Enter");
    const dialog = deletion(page);
    const cancel = dialog.getByRole("button", { name: "Cancel" });
    const confirm = dialog.getByRole("button", { name: "Delete record" });
    await expect(cancel).toBeFocused();
    await expect(cancel).toBeInViewport({ ratio: 1 });
    await expect(confirm).toBeInViewport({ ratio: 1 });
    await expect(confirm).toHaveAttribute("data-variant", "destructive");
    const box = await dialog.boundingBox();
    expect(box.x + box.width / 2).toBeCloseTo(width / 2, 0);
    expect(box.y + box.height / 2).toBeCloseTo(height / 2, 0);
    expect((await cancel.boundingBox()).x).toBeLessThan((await confirm.boundingBox()).x);
    if (width === 1440) {
      expect(box.width).toBe(520);
      expect(Math.abs(box.height - 185)).toBeLessThanOrEqual(12);
    }
    expect(await dialog.evaluate(element => element.scrollWidth === element.clientWidth)).toBe(true);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    expect(await dialog.evaluate(element => {
      const channels = globalThis.getComputedStyle(element).backgroundColor.match(/\d+/g)?.slice(0, 3).map(Number);
      return channels?.every(channel => channel < 128);
    })).toBe(scheme === "dark");

    if (env.U23_N34_SCREENSHOTS) {
      await mkdir(env.U23_N34_SCREENSHOTS, { recursive: true });
      await page.evaluate(async () => {
        await globalThis.document.fonts.ready;
        globalThis.scrollTo(0, 0);
      });
      await page.mouse.move(0, 0);
      await page.screenshot({ path: join(env.U23_N34_SCREENSHOTS, `U23-N34-${width}-${scheme}.png`) });
    }
  });
}

const automaticDrawer = page => page.getByRole("dialog", { name: "Automatic DNS record" });
const automaticEntry = (page, name = "lb-1.train-net") => page.getByRole("button", { name: `View details for ${name}` });
const automaticGuidance = "Change the associated workload to update this record. Its reverse record follows the address.";

test("N35 opens from an automatic row and delegates explicit, scoped navigation", async ({ page }) => {
  const opens = [];
  const nextSteps = [];
  const mutations = [];
  await page.exposeFunction("observeAutomaticDnsOpen", target => opens.push(target));
  await page.exposeFunction("observeAutomaticDnsNextStep", target => nextSteps.push(target));
  page.on("request", request => {
    if (!["GET", "HEAD"].includes(request.method())) mutations.push(request.url());
  });
  await mount(page, "?automatic");
  const entry = automaticEntry(page);
  const drawer = automaticDrawer(page);
  const close = drawer.getByRole("button", { name: "Close", exact: true });
  const next = drawer.getByRole("button", { name: "Next step" });
  const target = { projectId: "project-ml", vpcId: "vpc-train", recordId: "auto-a" };

  await expect(automaticEntry(page, "api.train-net")).toHaveCount(0);
  await expect(drawer).toHaveCount(0);
  await filter(page).fill("lb-1");
  await entry.press("Enter");
  await expect(drawer).toHaveAccessibleDescription(automaticGuidance);
  await expect(drawer.locator("dd")).toHaveText(["lb-1.train-net", "A", "10.20.1.11", "Automatic"]);
  await expect(close).toBeFocused();
  await expect(close).toHaveCSS("outline-style", "solid");
  await expect(next).toBeVisible();
  await expect.poll(() => opens).toEqual([target]);
  expect(nextSteps).toEqual([]);
  await page.keyboard.press("Tab");
  await expect(next).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(entry).toBeFocused();
  await expect(filter(page)).toHaveValue("lb-1");

  await entry.press("Enter");
  await close.press("Enter");
  await expect(drawer).toHaveCount(0);
  await expect(entry).toBeFocused();
  await entry.press("Enter");
  await page.reload();
  await enter(page);
  await expect(drawer).toHaveCount(0);
  expect(nextSteps).toEqual([]);
  expect(opens).toHaveLength(3);

  await entry.press("Enter");
  await next.press("Enter");
  await expect.poll(() => nextSteps).toEqual([target]);
  await expect(drawer).toHaveCount(0);
  await expect(entry).toBeFocused();
  expect(mutations).toEqual([]);
});

test("N35 follows a different automatic record and keeps the viewer exit available", async ({ page }) => {
  const nextSteps = [];
  await page.exposeFunction("observeAutomaticDnsNextStep", target => nextSteps.push(target));
  await mount(page, "?automatic&alternate&viewer");
  const entry = automaticEntry(page, "40.2.0.192.in-addr.arpa");
  await entry.press("Enter");
  const drawer = automaticDrawer(page);
  await expect(drawer.locator("dd")).toHaveText([
    "40.2.0.192.in-addr.arpa", "PTR", "worker-with-a-long-hostname.edge-net", "Automatic",
  ]);
  const next = drawer.getByRole("button", { name: "Next step" });
  await expect(next).toBeDisabled();
  await next.press("Enter");
  await drawer.getByRole("button", { name: "Dismiss automatic DNS record" }).press("Enter");
  await expect(drawer).toHaveCount(0);
  await expect(entry).toBeFocused();
  expect(nextSteps).toEqual([]);
});

for (const [width, height, scheme] of [[1440, 900, "light"], [1440, 900, "dark"], [320, 640, "light"]]) {
  test(`N35 fits the reference drawer at ${width}px in ${scheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    const narrow = width === 320;
    await mount(page, narrow ? "?automatic&alternate" : "?automatic");
    await automaticEntry(page, narrow ? "40.2.0.192.in-addr.arpa" : undefined).press("Enter");
    const drawer = automaticDrawer(page);
    const close = drawer.getByRole("button", { name: "Close", exact: true });
    await expect(close).toBeFocused();
    await expect(close).toBeInViewport({ ratio: 1 });
    await expect(drawer.getByRole("button", { name: "Next step" })).toBeInViewport({ ratio: 1 });
    await expect(drawer.getByText(automaticGuidance)).toBeInViewport({ ratio: 1 });
    expect(await drawer.boundingBox()).toEqual({
      x: Math.max(0, width - 520), y: 48, width: Math.min(width, 520), height: height - 48,
    });
    expect(await drawer.evaluate(element => element.scrollWidth === element.clientWidth)).toBe(true);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    expect(await drawer.evaluate(element => {
      const channels = globalThis.getComputedStyle(element).backgroundColor.match(/\d+/g)?.slice(0, 3).map(Number);
      return channels?.every(channel => channel < 128);
    })).toBe(scheme === "dark");

    await page.evaluate(() => globalThis.document.fonts.ready);
    const session = await page.context().newCDPSession(page);
    try {
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".dns-automatic-record h2", "Inter"], [".dns-automatic-body code", "IBM Plex Mono"]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
      }
    } finally {
      await session.detach();
    }
    if (env.U23_N35_SCREENSHOTS) {
      await mkdir(env.U23_N35_SCREENSHOTS, { recursive: true });
      await page.mouse.move(0, 0);
      await page.screenshot({ path: join(env.U23_N35_SCREENSHOTS, `U23-N35-${width}-${scheme}.png`) });
    }
  });
}
