import { fixtureId, forge, releases } from "./enable-image.mjs";

const mib = 1048576;

/** @type {import("../../data/contract").AdminImage} */
export const referenceImage = {
  id: fixtureId(37), name: "lab-base", family: "lab-base", version: "1.0",
  size_bytes: 720 * mib, enabled: false, state: "ready", location: "node",
  original_available: true, node: forge, linked_orbs: 0, usage_by_node: [],
  etag: '"import-v1"', uploaded_at: "2026-12-26T09:00:00Z",
};

/** @type {import("../../data/contract").AdminImage} */
export const alternateImage = {
  ...referenceImage, id: fixtureId(38), name: "Research appliance", version: "4.2",
  size_bytes: 936 * mib, location: "nas", node: null, cached_on: [{ id: fixtureId(39), name: "cedar" }],
  linked_orbs: 3, etag: '"research-v7"',
};

/** @type {import("../../data/contract").AdminImage[]} */
export const catalogImages = releases.slice(0, 6).map((release, index) => ({
  ...referenceImage, id: fixtureId(40 + index), release_id: release.id, family: release.family,
  name: ["Ubuntu Server", "Ubuntu Server", "Debian", "Rocky Linux", "Alpine Linux", "Fedora Cloud"][index],
  version: release.version, size_bytes: release.size_bytes, linked_orbs: [12, 0, 4, 2, 2, 0][index],
  enabled: [0, 2, 3, 4].includes(index), cached_on: index === 1 || index === 5 ? [] : [forge],
  state: index === 5 ? "copying" : "ready", progress_pct: index === 5 ? 62 : undefined,
}));

