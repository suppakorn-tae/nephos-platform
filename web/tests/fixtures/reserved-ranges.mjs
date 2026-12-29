// Supplies synthetic network settings and records A64 create attempts.
import { URL } from "node:url";

const id = n => `0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b${n}`;
const now = "2026-12-28T12:00:00Z";
const nodes = ["forge-1", "forge-2", "hestia", "atlas"].map((name, index) => ({ id: id(index + 20), name }));
const account = { id: id(98), username: "admin", display_name: "Tae K", kind: "local", created_at: now };
const status = {
  status: "degraded", voters: 3, voters_up: 3, nodes: 4, nodes_up: 3, quorum: "holds",
  leader: nodes[0], down: [{ node: nodes[1], since: now }],
};
const pools = [
  {
    id: id(10), name: "home-lan", subnet_cidr: "10.10.40.0/24", range_start: "10.10.40.100", range_end: "10.10.40.199",
    nodes, in_use: 14, size: 100, is_default: true,
  },
  {
    id: id(11), name: "lab-net", subnet_cidr: "10.10.60.0/24", range_start: "10.10.60.10", range_end: "10.10.60.59",
    nodes: [nodes[0], nodes[2]], in_use: 0, size: 50, is_default: false,
  },
].map(pool => ({ ...pool, bindings: pool.nodes.map(node => ({ node_id: node.id, interface: "enp3s0" })) }));

export const referenceDraft = { cidr: "192.168.60.0/24", label: "Lab management LAN" };
export const alternateDraft = { cidr: "172.22.0.0/20", label: "Training network" };
const range = (n, cidr, label) => ({ id: id(n), cidr, label, created_at: now });

export async function mockReservedRanges(page) {
  const state = {
    admin: true,
    ranges: [
      range(30, "10.10.40.0/24", "Home LAN, pool home-lan"),
      range(31, "10.10.60.0/24", "Lab LAN, pool lab-net"),
      range(32, "100.64.0.0/10", "Tailscale"),
      { ...range(33, "192.168.50.0/24", "Old lab LAN"), conflicting_vpcs: [{ id: id(80), name: "lab-legacy" }] },
    ],
    reads: 0,
    writes: [],
    rejection: undefined,
  };
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname.slice("/api/v1".length);
    if (endpoint === "/auth/session") return route.fulfill({ json: {
      auth: "session", is_admin: state.admin, expires_at: now, account,
    } });
    if (endpoint === "/me") return route.fulfill({ json: { account: { ...account, is_admin: state.admin },
      project_limit: { created_projects: 0, over_limit: false }, can_create_projects: state.admin } });
    if (endpoint === "/cluster/status") return route.fulfill({ json: status });
    if (endpoint === "/admin/cluster") return route.fulfill({ json: { status, capacity: {} } });
    if (endpoint === "/admin/ip-pools") return route.fulfill({ json: { items: pools } });
    if (endpoint !== "/admin/reserved-ranges") return route.fulfill({ status: 404 });
    if (request.method() === "GET") {
      state.reads++;
      return route.fulfill({ json: { items: state.ranges, total_size: state.ranges.length } });
    }
    if (request.method() !== "POST") return route.fulfill({ status: 405 });
    const body = request.postDataJSON();
    state.writes.push({ body, key: request.headers()["idempotency-key"] });
    if (state.rejection) return route.fulfill({
      status: 422, contentType: "application/problem+json",
      body: JSON.stringify({ detail: state.rejection, request_id: "a64-request" }),
    });
    const created = range(99, body.cidr, body.label);
    state.ranges.push(created);
    return route.fulfill({ status: 201, json: created });
  });
  await page.goto("/admin/network/");
  return state;
}
