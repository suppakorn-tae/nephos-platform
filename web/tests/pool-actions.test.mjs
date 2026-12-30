// Tests the A45 command contract and, with POOL_ACTIONS_URL or POOL_ACTIONS_EXPORT, the static export.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { join, resolve } from "node:path";
import process from "node:process";
import { URL } from "node:url";
import { transformSync } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiError, createClient } from "../data/client.ts";

const jsx = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier === "next/navigation" ? "next/navigation.js" : specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = transformSync(readFileSync(new URL(url), "utf8"), { loader: "tsx", jsx: "automatic" });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { PoolActions } = await import("../app/admin/pools/pool-actions.tsx");
const { PoolLimits } = await import("../app/admin/pools/pool-limits.tsx");
const { PoolsView } = await import("../app/admin/pools/pools-view.tsx");
jsx.deregister();

const tib = 1024 ** 4;
const makePool = (id, name, node, usage, size, promised, ratio, overrides = {}) => ({
  id, name, node: { id: node, name: node }, size_bytes: size * tib, used_bytes: Math.round(usage * size * tib),
  usage, promised_bytes: Math.round(promised * tib), disk_limit_gib: size * ratio * 1024,
  effective_disk_overcommit: ratio, effective_warn_pct: 80, effective_block_pct: 90,
  state: usage >= 0.9 ? "blocked" : usage >= 0.8 ? "warning" : "healthy", etag: '"v1"', ...overrides,
});
const examples = [
  makePool("p1", "amber-thin", "forge-1", 0.62, 2, 2.6, 2),
  makePool("p2", "copper-thin", "forge-2", 0.84, 1, 1.9, 2),
  makePool("p3", "iron-thin", "hestia", 0.41, 4, 3, 3, {
    warn_pct: 70, block_pct: 85, effective_warn_pct: 70, effective_block_pct: 85, disk_overcommit: 3,
  }),
  makePool("p4", "iron-thin", "atlas", 0.1, 1, 0.3, 2),
];
const alternate = makePool("p5", "sable-capacity-long-name", "other-node", 0.94, 8, 4, 1.5, { etag: undefined });

test("listStoragePools sends the list query and validates the returned page", async () => {
  const signal = new globalThis.AbortController().signal;
  const pool = examples[0];
  const page = { items: [pool], total_size: 2, next_page_token: null };
  const api = createClient(async (url, options) => {
    const request = new URL(url, "http://dashboard.test");
    assert.equal(request.pathname, "/api/v1/admin/storage-pools");
    assert.deepEqual(Object.fromEntries(request.searchParams), {
      page_size: "25", page_token: "cursor+/=", order_by: "name asc", node: "forge-1",
    });
    assert.equal(options.method, "GET");
    assert.equal(options.signal, signal);
    return globalThis.Response.json(page);
  });
  assert.deepEqual(await api.listStoragePools({
    page_size: 25, page_token: "cursor+/=", order_by: "name asc", node: "forge-1",
  }, signal), page);

  for (const malformed of [{ ...page, total_size: 0 }, { ...page, items: [{ ...pool, node: null }] }]) {
    const invalid = createClient(async () => globalThis.Response.json(malformed, { headers: { "X-Request-Id": "pools-invalid" } }));
    await assert.rejects(invalid.listStoragePools(),
      error => error instanceof ApiError && error.status === 0 && error.requestId === "pools-invalid");
  }
});

test("A45 labels permitted commands with the pool and node supplied by A8", () => {
  const render = (pool, permitted) => renderToStaticMarkup(createElement(PoolActions, { pool, permitted }));
  const emit = () => {};
  const full = render(examples[0], { edit: emit, refresh: emit, nodes: emit });
  for (const label of ["Edit pool limits", "Refresh pool", "View nodes"]) {
    assert.ok(full.includes(`aria-label="${label} for amber-thin on forge-1"`));
  }
  const limited = render(alternate, { refresh: emit });
  assert.match(limited, /Refresh pool for sable-capacity-long-name on other-node/);
  assert.doesNotMatch(limited, /Edit pool limits|View nodes|amber-thin/);
  assert.doesNotMatch(render(examples[0], {}), /<button/);
});

test("A8 renders the owner's rows, filters, cursor and permitted commands", () => {
  const commandsFor = pool => pool.etag ? { edit() {} } : { refresh() {} };
  const render = props => renderToStaticMarkup(createElement(PoolsView, {
    rows: [], filters: { text: "", node: "", nodes: [], active: false },
    cursor: { size: 10, offset: 10, pageNumber: 2, hasNext: false }, commandsFor, ...props,
  }));
  const html = render({
    read: { kind: "ready", page: { items: [examples[0], examples[2], alternate], total_size: 13 } },
    rows: [examples[2], alternate],
    filters: { text: "thin", node: "hestia", nodes: [["hestia", "Hestia rack"]], active: true },
    defaultsHref: "/admin/placement/",
  });
  for (const text of ["iron-thin", "sable-capacity-long-name", "41%", "94%", "1.64 of 4 TiB", "Blocked",
    "<strong>70%</strong>", "Refresh pool for sable-capacity-long-name on other-node", "Edit pool limits for iron-thin on hestia",
    'value="thin"', "Hestia rack", "11–13 of 13", 'aria-current="page">2', 'href="/admin/placement/"']) {
    assert.ok(html.includes(text), text);
  }
  assert.doesNotMatch(html, /Edit pool limits for sable|amber-thin|Refresh pool for iron-thin/);
  const refusal = render({ read: { kind: "failed", status: 403, requestId: "pools-denied" } });
  assert.match(refusal, /Storage pool access was refused/);
  assert.match(refusal, /pools-denied/);
  assert.doesNotMatch(refusal, /Edit pool limits|Edit defaults|sable-capacity/);
});

test("A46 keeps nonzero differences visible at the proposed logical limit", () => {
  const render = promised_bytes => renderToStaticMarkup(createElement(PoolLimits, {
    pool: { ...examples[0], promised_bytes }, draft: { warn_pct: "", block_pct: "", disk_overcommit: "1" },
    ratio: 1, messages: {}, loading: false, pending: false, canSave: true,
  }));
  assert.match(render(2 * tib + 1024 ** 3), /1 GiB over the proposed limit/);
  assert.match(render(2 * tib - 1024 ** 2), /1 MiB left under the proposed limit/);
  assert.match(render(2 * tib + 1), /1 B over the proposed limit/);
  assert.match(render(2 * tib), /0 TiB left under the proposed limit/);
});

const exportDir = process.env.POOL_ACTIONS_EXPORT;
const origin = process.env.POOL_ACTIONS_URL ?? (exportDir && "http://dashboard.test");
const screenshots = process.env.POOL_ACTIONS_SCREENSHOTS;
test("A8 mounts A45 with keyboard dismissal, theme and layout coverage, and read-only reloads",
  { skip: !origin && "Set POOL_ACTIONS_EXPORT to the web/out export", timeout: 90_000 }, async t => {
    const { chromium, expect } = await import("@playwright/test");
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const requests = [];
    const timestamp = "2026-12-22T02:00:00Z";
    const account = {
      id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", display_name: "Tae Kim", username: "tae",
      kind: "local", is_admin: true, created_at: timestamp,
    };
    const status = {
      status: "degraded", quorum: "holds", voters_up: 2, voters: 3, nodes_up: 3, nodes: 4,
      down: [{ node: { id: "atlas", name: "atlas" }, since: timestamp }], nephos_version: "0.3.0",
    };
    let rows = examples;
    let admin = true;
    let failure = false;

    for (const [name, colorScheme, width, height] of [
      ["light", "light", 1444, 904], ["dark", "dark", 1444, 904], ["narrow", "light", 390, 844],
    ]) {
      const page = await browser.newPage({ colorScheme, viewport: { width, height }, reducedMotion: "reduce" });
      if (exportDir) await page.route(`${origin}/**`, async route => {
        const pathname = new URL(route.request().url()).pathname;
        const path = resolve(exportDir, `.${pathname}`, ...(pathname.endsWith("/") ? ["index.html"] : []));
        try {
          await route.fulfill({ path });
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
          await route.fulfill({ status: 404, body: "Missing export asset" });
        }
      });
      await page.route("**/api/v1/**", async route => {
        const request = route.request();
        const pathname = new URL(request.url()).pathname;
        requests.push({ pathname, method: request.method() });
        switch (pathname) {
          case "/api/v1/auth/session":
            return route.fulfill({ json: { account, is_admin: admin, auth: "session", expires_at: timestamp } });
          case "/api/v1/me":
            return route.fulfill({ json: { account, can_create_projects: true,
              project_limit: { created_projects: 0, over_limit: false } } });
          case "/api/v1/admin/storage-pools":
            return failure ? route.fulfill({ status: 503, headers: { "X-Request-Id": "pools-fixture-503" }, json: {} })
              : route.fulfill({ json: { items: rows, total_size: rows.length } });
          case "/api/v1/admin/settings":
            return route.fulfill({ json: { placement: { disk_overcommit: 2 }, pools: { warn_pct: 80, block_pct: 90 } } });
          case "/api/v1/cluster/status":
            return route.fulfill({ json: status });
          case "/api/v1/admin/cluster":
            return route.fulfill({ json: { status, capacity: {} } });
          default:
            return route.fulfill({ status: 404, json: {} });
        }
      });

      await page.goto(new URL("/admin/pools/", origin).href);
      await expect(page.getByRole("heading", { name: "Storage pools", exact: true })).toBeVisible();
      await expect(page.getByRole("searchbox", { name: "Filter pools on this page" })).toBeVisible();
      const first = page.getByRole("row", { name: /amber-thin/ });
      await expect(first.getByText("62%")).toBeVisible();
      await expect(first.getByText("1.24 of 2 TiB")).toBeVisible();
      await expect(first.getByText("Healthy")).toBeVisible();
      const edit = first.getByRole("button", { name: /Edit pool limits/ });
      const refresh = first.getByRole("button", { name: /Refresh pool/ });
      const tooltip = first.locator(".pool-tooltip").filter({ hasText: "Edit pool limits" });
      await expect(first.getByRole("button", { name: /View nodes/ })).toBeVisible();
      await edit.focus();
      await expect(edit).toBeFocused();
      await expect(tooltip).toBeVisible();
      await expect(edit).toHaveCSS("outline-style", "solid");
      await expect(page.locator("html")).toHaveCSS("background-color",
        colorScheme === "dark" ? "rgb(19, 20, 22)" : "rgb(244, 245, 247)");
      assert.equal(await page.evaluate(() => globalThis.document.documentElement.scrollWidth), width);
      assert.ok(await edit.evaluate(button => {
        const bounds = button.getBoundingClientRect();
        return bounds.left >= 0 && bounds.right <= globalThis.innerWidth && bounds.width >= 44;
      }));
      await page.evaluate(() => globalThis.document.fonts.ready);
      if (screenshots) {
        const devtools = await page.context().newCDPSession(page);
        await devtools.send("DOM.enable");
        await devtools.send("CSS.enable");
        const { root } = await devtools.send("DOM.getDocument");
        const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".pools-title h1" });
        const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
        assert.ok(fonts.some(font => font.familyName.startsWith("Inter") && font.glyphCount > 0), JSON.stringify(fonts));
        await page.screenshot({ path: join(screenshots, `A45-${name}.png`), fullPage: true });
      }

      await page.keyboard.press("Escape");
      await expect(tooltip).toBeHidden();
      await expect(edit).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(refresh).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(edit).toBeFocused();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog", { name: "Pool limits" });
      await expect(dialog.getByText("amber-thin · forge-1")).toBeVisible();
      await expect(dialog.getByLabel("Warn at (%)")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(edit).toBeFocused();

      await page.reload();
      await expect(edit).toBeVisible();
      await expect(dialog).toBeHidden();

      if (name === "narrow") {
        rows = [alternate];
        await refresh.click();
        const changed = page.getByRole("row", { name: /sable-capacity-long-name/ });
        await expect(changed.getByText("94%")).toBeVisible();
        await expect(changed.getByText("Blocked")).toBeVisible();
        await expect(changed.getByRole("button", { name: /Edit pool limits/ })).toHaveCount(0);

        failure = true;
        await changed.getByRole("button", { name: /Refresh pool/ }).click();
        await expect(page.getByText("Storage pools could not be loaded.")).toBeVisible();
        await expect(page.getByText("pools-fixture-503")).toBeVisible();
        failure = false;
        await page.getByRole("button", { name: "Retry" }).click();
        await expect(changed).toBeVisible();

        admin = false;
        const listCalls = requests.filter(request => request.pathname === "/api/v1/admin/storage-pools").length;
        await page.reload();
        await expect(page.getByText("Storage pool access was refused.")).toBeVisible();
        await expect(changed).toHaveCount(0);
        assert.equal(requests.filter(request => request.pathname === "/api/v1/admin/storage-pools").length, listCalls);
      }
      await page.close();
    }
    assert.ok(requests.some(request => request.pathname === "/api/v1/admin/storage-pools"));
    assert.ok(requests.every(request => request.method === "GET"), JSON.stringify(requests));
  });
