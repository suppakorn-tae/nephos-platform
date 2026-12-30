/* global document, innerWidth, Response, getComputedStyle */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { env } from "node:process";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { compileFunction } from "node:vm";
import { build } from "esbuild";
import { chromium, expect } from "@playwright/test";
import { createClient } from "../data/client.ts";

const id = n => `0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b${String(n).padStart(2, "0")}`;
const now = "2026-12-28T12:00:00Z";
const nodes = ["forge-1", "forge-2", "hestia", "atlas"].map((name, index) => ({ id: id(index + 20), name }));
const range = (n, cidr, label, conflicting_vpcs) => ({ id: id(n), cidr, label, conflicting_vpcs, created_at: now });
const home = {
  id: id(10), name: "home-lan", subnet_cidr: "10.10.40.0/24", range_start: "10.10.40.100", range_end: "10.10.40.199",
  nodes, bindings: nodes.map(node => ({ node_id: node.id, interface: "enp3s0" })),
  in_use: 14, size: 100, is_default: true, etag: '"home"',
};
const lab = {
  ...home, id: id(11), name: "lab-net", subnet_cidr: "10.10.60.0/23", range_start: "10.10.60.10", range_end: "10.10.60.59",
  nodes: [nodes[0], nodes[2]], bindings: [home.bindings[0], home.bindings[2]],
  in_use: 0, size: 50, is_default: false, etag: '"lab-1"',
};
const old = range(4, "192.168.50.0/24", "Old lab LAN", [{ id: id(32), name: "lab-legacy" }]);

test("client binds all eight operations and keeps concurrency headers outside JSON", async () => {
  const calls = [];
  const responses = [
    Response.json({ items: [old], total_size: 1 }), Response.json(old, { headers: { ETag: '"range"' } }),
    Response.json({ items: [lab], total_size: 1 }), Response.json(lab, { headers: { ETag: '"pool"' } }),
    Response.json(old, { status: 201 }), new Response(null, { status: 204 }),
    Response.json(lab, { headers: { ETag: '"pool-2"' } }), new Response(null, { status: 204 }),
  ];
  const api = createClient(async (url, options) => {
    calls.push([url, options.method, options.headers, options.body && JSON.parse(options.body)]);
    return responses.shift();
  });
  assert.equal((await api.listReservedRanges({ page_token: "a+b" })).items[0].cidr, old.cidr);
  assert.equal((await api.getReservedRange({ range: old.id })).etag, '"range"');
  assert.equal((await api.listAdminIpPools()).items[0].name, lab.name);
  assert.equal((await api.getIpPool({ ip_pool: lab.id })).etag, '"pool"');
  await api.createReservedRange({ cidr: old.cidr, label: old.label, idempotency_key: "create-one" });
  assert.equal(await api.deleteReservedRange({ range: old.id, etag: '"range"' }), undefined);
  assert.equal((await api.updateIpPool({ ip_pool: lab.id, etag: '"pool"', is_default: true })).etag, '"pool-2"');
  assert.equal(await api.deleteIpPool({ ip_pool: lab.id, etag: '"pool-2"' }), undefined);
  const ranges = "/api/v1/admin/reserved-ranges";
  const pools = "/api/v1/admin/ip-pools";
  assert.deepEqual(calls, [
    [ranges + "?page_token=a%2Bb", "GET", {}, undefined],
    [ranges + "/" + old.id, "GET", {}, undefined],
    [pools, "GET", {}, undefined],
    [pools + "/" + lab.id, "GET", {}, undefined],
    [ranges, "POST", { "Content-Type": "application/json", "Idempotency-Key": "create-one" }, { cidr: old.cidr, label: old.label }],
    [ranges + "/" + old.id, "DELETE", { "If-Match": '"range"' }, undefined],
    [pools + "/" + lab.id, "PATCH", { "Content-Type": "application/merge-patch+json", "If-Match": '"pool"' }, { is_default: true }],
    [pools + "/" + lab.id, "DELETE", { "If-Match": '"pool-2"' }, undefined],
  ]);
});

test("client rejects a detail for a different identity and malformed list rows", async () => {
  const api = createClient(async () => Response.json(lab));
  await assert.rejects(api.getIpPool({ ip_pool: home.id }), /Invalid response/);
  const malformed = createClient(async () => Response.json({ items: [{ ...lab, nodes: [null] }] }));
  await assert.rejects(malformed.listAdminIpPools(), /Invalid response/);
});

test("rendered panels and controls follow supplied resources and access state", async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import { createElement } from "react";
        import { renderToStaticMarkup } from "react-dom/server";
        import { NetworkSettingsView } from "./app/admin/network/network-settings-view";
        import { writeBlock } from "./app/admin/network/use-network-settings";
        export { writeBlock };
        export const render = props => renderToStaticMarkup(createElement(NetworkSettingsView, props));
      `,
      resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    },
    bundle: true, format: "cjs", platform: "node", jsx: "automatic", write: false,
    loader: { ".css": "empty" },
  });
  const fixture = { exports: {} };
  const loadFixture = compileFunction(bundle.outputFiles[0].text, ["module", "require"], { filename: "network-settings-fixture.cjs" });
  loadFixture(fixture, createRequire(import.meta.url));
  const { render, writeBlock } = fixture.exports;
  const content = render({ lists: { ranges: [old], pools: [home, lab] }, busy: false });
  for (const value of ["Add range", "Add pool", old.cidr, old.label, "lab-legacy", "14 of 100", lab.subnet_cidr,
    "Edit pool lab-net", "Make lab-net the default pool", "Delete pool lab-net", "Remove reservation"]) {
    assert.ok(content.includes(value), value);
  }
  const other = { ...lab, name: "training", nodes: [nodes[3]], in_use: 9, size: 9, is_default: true };
  const changed = render({ lists: { ranges: [], pools: [other] }, busy: false });
  for (const value of ["No reserved ranges.", "training", "atlas", "9 of 9", "Default"]) assert.ok(changed.includes(value), value);
  assert.doesNotMatch(changed, /Old lab LAN|lab-legacy|Make training the default pool/);
  const denied = render({ busy: false, error: "Only administrators can manage network settings." });
  assert.match(denied, /Only administrators can manage network settings/);
  assert.doesNotMatch(denied, /<table|Add range|Add pool/);
  assert.match(writeBlock({ kind: "delete-pool", pool: home }), /allocated addresses/);
  assert.match(writeBlock({ kind: "delete-pool", pool: { ...other, is_default: false } }), /allocated addresses/);
  assert.match(writeBlock({ kind: "delete-pool", pool: { ...lab, is_default: true } }), /another default/);
  assert.match(writeBlock({ kind: "remove-range", range: old }), /current version/);
  assert.equal(writeBlock({ kind: "delete-pool", pool: lab }), undefined);
});

// Run after the static export with an installed Chromium and A19_SCREENSHOTS set.
const evidence = env.A19_SCREENSHOTS;
const exportRoot = new URL("../out/", import.meta.url);
const mime = { html: "text/html", txt: "text/plain", js: "text/javascript", css: "text/css", woff2: "font/woff2" };

test("exported A19 entry, keyboard, recovery, permission changes and layout", { skip: !evidence }, async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1444, height: 904 }, colorScheme: "light" });
  page.setDefaultTimeout(8000);
  const writes = [];
  const details = [];
  let reads = 0;
  let admin = true;
  let pool = { ...lab };
  let stalePatch = true;
  let rangeTag = '"range-1"';
  let rangeRows = [
    range(1, "10.10.40.0/24", "Home LAN, pool home-lan"),
    range(2, "10.10.60.0/23", "Lab LAN, pool lab-net"),
    range(3, "100.64.0.0/10", "Tailscale"), old,
  ];
  const account = { id: id(98), username: "admin", display_name: "Tae", kind: "local", created_at: now };
  const status = {
    status: "degraded", voters: 3, voters_up: 3, nodes: 4, nodes_up: 3, quorum: "holds",
    leader: nodes[0], down: [{ node: nodes[1], since: now }],
  };

  await page.route("http://localhost/**", async route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (!pathname.startsWith("/api/")) {
      const file = pathname.endsWith("/") ? pathname + "index.html" : pathname;
      const asset = await readFile(new URL("." + file, exportRoot)).catch(() => undefined);
      return asset ? route.fulfill({ body: asset, contentType: mime[file.split(".").at(-1)] })
        : route.fulfill({ status: 404 });
    }
    const endpoint = pathname.replace("/api/v1", "");
    if (endpoint === "/auth/session") return route.fulfill({ json: { auth: "session", is_admin: admin, expires_at: now, account } });
    if (endpoint === "/me") return route.fulfill({ json: { account: { ...account, is_admin: admin },
      project_limit: { created_projects: 0, over_limit: false }, can_create_projects: admin } });
    if (endpoint === "/cluster/status") return route.fulfill({ json: status });
    if (endpoint === "/admin/cluster") return route.fulfill({ json: { status, capacity: {} } });

    const isRange = endpoint.startsWith("/admin/reserved-ranges");
    if (!isRange && !endpoint.startsWith("/admin/ip-pools")) return route.fulfill({ status: 404 });
    const rows = isRange ? rangeRows : [home, pool].filter(Boolean);
    const resource = rows.find(row => endpoint.endsWith("/" + row.id));
    if (request.method() === "GET") {
      reads++;
      if (resource) {
        details.push(resource.id);
        return route.fulfill({ json: resource, headers: { etag: isRange ? rangeTag : resource.etag } });
      }
      return route.fulfill({ json: { items: rows, total_size: rows.length } });
    }
    writes.push({ method: request.method(), id: resource?.id, etag: request.headers()["if-match"],
      key: request.headers()["idempotency-key"], body: request.postDataJSON() });
    if (request.method() === "POST") {
      const created = range(5, writes.at(-1).body.cidr, writes.at(-1).body.label);
      rangeRows.push(created);
      return route.fulfill({ status: 201, json: created });
    }
    if (isRange) {
      if (writes.at(-1).etag === '"range-1"') {
        rangeTag = '"range-2"';
        rangeRows = rangeRows.map(row => row.id === resource.id ? { ...row, label: "Revised LAN" } : row);
        return route.fulfill({ status: 412 });
      }
      rangeRows = rangeRows.filter(row => row.id !== resource.id);
      return route.fulfill({ status: 204 });
    }
    if (request.method() === "DELETE") {
      pool = undefined;
      return route.fulfill({ status: 204 });
    }
    if (stalePatch) {
      stalePatch = false;
      pool = { ...pool, etag: '"lab-2"', range_end: "10.10.60.69", size: 60 };
      return route.fulfill({ status: 412 });
    }
    pool = { ...pool, ...writes.at(-1).body, etag: '"lab-3"' };
    return route.fulfill({ json: pool });
  });

  const shot = name => page.screenshot({ path: resolve(evidence, name + ".png"), fullPage: true });
  await page.goto("http://localhost/admin/overview/");
  await page.getByRole("button", { name: /Cluster status/ }).click();
  await page.getByRole("link", { name: "Network settings", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/network\/$/);
  await expect(page.getByRole("heading", { name: "Network settings", exact: true })).toBeVisible();
  const pools = page.getByRole("table", { name: /Pseudo public IP pools/ });
  await expect(pools.getByText("10.10.60.0/23")).toBeVisible();
  await expect(pools.getByText("14 of 100")).toBeVisible();
  await expect(page.getByRole("button", { name: /Add pool/ })).toBeEnabled();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("DOM.enable");
  await devtools.send("CSS.enable");
  const { root } = await devtools.send("DOM.getDocument");
  for (const selector of [".network-title h1", ".network-ranges code"]) {
    const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
    assert.ok(fonts.length, selector);
    t.diagnostic(`${selector} rendered with ${fonts.map(font => font.familyName).join(", ")}`);
  }
  const background = () => pools.evaluate(element => getComputedStyle(element.closest("section")).backgroundColor);
  const light = await background();
  await shot("light-1444");
  await page.emulateMedia({ colorScheme: "dark" });
  assert.notEqual(await background(), light);
  await shot("dark-1444");
  await page.setViewportSize({ width: 320, height: 900 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await expect(pools.getByRole("columnheader", { name: "Nodes that can serve it" })).toHaveCount(1);
  await shot("dark-320");

  const add = page.getByRole("button", { name: /Add range/ });
  await add.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Range", { exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(add).toBeFocused();
  assert.equal(writes.length, 0);

  await page.goto("http://localhost/admin/network/?tab=ip-pools");
  await expect(page.getByRole("heading", { name: /Pseudo public IP pools/ })).toBeFocused();
  await page.reload();
  await expect(pools.getByText("lab-net")).toBeVisible();
  assert.equal(writes.length, 0);

  await page.getByRole("button", { name: "Delete pool home-lan" }).click();
  const inUse = page.getByRole("dialog", { name: "Pool in use" });
  await expect(inUse.getByRole("alert")).toContainText("Allocated addresses block deletion");
  await expect(inUse.getByText("Unavailable", { exact: true })).toHaveCount(2);
  await inUse.getByRole("button", { name: "Close", exact: true }).click();
  assert.equal(writes.length, 0);

  await page.getByRole("button", { name: "Edit pool lab-net" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
  await page.getByLabel("Name", { exact: true }).fill("lab-revised");
  await page.getByRole("button", { name: "Save pool" }).click();
  await expect(page.getByText(/This resource changed/)).toBeFocused();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("lab-revised");
  await expect(page.getByLabel("Last address")).toHaveValue("10.10.60.69");
  assert.equal(writes.length, 1);
  await shot("pool-review-412");
  await page.getByRole("button", { name: "Save pool" }).click();
  await expect(pools.getByText("lab-revised")).toBeVisible();
  assert.deepEqual(writes.slice(0, 2).map(({ id, etag, body }) => [id, etag, body]),
    [[lab.id, '"lab-1"', { name: "lab-revised" }], [lab.id, '"lab-2"', { name: "lab-revised" }]]);
  assert.equal(details.filter(value => value === lab.id).length, 2);

  await page.getByRole("button", { name: /Review 192.168.50.0\/24/ }).click();
  await expect(page.getByRole("dialog", { name: "Range conflict" }).getByText(/lab-legacy/)).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Remove reservation 192.168.50.0/24" }).click();
  const confirmation = page.getByRole("textbox", { name: "Type 192.168.50.0/24 to confirm" });
  const remove = page.getByRole("dialog").getByRole("button", { name: "Remove", exact: true });
  await confirmation.fill(old.cidr);
  await remove.click();
  await expect(page.getByRole("dialog", { name: "Remove the Revised LAN reservation?" })).toBeVisible();
  await expect(confirmation).toHaveValue("");
  assert.equal(writes.length, 3);
  await confirmation.fill(old.cidr);
  await remove.click();
  await expect(page.getByRole("button", { name: "Remove reservation 192.168.50.0/24" })).toHaveCount(0);
  assert.deepEqual(writes.slice(2, 4).map(({ id, etag }) => [id, etag]), [[old.id, '"range-1"'], [old.id, '"range-2"']]);

  await add.click();
  await page.getByLabel("Range", { exact: true }).fill("172.22.0.0/20");
  await page.getByLabel("Label", { exact: true }).fill("Alternate laboratory");
  await page.getByRole("dialog").getByRole("button", { name: "Add range" }).click();
  await expect(page.getByRole("cell", { name: "Alternate laboratory" })).toBeVisible();
  assert.ok(writes.at(-1).key);

  await page.getByRole("button", { name: "Delete pool lab-revised" }).click();
  await page.getByRole("button", { name: "Delete pool", exact: true }).click();
  await expect(pools.getByText("lab-revised")).toHaveCount(0);
  assert.deepEqual(writes.at(-1), { method: "DELETE", id: lab.id, etag: '"lab-3"', key: undefined, body: null });

  admin = false;
  const before = reads;
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.getByText("Only administrators can manage network settings.")).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(add).toHaveCount(0);
  assert.equal(reads, before);
  assert.equal(writes.length, 6);
});
