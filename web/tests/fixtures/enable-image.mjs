/* global URL */
export const fixtureId = number => `0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b${String(number).padStart(2, "0")}`;

export const releases = [
  ["ubuntu", "24.04 LTS", 612], ["ubuntu", "22.04 LTS", 598], ["debian", "13", 402, "debian"],
  ["rocky", "10", 540], ["alpine", "3.22", 58], ["fedora", "43", 470], ["almalinux", "9", 410],
].map(([family, version, size, defaultUser], index) => ({
  id: fixtureId(index + 1), family, version, architecture: "x86-64", cloud_init: true,
  default_user: defaultUser,
  size_bytes: size * 1048576, source_url: `https://cloud.${family}.example/image`, sha256: "a".repeat(64),
  refreshed_at: "2026-12-26T08:00:00Z", retired: false, enabled: false, image_id: null, state: null,
}));

export const debian = releases[2];
export const changedRelease = {
  ...releases[4], version: "3.25", architecture: "arm64", cloud_init: false, size_bytes: 71 * 1048576,
  default_user: "alpine-ci",
};
export const forge = { id: fixtureId(10), name: "forge-1" };
export const cedar = { id: fixtureId(11), name: "cedar" };

export const destinations = [
  { location: "node", node: cedar, free_bytes: 122 * 1073741824, available: true, recommended: false },
  { location: "node", node: forge, free_bytes: 318 * 1073741824, available: true, recommended: true },
  { location: "node", node: { id: fixtureId(12), name: "atlas" }, available: false, recommended: false, reason: "Offline" },
];

export const catalog = "/api/v1/admin/image-catalog";
export const operationId = fixtureId(20);
const account = { id: fixtureId(21), username: "tk", display_name: "T K", kind: "local" };

export async function openPage(page, options = {}) {
  const writes = [];
  const polls = [];
  const destinationPages = [];
  let admin = true;
  const rows = options.releases ?? releases;
  const storage = options.destinations ?? destinations;
  const operation = state => ({
    id: operationId, kind: "image.enable", state, steps: [],
    target: { type: "image", id: rows.includes(debian) ? debian.id : changedRelease.id },
    created_by: { id: account.id, name: account.display_name }, created_at: "2026-12-26T08:01:00Z",
    progress_pct: state === "running" ? 62 : undefined,
    error: state === "failed" ? { title: "Download failed", detail: options.failure, status: 500 } : undefined,
  });
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (request.method() !== "GET") {
      writes.push({ path, body: request.postDataJSON(), key: request.headers()["idempotency-key"] });
      if (path === `${catalog}/refresh`) return route.fulfill({ status: 503, json: { title: "Catalog offline" } });
      if (path.endsWith("/enable")) {
        if (options.rejection && writes.length === 1) {
          return route.fulfill({
            status: 422, contentType: "application/problem+json",
            json: {
              title: "Cannot enable", status: 422,
              violations: [{ code: "invalid", field: "/node_id", message: options.rejection }],
            },
          });
        }
        return route.fulfill({ status: 202, json: operation("queued") });
      }
      return route.fulfill({ status: 405 });
    }
    if (path === "/api/v1/auth/session") return route.fulfill({ json: { auth: "session", is_admin: admin,
      expires_at: "2027-12-01T00:00:00Z", account } });
    if (path === "/api/v1/me") return route.fulfill({ json: {
      account: { ...account, is_admin: admin, created_at: "2026-12-26T08:00:00Z",
        sign_in: { has_password: true, has_sso: false, sso_only: false } },
      project_limit: { created_projects: 0, over_limit: false }, can_create_projects: true,
    } });
    if (path === "/api/v1/cluster/status") return route.fulfill({ json: {
      quorum: "holds", voters_up: 1, voters: 1, nodes_up: 2, nodes: 3, status: "degraded",
      down: [{ node: storage.find(item => !item.available)?.node ?? destinations[2].node, since: "2026-12-26T08:00:00Z" }],
    } });
    if (path === catalog) return route.fulfill({ json: { items: rows, total_size: rows.length } });
    if (path === "/api/v1/admin/images") return route.fulfill({ json: { items: [], total_size: 0 } });
    if (path === "/api/v1/admin/image-destinations") {
      const token = url.searchParams.get("page_token");
      destinationPages.push(token);
      return route.fulfill({ json: { items: token ? storage.slice(1) : storage.slice(0, 1),
        total_size: storage.length, next_page_token: token ? undefined : "more" } });
    }
    if (path.startsWith("/api/v1/operations/")) {
      polls.push(path);
      const state = await (options.poll?.(polls.length) ?? (polls.length === 1 ? "running" : "failed"));
      if (state === "unavailable") return route.fulfill({ status: 503, json: { title: "Operation temporarily unavailable" } });
      return route.fulfill({ json: operation(state) });
    }
    return route.fulfill({ status: 404 });
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/admin/images/");
  return { writes, polls, destinationPages, revoke: () => { admin = false; } };
}

export const hestia = { id: fixtureId(30), name: "hestia" };
export const storageChoices = [
  destinations[1],
  { ...destinations[0], node: { id: fixtureId(31), name: "forge-2" }, free_bytes: 206 * 1073741824 },
  { ...destinations[0], node: hestia, free_bytes: 124 * 1073741824 },
  destinations[2],
];
