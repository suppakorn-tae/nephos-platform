/* global URL */
import { ubuntuImage, debianImage } from "./disable-image.mjs";
import { catalog, cedar, changedRelease, fixtureId, forge, releases } from "./enable-image.mjs";

const verifiedAt = "2026-12-18T08:00:00Z";
export const verifiedReleases = releases.map(release => ({ ...release, refreshed_at: verifiedAt }));
export const alternateRelease = { ...changedRelease, refreshed_at: "2027-01-03T17:42:00Z" };

function installedImage(release, node, linkedOrbs) {
  return {
    ...ubuntuImage, id: fixtureId(40 + releases.indexOf(release)), release_id: release.id,
    name: { rocky: "Rocky Linux", alpine: "Alpine Linux", fedora: "Fedora Cloud", almalinux: "AlmaLinux" }[release.family],
    version: release.version, size_bytes: release.size_bytes, sha256: release.sha256,
    node, cached_on: [node], linked_orbs: linkedOrbs, usage_by_node: [{ node, orbs: linkedOrbs }],
  };
}

const fedora = installedImage(releases[5], cedar, 0);
const copying = { ...fedora, state: "copying", enabled: false, progress_pct: 62, cached_on: [], original_available: false };
const failed = {
  ...installedImage(releases[6], cedar, 0), state: "failed", enabled: false, cached_on: [], original_available: false,
};
const installed = [ubuntuImage, debianImage, installedImage(releases[3], forge, 2), installedImage(releases[4], cedar, 2)];

export async function openCatalog(page, { alternate = false } = {}) {
  const snapshot = alternate ? [alternateRelease] : verifiedReleases;
  const writes = [];
  const reads = { catalog: 0, images: 0 };
  let destination = copying;
  let downloadFailed = false;
  let refreshed = false;
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET") {
      writes.push({ path, key: request.headers()["idempotency-key"] });
      if (path !== `${catalog}/refresh`) return route.fulfill({ status: 405 });
      const status = alternate ? 403 : writes.length < 3 ? 503 : 204;
      if (status === 204) {
        refreshed = true;
        return route.fulfill({ status });
      }
      return route.fulfill({ status, json: { title: "Catalog refresh failed" } });
    }
    if (path === catalog) {
      reads.catalog++;
      const items = refreshed ? snapshot.map(release => ({ ...release, refreshed_at: "2027-01-04T09:00:00Z" })) : snapshot;
      return route.fulfill({ json: { items, total_size: items.length } });
    }
    if (path === "/api/v1/admin/images") {
      reads.images++;
      const items = alternate ? [] : [...installed, destination, ...(downloadFailed ? [failed] : [])];
      return route.fulfill({ json: { items, total_size: items.length } });
    }
    if (path === "/api/v1/cluster/status") return route.fulfill({ json: {
      quorum: "holds", voters_up: 1, voters: 1, nodes_up: 2, nodes: 3, status: "degraded",
      down: [{ node: { id: fixtureId(12), name: "atlas" }, since: verifiedAt }],
    } });
    return route.fulfill({ status: 404 });
  });
  await page.goto("/admin/images/");
  return {
    writes,
    reads,
    observeFailure: () => { downloadFailed = true; },
    observeVerifiedDestination: () => { destination = fedora; },
  };
}
