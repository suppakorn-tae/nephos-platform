// Supplies A67 list and detail responses and records any attempted write.
import { URL } from "node:url";

const id = suffix => `0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b${suffix}`;
const now = "2026-12-28T12:00:00Z";
const nodes = ["forge-1", "forge-2", "hestia", "atlas"].map((name, i) => ({ id: id(i + 20), name }));
const bindings = serving => serving.map(node => ({ node_id: node.id, interface: "enp3s0" }));
const home = {
  id: id(10), name: "home-lan", subnet_cidr: "10.10.40.0/24", range_start: "10.10.40.100", range_end: "10.10.40.199",
  nodes, bindings: bindings(nodes), in_use: 14, size: 100, is_default: true,
};
const serving = [nodes[0], nodes[2]];
export const labPool = {
  id: id(11), name: "lab-net", subnet_cidr: "10.10.60.0/24", range_start: "10.10.60.10", range_end: "10.10.60.59",
  nodes: serving, bindings: bindings(serving), in_use: 0, size: 50, is_default: false,
};
export const alternatePool = {
  ...labPool, id: id(12), name: "research-annex", subnet_cidr: "172.22.16.0/20",
  range_start: "172.22.16.120", range_end: "172.22.17.119", nodes: [nodes[3]], bindings: bindings([nodes[3]]),
  in_use: 8, size: 256, is_default: true,
};
const ranges = [
  [home.subnet_cidr, "Home LAN, pool home-lan"], [labPool.subnet_cidr, "Lab LAN, pool lab-net"],
  ["100.64.0.0/10", "Tailscale"], ["192.168.50.0/24", "Old lab LAN"],
].map(([cidr, label], i) => ({ id: id(i + 30), cidr, label, created_at: now,
  conflicting_vpcs: i === 3 ? [{ id: id(80), name: "lab-legacy" }] : [],
}));

export async function mockIpPoolActions(page) {
  const state = { pools: [home, labPool], admin: true, detailFailure: false, detailReads: [], writes: [] };
  const account = { id: id(98), kind: "local", username: "admin", display_name: "Tae Kim", created_at: now };
  const status = { status: "degraded", voters: 3, voters_up: 3, nodes: 4, nodes_up: 3, quorum: "holds",
    leader: nodes[0], down: [{ node: nodes[1], since: now }] };

  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname.slice("/api/v1".length);
    if (request.method() !== "GET") {
      state.writes.push([request.method(), endpoint]);
      return route.fulfill({ status: 405 });
    }
    const currentAccount = { ...account, is_admin: state.admin };
    switch (endpoint) {
      case "/auth/session": return route.fulfill({ json: { auth: "session", is_admin: state.admin, expires_at: now, account: currentAccount } });
      case "/me": return route.fulfill({ json: { account: currentAccount,
        project_limit: { created_projects: 0, over_limit: false }, can_create_projects: state.admin } });
      case "/cluster/status": return route.fulfill({ json: status });
      case "/admin/reserved-ranges": return route.fulfill({ json: { items: ranges, total_size: ranges.length } });
      case "/admin/ip-pools": return route.fulfill({ json: { items: state.pools, total_size: state.pools.length } });
    }
    const pool = state.pools.find(item => endpoint === `/admin/ip-pools/${item.id}`);
    if (!pool) return route.fulfill({ status: 404 });
    state.detailReads.push(pool.id);
    if (state.detailFailure) return route.fulfill({
      status: 503, contentType: "application/problem+json",
      body: JSON.stringify({ detail: "The IP pool could not be loaded.", request_id: "a67-detail" }),
    });
    return route.fulfill({ json: pool, headers: { ETag: '"pool-1"' } });
  });
  await page.goto("/admin/network/");
  return state;
}
