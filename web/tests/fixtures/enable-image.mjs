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
