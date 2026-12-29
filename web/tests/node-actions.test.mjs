// Verifies A39 command inputs and exercises the mounted menu in the static dashboard export.
/* global document, innerWidth, getComputedStyle, matchMedia, localStorage */
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { chromium, expect } from "@playwright/test";
import { build } from "esbuild";

const id = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01";
const node = {
  id, name: "quartz", role: "voter", is_leader: true, health: "ready", leader_rank: 2,
  cpu_threads: 24, ram_mib: 65536, joined_at: "2026-10-18T09:00:00Z",
  certificate: { serial: "QUARTZ-42", renews_at: "2027-09-23T10:00:00Z" },
};
const second = {
  ...node, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", name: "willow",
  role: "compute", health: "unreachable", is_leader: false, cpu_threads: 8,
  certificate: undefined,
};
const labels = ["Node settings", "View storage pools", "View certificate"];
const screenshots = process.env.NODE_ACTIONS_SCREENSHOTS;
const exportRoot = fileURLToPath(new URL("../out/", import.meta.url));

test("commands follow the authorized detail response and its available fields", async () => {
  const bundle = await build({
    stdin: {
      loader: "tsx", resolveDir: fileURLToPath(new URL("../", import.meta.url)),
      contents: `
        import { renderToStaticMarkup } from "react-dom/server.edge";
        import { NodeActions } from "./app/admin/nodes/node-actions";
        import { permittedCommands } from "./app/admin/nodes/use-nodes";
        export { permittedCommands };
        export function render(node) {
          return renderToStaticMarkup(
            <NodeActions node={node} permitted={permittedCommands(node)} onCommand={() => {}} triggerRef={{ current: null }} />
          );
        }
      `,
    },
    bundle: true, jsx: "automatic", format: "esm", write: false,
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const { permittedCommands, render } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`);
  const fullMenu = render({ ...node, etag: '"quartz-v1"' });
  assert.match(fullMenu, /aria-label="Actions for quartz"/);
  assert.match(fullMenu, /Node settings.*View storage pools.*View certificate/);
  const limitedMenu = render(second);
  assert.match(limitedMenu, /aria-label="Actions for willow"/);
  assert.match(limitedMenu, /View storage pools/);
  assert.doesNotMatch(limitedMenu, /Node settings|View certificate/);
  assert.deepEqual(permittedCommands(), []);
});

const browserUnavailable = !existsSync(chromium.executablePath())
  || !existsSync(join(exportRoot, "admin/nodes/index.html"));
test("A39 on Node details follows its commands, focus, theme and viewport", {
  skip: browserUnavailable && !screenshots ? "requires a dashboard export and installed Chromium" : false,
}, async () => {
  const browser = await chromium.launch({ channel: "chromium" });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 }, colorScheme: "light", reducedMotion: "reduce",
    });
    const requests = [];
    let admin = true;
    let detailDenied = false;
    await page.route("http://a39.test/**", async route => {
      const request = route.request();
      const { pathname } = new URL(request.url());
      if (!pathname.startsWith("/api/")) {
        const asset = pathname.endsWith("/") ? pathname + "index.html" : pathname;
        const path = join(exportRoot, asset);
        return existsSync(path) ? route.fulfill({ path }) : route.fulfill({ status: 404 });
      }
      requests.push({ method: request.method(), pathname });
      if (pathname === "/api/v1/auth/session") return route.fulfill({
        json: { auth: "session", is_admin: admin, expires_at: "2028-12-01T00:00:00Z",
          account: { id, username: "operator", display_name: "Test Operator", kind: "local" } },
      });
      if (pathname === "/api/v1/admin/nodes") return route.fulfill({
        json: { items: [{ ...node, name: "quartz-in-list" }, second], total_size: 2 },
      });
      if (pathname === `/api/v1/admin/nodes/${id}`) {
        return detailDenied ? route.fulfill({ status: 403, json: {} })
          : route.fulfill({ json: node, headers: { ETag: '"quartz-v1"' } });
      }
      if (pathname === `/api/v1/admin/nodes/${second.id}`) return route.fulfill({ json: second });
      return route.fulfill({ status: 404 });
    });
    await page.goto("http://a39.test/admin/nodes/");
    const row = page.getByRole("button", { name: "quartz-in-list", exact: true });
    const detail = page.getByRole("region", { name: "quartz · Details", exact: true });
    await row.click();
    await expect(detail.getByRole("heading", { name: "quartz · Details" })).toBeFocused();
    const trigger = detail.getByRole("button", { name: "Actions for quartz" });
    const menu = page.getByRole("menu", { name: "Actions for quartz" });
    const items = menu.getByRole("menuitem");
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(items).toHaveText(labels);
    await expect(items.first()).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("ArrowUp");
    await expect(items.last()).toBeFocused();
    await page.keyboard.press("Home");
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Space");
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(menu).toBeHidden();
    await expect(detail.getByRole("button", { name: "Close", exact: true })).toBeFocused();
    await trigger.focus();
    await page.keyboard.press("Space");
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(menu).toBeVisible();
    await page.locator("main > p").first().click();
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    await expect(menu).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const devtools = await page.context().newCDPSession(page);
    await devtools.send("DOM.enable");
    await devtools.send("CSS.enable");
    const { root } = await devtools.send("DOM.getDocument");
    const { nodeId } = await devtools.send("DOM.querySelector", {
      nodeId: root.nodeId, selector: ".node-actions-menu .button-label",
    });
    const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
    assert.ok(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0));
    const light = await menu.evaluate(element => getComputedStyle(element).backgroundColor);
    if (screenshots) {
      await mkdir(screenshots, { recursive: true });
      await page.screenshot({ path: join(screenshots, "light-1440.png") });
    }
    await page.evaluate(() => {
      document.documentElement.dataset.theme = "dark";
      localStorage.setItem("nephos.theme", "dark");
    });
    await expect(menu).toBeVisible();
    assert.notEqual(await menu.evaluate(element => getComputedStyle(element).backgroundColor), light);
    if (screenshots) await page.screenshot({ path: join(screenshots, "dark-1440.png") });
    for (const width of [1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await trigger.scrollIntoViewIfNeeded();
      await expect.poll(async () => {
        const bounds = await menu.boundingBox();
        return bounds && bounds.x >= 0 && bounds.x + bounds.width <= width
          && bounds.y >= 0 && bounds.y + bounds.height <= 900;
      }).toBeTruthy();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.ok(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches));
    assert.ok((await items.first().boundingBox()).height >= 44);
    if (screenshots) await page.screenshot({ path: join(screenshots, "narrow-320.png") });

    const back = detail.getByRole("button", { name: "Back to node details" });
    await items.last().click();
    const certificate = page.getByRole("dialog", { name: "Node certificate" });
    await expect(certificate.getByRole("heading", { name: "Node certificate" })).toBeFocused();
    await expect(certificate.getByText("23 Sept 2027")).toBeVisible();
    await certificate.getByRole("button", { name: "Close", exact: true }).click();
    await expect(trigger).toBeFocused();
    await trigger.click();
    await items.first().click();
    const settings = page.getByRole("dialog", { name: "Node settings", exact: true });
    await expect(settings.getByRole("heading", { name: "Node settings", exact: true })).toBeFocused();
    await expect(settings.getByLabel("Leader rank")).toHaveValue("2");
    await settings.getByRole("button", { name: "Close", exact: true }).click();
    await expect(trigger).toBeFocused();
    await trigger.click();
    await items.nth(1).click();
    await expect(detail.getByRole("alert")).toContainText("Storage pools unavailable");
    await back.click();
    await expect(trigger).toBeFocused();
    await detail.getByRole("button", { name: "Close", exact: true }).click();
    await expect(row).toBeFocused();

    await page.getByRole("button", { name: "View and edit willow" }).click();
    const otherDetail = page.getByRole("region", { name: "willow · Details", exact: true });
    await expect(otherDetail.getByRole("heading", { name: "willow · Details" })).toBeFocused();
    await expect(otherDetail.getByRole("heading", { name: "Node settings", exact: true })).toHaveCount(0);
    await otherDetail.getByRole("button", { name: "Actions for willow" }).click();
    const otherMenu = page.getByRole("menu", { name: "Actions for willow" });
    await expect(otherMenu.getByRole("menuitem")).toHaveText(["View storage pools"]);
    await page.reload();
    await expect(row).toBeVisible();
    await expect(page.getByRole("button", { name: /Actions for/ })).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    detailDenied = true;
    await row.click();
    await expect(page.locator("main").getByRole("alert")).toContainText("Could not load node details");
    await expect(row).toBeFocused();
    await expect(trigger).toHaveCount(0);
    admin = false;
    await page.reload();
    await expect(page.locator("main").getByRole("alert")).toContainText("Only administrators can view nodes.");
    await expect(page.getByRole("button", { name: /Actions for/ })).toHaveCount(0);
    assert.equal(requests.filter(request => request.pathname === `/api/v1/admin/nodes/${id}`).length, 3);
    assert.deepEqual([...new Set(requests.map(request => request.method))], ["GET"]);
  } finally {
    await browser.close();
  }
});
