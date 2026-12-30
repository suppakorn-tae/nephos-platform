// Exercises A20 through the actual A19 entry point in the static export.
import { chooseOption } from "../choose-option.mjs";
import { join } from "node:path";
import { env, stdout } from "node:process";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";

const path = "/admin/network/";
const id = n => `0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b${n}`;
const now = "2026-12-28T12:00:00Z";
const nodes = ["forge-1", "forge-2", "hestia", "atlas"].map((name, index) => ({
  id: id(index + 20), name, role: "voter", is_leader: index === 0, health: index === 1 ? "unreachable" : "ready",
  cpu_threads: 8, ram_mib: 16384, joined_at: now,
}));
const draft = { name: "lab-net", subnet_cidr: "10.10.60.0/24", range_start: "10.10.60.10", range_end: "10.10.60.59" };
const home = {
  id: id(10), name: "home-lan", subnet_cidr: "10.10.40.0/24", range_start: "10.10.40.100", range_end: "10.10.40.199",
  nodes, bindings: nodes.map(node => ({ node_id: node.id, interface: "enp3s0" })), in_use: 14, size: 100, is_default: true,
};
const ranges = [
  ["10.10.40.0/24", "Home LAN, pool home-lan"], ["100.64.0.0/10", "Tailscale"], ["192.168.50.0/24", "Old lab LAN"],
].map(([cidr, label], index) => ({
  cidr, label, id: id(index + 30), created_at: now,
  conflicting_vpcs: index === 2 ? [{ id: id(80), name: "lab-legacy" }] : [],
}));

async function mockNetwork(page) {
  const state = {
    admin: true, writes: [], reads: [], nodes, pools: [home], failure: undefined, updatedInventory: false,
    forge2InventoryStatus: 503,
  };
  const account = { id: id(98), username: "admin", display_name: "Tae", kind: "local", created_at: now };
  const status = {
    status: "degraded", voters: 3, voters_up: 3, nodes: 4, nodes_up: 3, quorum: "holds",
    leader: nodes[0], down: [{ node: nodes[1], since: now }],
  };
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    const endpoint = pathname.slice("/api/v1".length);
    if (endpoint === "/auth/session") return route.fulfill({ json: {
      auth: "session", is_admin: state.admin, expires_at: now, account,
    } });
    if (endpoint === "/me") return route.fulfill({ json: { account: { ...account, is_admin: state.admin },
      project_limit: { created_projects: 0, over_limit: false }, can_create_projects: state.admin } });
    if (endpoint === "/cluster/status") return route.fulfill({ json: status });
    if (endpoint === "/admin/cluster") return route.fulfill({ json: { status, capacity: {} } });
    state.reads.push(endpoint);
    if (endpoint === "/admin/reserved-ranges") return route.fulfill({ json: { items: ranges } });
    if (endpoint === "/admin/nodes") return route.fulfill({ json: { items: state.nodes } });
    if (endpoint.endsWith("/interfaces")) {
      const node = endpoint.split("/")[3];
      const link = name => ({ name, link_up: true });
      if (node === nodes[1].id && state.forge2InventoryStatus) {
        return route.fulfill({ status: state.forge2InventoryStatus });
      }
      if (node === nodes[0].id && !state.updatedInventory) {
        if (!searchParams.has("page_token")) return route.fulfill({ json: { items: [link("enp3s0")], next_page_token: "vlan" } });
        return route.fulfill({ json: { items: [{ ...link("enp3s0.120"), vlan_id: 120 }] } });
      }
      return route.fulfill({ json: { items: [link(node === nodes[2].id ? "enp2s0" : "eth9")] } });
    }
    if (endpoint === "/admin/ip-pools") {
      if (request.method() === "GET") return route.fulfill({ json: { items: state.pools } });
      const body = request.postDataJSON();
      state.writes.push({ body, key: request.headers()["idempotency-key"] });
      if (state.failure) {
        const { status, detail } = state.failure;
        return route.fulfill({ status, contentType: "application/problem+json",
          body: JSON.stringify({ detail, request_id: "a20-request" }) });
      }
      const created = { ...body, id: id(99), nodes: state.nodes.filter(node => body.bindings.some(binding => binding.node_id === node.id)) };
      state.pools.push(created);
      return route.fulfill({ status: 201, json: created });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto(path);
  return state;
}

const entry = page => page.getByRole("button", { name: "+ Add pool", exact: true });
const drawer = page => page.getByRole("dialog", { name: "Add IP pool" });
const name = page => drawer(page).getByRole("textbox", { name: "Name", exact: true });
const save = page => drawer(page).getByRole("button", { name: "Add pool", exact: true });

async function open(page) {
  await entry(page).focus();
  await page.keyboard.press("Enter");
  await expect(name(page)).toBeFocused();
}

async function fill(page, values) {
  await name(page).fill(values.name);
  await drawer(page).getByLabel("Subnet").fill(values.subnet_cidr);
  await drawer(page).getByLabel("First address").fill(values.range_start);
  await drawer(page).getByLabel("Last address").fill(values.range_end);
}

async function screenshot(page, file) {
  if (!env.A20_SCREENSHOTS) return;
  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  await page.screenshot({ path: join(env.A20_SCREENSHOTS, file + ".png"), animations: "disabled" });
}

test("A20 entry, keyboard exit, themes, responsive geometry and reload", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light" });
  const state = await mockNetwork(page);
  await expect(entry(page)).toBeEnabled();
  expect(state.reads.some(value => value.startsWith("/admin/nodes"))).toBe(false);
  await open(page);
  await expect(name(page)).toHaveValue("");
  await expect(save(page)).toBeDisabled();
  await page.keyboard.press("Tab");
  await expect(drawer(page).getByLabel("Subnet")).toBeFocused();
  await fill(page, draft);
  const forge = drawer(page).getByRole("combobox", { name: "forge-1" });
  await forge.click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await expect(page.getByRole("option", { name: "enp3s0.120 · VLAN 120" })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await chooseOption(forge, "enp3s0.120");
  await chooseOption(drawer(page).getByRole("combobox", { name: "hestia" }), "enp2s0");
  await expect(drawer(page).getByText("Offline", { exact: true })).toBeVisible();
  await expect(drawer(page).getByText("50 addresses", { exact: true })).toBeVisible();
  await expect(drawer(page).getByRole("switch")).not.toBeChecked();
  await expect(save(page)).toBeEnabled();
  await drawer(page).getByText("Addresses on the LAN that Orbs can use as pseudo public IPs.").click();
  if (env.A20_SCREENSHOTS) {
    await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
    const devtools = await page.context().newCDPSession(page);
    await devtools.send("DOM.enable");
    await devtools.send("CSS.enable");
    const { root } = await devtools.send("DOM.getDocument");
    for (const selector of [".add-ip-pool-header h2", ".add-ip-pool-address"]) {
      const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.length).toBeGreaterThan(0);
      await testInfo.attach(selector, { body: JSON.stringify(fonts), contentType: "application/json" });
      stdout.write(`${selector} rendered with ${fonts.map(font => font.familyName).join(", ")}\n`);
    }
    await devtools.detach();
  }
  await screenshot(page, "light");
  const fillColor = () => drawer(page).evaluate(element => globalThis.getComputedStyle(element).backgroundColor);
  const light = await fillColor();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(fillColor).not.toBe(light);
  await screenshot(page, "dark");

  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 904 });
    const bounds = await drawer(page).boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    await expect(save(page)).toBeInViewport();
  }
  await expect(drawer(page).getByLabel("First address")).toBeVisible();
  await screenshot(page, "narrow-320");
  await drawer(page).getByRole("switch").scrollIntoViewIfNeeded();
  await expect(drawer(page).getByRole("button", { name: "Refresh interfaces" })).toBeInViewport();
  await screenshot(page, "narrow-320-serving");
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(fillColor).toBe(light);
  await screenshot(page, "narrow-320-serving-light");
  await page.keyboard.press("Escape");
  await expect(entry(page)).toBeFocused();
  await open(page);
  await expect(name(page)).toHaveValue("");
  await drawer(page).getByRole("button", { name: "Cancel" }).click();
  await expect(entry(page)).toBeFocused();
  await open(page);
  await fill(page, draft);
  await page.reload();
  await expect(entry(page)).toBeEnabled();
  await expect(drawer(page)).toHaveCount(0);
  expect(state.writes).toEqual([]);
});

test("A20 refreshes partial inventory and keeps the draft while a node recovers", async ({ page }) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light" });
  const state = await mockNetwork(page);
  await open(page);
  await fill(page, draft);
  const refresh = drawer(page).getByRole("button", { name: "Refresh interfaces" });
  const forge = drawer(page).getByRole("combobox", { name: "forge-1", exact: true });
  const recovered = drawer(page).getByRole("combobox", { name: "forge-2", exact: true });
  const defaultPool = drawer(page).getByRole("switch");
  await chooseOption(forge, "enp3s0.120");
  await defaultPool.check();

  await expect(drawer(page).getByText("Offline", { exact: true })).toBeVisible();
  state.forge2InventoryStatus = 500;
  await refresh.click();
  await expect(drawer(page).getByText("Inventory unavailable", { exact: true })).toBeVisible();
  await expect(refresh).toBeEnabled();
  await screenshot(page, "inventory-failed-light");
  await page.emulateMedia({ colorScheme: "dark" });
  await screenshot(page, "inventory-failed-dark");

  state.forge2InventoryStatus = undefined;
  await refresh.click();
  await expect(recovered).toBeEnabled();
  await expect(refresh).toHaveCount(0);
  await expect(name(page)).toHaveValue(draft.name);
  await expect(drawer(page).getByLabel("Subnet")).toHaveValue(draft.subnet_cidr);
  await expect(drawer(page).getByLabel("First address")).toHaveValue(draft.range_start);
  await expect(drawer(page).getByLabel("Last address")).toHaveValue(draft.range_end);
  await expect(defaultPool).toBeChecked();
  await expect(forge).toHaveAttribute("data-value", "enp3s0.120");
  await chooseOption(recovered, "eth9");
  await expect(save(page)).toBeEnabled();
  expect(state.writes).toEqual([]);
  await screenshot(page, "recovered-dark");
  await page.emulateMedia({ colorScheme: "light" });
  await screenshot(page, "recovered-light");
});

test("A20 keeps safe input through rejection and conflict and uses refreshed inventory on retry", async ({ page }) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  const state = await mockNetwork(page);
  await open(page);
  await fill(page, draft);
  const forge = drawer(page).getByRole("combobox", { name: "forge-1" });
  await chooseOption(forge, "enp3s0.120");
  state.failure = { status: 422, detail: "The range overlaps the router’s DHCP range." };
  await save(page).click();
  await expect(drawer(page).getByRole("alert")).toContainText(state.failure.detail);
  await expect(name(page)).toHaveValue(draft.name);
  await expect(forge).toHaveAttribute("data-value", "enp3s0.120");
  await screenshot(page, "rejection");
  state.failure = { status: 409, detail: "The selected serving interface is no longer available." };
  await save(page).click();
  await expect(drawer(page).getByRole("alert")).toContainText(state.failure.detail);
  expect(state.writes[0].key).toBeTruthy();
  expect(state.writes[1]).toEqual(state.writes[0]);
  await screenshot(page, "conflict");

  state.updatedInventory = true;
  await drawer(page).getByRole("button", { name: "Refresh interfaces" }).click();
  await expect(drawer(page).getByRole("alert")).toContainText("Some selected interfaces are unavailable");
  await expect(forge).toHaveAttribute("data-value", "");
  await expect(drawer(page).getByLabel("Last address")).toHaveValue(draft.range_end);
  await expect(save(page)).toBeDisabled();
  await fill(page, { name: "office", subnet_cidr: "172.30.0.0/23", range_start: "172.30.0.250", range_end: "172.30.1.9" });
  await expect(drawer(page).getByText("16 addresses", { exact: true })).toBeVisible();
  await chooseOption(forge, "eth9");
  await drawer(page).getByRole("switch").check();
  state.failure = undefined;
  await save(page).click();
  await expect(page.getByRole("cell", { name: "office", exact: true })).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);
  expect(state.writes[2]).toEqual({ key: expect.any(String), body: {
    name: "office", subnet_cidr: "172.30.0.0/23", range_start: "172.30.0.250", range_end: "172.30.1.9",
    bindings: [{ node_id: nodes[0].id, interface: "eth9" }], is_default: true,
  } });
  expect(state.writes[2].key).not.toBe(state.writes[0].key);
});

test("A20 rechecks access before writing and hides the entry after permission loss", async ({ page }) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  const state = await mockNetwork(page);
  await open(page);
  await fill(page, draft);
  await chooseOption(drawer(page).getByRole("combobox", { name: "hestia" }), "enp2s0");
  state.admin = false;
  await save(page).click();
  const denial = page.getByRole("alert").filter({ hasText: "Only administrators can manage network settings." });
  await expect(denial).toBeVisible();
  await expect(entry(page)).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);
  expect(state.writes).toEqual([]);
  await screenshot(page, "permission");
  const reads = state.reads.length;
  await page.reload();
  await expect(denial).toBeVisible();
  expect(state.reads).toHaveLength(reads);
  expect(state.writes).toEqual([]);
});
