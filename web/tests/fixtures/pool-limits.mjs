// Mock responses for the A8 storage-pool limits flow.
import { URL } from "node:url";

const gib = 1024 ** 3;
export const tib = 1024 * gib;
const timestamp = "2026-12-22T02:00:00Z";
const account = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", display_name: "Test Admin", username: "admin",
  kind: "local", is_admin: true, created_at: timestamp,
};

function pool(id, name, node, size, usage, promised, extra = {}) {
  return {
    id, name, node: { id: node, name: node }, size_bytes: size * tib, used_bytes: Math.round(size * tib * usage),
    promised_bytes: Math.round(promised * tib), usage, effective_warn_pct: 80, effective_block_pct: 90,
    effective_disk_overcommit: 2, disk_limit_gib: size * 2048, state: usage >= 0.8 ? "warning" : "healthy",
    etag: '"pool-v1"', ...extra,
  };
}
export const primary = pool("p1", "amber-thin", "forge-1", 2, 0.62, 2.6, {
  warn_pct: 80, block_pct: 90, disk_overcommit: 2,
});
export const fixtures = [
  primary,
  pool("p2", "copper-thin", "forge-2", 1, 0.84, 1.9),
  pool("p3", "iron-thin", "hestia", 4, 0.41, 3, {
    warn_pct: 70, block_pct: 85, effective_warn_pct: 70, effective_block_pct: 85,
    disk_overcommit: 3, effective_disk_overcommit: 3, disk_limit_gib: 12288,
  }),
  pool("p4", "zinc-thin", "atlas", 1, 0.1, 0.3, { etag: undefined }),
];

export async function mockApi(page, state) {
  const status = {
    status: "degraded", quorum: "holds", voters_up: 2, voters: 3, nodes_up: 3, nodes: 4,
    down: [{ node: { id: "atlas", name: "atlas" }, since: timestamp }], nephos_version: "0.3.0",
  };
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: {
    account, is_admin: state.admin, auth: "session", expires_at: timestamp,
  } }));
  await page.route("**/api/v1/me", route => route.fulfill({ json: {
    account, can_create_projects: true, project_limit: { created_projects: 0, over_limit: false },
  } }));
  await page.route("**/api/v1/cluster/status", route => route.fulfill({ json: status }));
  await page.route("**/api/v1/admin/cluster", route => route.fulfill({ json: { status, capacity: {} } }));
  await page.route("**/api/v1/admin/settings", async route => {
    await state.settingsReady;
    return state.refreshFailure === "settings"
      ? route.fulfill({ status: 503, headers: { "X-Request-Id": "settings-503" }, json: {} })
      : route.fulfill({ json: {
        placement: { disk_overcommit: state.ratio }, pools: { warn_pct: 80, block_pct: 90 },
      } });
  });
  await page.route("**/api/v1/admin/storage-pools?*", route => state.refreshFailure === "pools"
    ? route.fulfill({ status: 503, json: {} })
    : route.fulfill({ json: state.list?.(new URL(route.request().url()).searchParams.get("page_token"))
      ?? { items: state.rows, total_size: state.rows.length } }));
  await page.route("**/api/v1/admin/storage-pools/*", route => {
    const request = route.request();
    const headers = request.headers();
    state.writes.push({ method: request.method(), etag: headers["if-match"],
      contentType: headers["content-type"], body: request.postDataJSON() });
    return state.save ? state.save(route) : route.fulfill({ status: 500, json: {} });
  });
}
