/* global URL */
export const fixtureId = number => `0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b${String(number).padStart(2, "0")}`;

export const forge = { id: fixtureId(10), name: "forge-1" };
export const cedar = { id: fixtureId(11), name: "cedar" };

export const release = {
  id: fixtureId(1), family: "ubuntu", version: "24.04 LTS", architecture: "x86-64",
  cloud_init: true, default_user: "ubuntu", size_bytes: 612 * 1048576,
  source_url: "https://cloud.ubuntu.example/image", sha256: "a".repeat(64),
  refreshed_at: "2026-12-26T08:00:00Z", retired: false, enabled: false, image_id: null, state: null,
};
export const secondRelease = {
  id: fixtureId(2), family: "debian", version: "13", architecture: "x86-64",
  cloud_init: true, default_user: "debian", size_bytes: 402 * 1048576,
  source_url: "https://cloud.debian.example/image", sha256: "b".repeat(64),
  refreshed_at: "2026-12-26T08:00:00Z", retired: false, enabled: false, image_id: null, state: null,
};

export const ubuntuImage = {
  id: fixtureId(3), release_id: release.id, name: "Ubuntu Server", version: "24.04 LTS",
  enabled: true, location: "node", node: forge, size_bytes: 612 * 1048576, state: "ready",
  cached_on: [forge], uploaded_at: "2026-12-26T08:00:00Z", etag: '"v1"', linked_orbs: 12,
  usage_by_node: [{ node: forge, orbs: 12 }], original_available: true,
};
export const debianImage = {
  id: fixtureId(4), release_id: secondRelease.id, name: "Debian", version: "13",
  enabled: true, location: "nas", node: null, size_bytes: 402 * 1048576, state: "ready",
  cached_on: [cedar], uploaded_at: "2026-12-26T08:00:00Z", etag: '"w1"', linked_orbs: 4,
  usage_by_node: [{ node: cedar, orbs: 4 }], original_available: true,
};

export const catalog = "/api/v1/admin/image-catalog";
const account = { id: fixtureId(21), username: "tk", display_name: "T K", kind: "local" };

// Stubs the catalog reads and the updateImage write so the A31 dialog can be driven
// and observed without a live API. PATCH records the body and the If-Match tag.
export async function openPage(page, options = {}) {
  const writes = [];
  let stale = !!options.conflict;
  const etags = { [ubuntuImage.id]: '"v1"', [debianImage.id]: '"w1"' };
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/auth/session") {
      return route.fulfill({ json: { auth: "session", is_admin: options.admin !== false, expires_at: "2027-12-01T00:00:00Z", account } });
    }
    if (path === catalog) return route.fulfill({ json: { items: [release, secondRelease], total_size: 2 } });
    if (path === `${catalog}/refresh` && request.method() === "POST") return route.fulfill({ status: 204 });
    if (path === "/api/v1/admin/images" || path.startsWith("/api/v1/admin/images/")) {
      if (request.method() === "PATCH") {
        const id = path.split("/").pop();
        writes.push({ id, body: request.postDataJSON(), tag: request.headers()["if-match"] });
        if (options.fail && writes.length === 1) {
          return route.fulfill({ status: options.fail, contentType: "application/problem+json",
            json: { title: "Cannot disable", status: options.fail, detail: options.failDetail ?? "Upstream unavailable" } });
        }
        if (stale) { stale = false; etags[id] = '"v2"'; return route.fulfill({ status: 412, json: {} }); }
        const current = id === ubuntuImage.id ? ubuntuImage : debianImage;
        etags[id] = '"v2"';
        return route.fulfill({ json: { ...current, enabled: false, etag: '"v2"' } });
      }
      return route.fulfill({ json: { items: [
        { ...ubuntuImage, etag: etags[ubuntuImage.id] },
        { ...debianImage, etag: etags[debianImage.id] },
      ], total_size: 2 } });
    }
    return route.fulfill({ status: 404, json: { title: "Not found" } });
  });
  await page.goto("/admin/images/");
  await page.getByRole("row", { name: /Ubuntu Server/ }).waitFor();
  return { writes };
}
