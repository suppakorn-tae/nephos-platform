// Shared synthetic resources for the account, project and administration screens.
import { operations } from "../data/contract.ts";
import { adminUserFixture, authConfigFixture, orbListFixture, orbSshConfigFixture, ssoConfigFixture } from "../tests/contract.ts";
import { account, directory, id, session } from "./projects.mjs";

const created_at = "2026-10-01T00:00:00Z";
const etag = '"mock-1"';
const gib = 1024 ** 3;
const user = { ...adminUserFixture, ...account, etag };
const node = { id: id(10), name: "forge-1" };
const host = { ...node, role: "voter", is_leader: true, health: "ready", cpu_threads: 32,
  ram_mib: 65536, joined_at: created_at, etag };
const status = { quorum: "holds", voters: 1, voters_up: 1, leader: node, nodes: 1, nodes_up: 1,
  down: [], stand_ins: [], status: "healthy", nephos_version: "0.2.0" };
const pool = { id: id(11), name: "ssd", node, size_bytes: 512 * gib, used_bytes: 128 * gib,
  state: "healthy", effective_warn_pct: 75, effective_block_pct: 90, etag };
const quotas = { millivcpu: 32000, ram_mib: 65536, disk_gib: 512, public_ip: 5 };
const recipe = { id: id(12), name: "python", title: "Python", versions: ["3.13"], etag };
const range = { id: id(13), label: "Management", cidr: "10.9.0.0/24", created_at };
const addresses = { id: id(14), name: "public", subnet_cidr: "192.0.2.0/24",
  range_start: "192.0.2.20", range_end: "192.0.2.99", is_default: true, nodes: [node], bindings: [{ node_id: node.id, interface: "eth0" }], size: 80, in_use: 1, etag };
const key = { id: id(15), name: "workstation", public_key: "ssh-ed25519 mock", fingerprint: "SHA256:mock", created_at };
const operation = { id: id(16), kind: "create_orb", state: "succeeded", target: { type: "orb", id: id(17), name: "train-3" },
  steps: [], created_by: { kind: "account", name: account.display_name, id: account.id }, created_at, finished_at: created_at };
const image = { id: id(18), name: "Debian 12", location: "nas", enabled: true,
  size_bytes: gib, state: "ready", uploaded_at: created_at, etag };

export function dashboardData(params, scenario, projectId, orbId) {
  const projects = directory(params, scenario);
  const project = directory(new globalThis.URLSearchParams({ page_size: "100" }), "paged").items
    .find(item => item.id === projectId) ?? projects.items[0];
  const quota = { project_id: project?.id, lines: Object.entries(quotas).map(([resource, cap]) =>
    ({ resource, cap, used: Math.floor(cap / 4), source: "project" })), etag };
  const page = (...items) => scenario === "empty" ? { items: [], total_size: 0 } : { items, total_size: items.length };
  const orb = { ...orbListFixture.items[1], id: operation.target.id, project_id: project?.id };
  const orbDetails = scenario !== "empty" && orb.id === orbId
    ? { getOrb: orb, getOrbSshConfig: orbSshConfigFixture } : {};
  return {
    getSession: session, login: session, getAuthConfig: { ...authConfigFixture, sso: { enabled: false } },
    getMe: { account: user, project_limit: { max_projects: 5, created_projects: scenario === "empty" ? 0 : 4,
      over_limit: false }, can_create_projects: true },
    getSsoConfig: ssoConfigFixture, listUsers: page(user), getUser: user,
    listSshKeys: page(key), getSshKey: key, searchAccounts: page(account),
    listNotifications: page({ id: 1, title: "Orb ready", body: "train-3 is running.", created_at, read: false }),
    listProjects: projects, listAllProjects: projects, getProject: project,
    getProjectSummary: { project, counts: { orbs: { total: 3, by_state: { running: 3 } },
      volumes: { total: 2 }, backups: { total: 1 }, alerts: { total: 0 } }, quotas: quota, recent_activity: [], cluster: status },
    listMembers: page({ account, role: project?.my_role ?? "owner", added_at: created_at }),
    getQuotas: quota, getQuotaDefaults: { ...quotas, etag },
    listOperations: page({ ...operation, project_id: project?.id }), getOperation: operation,
    listOrbs: page(orb), ...orbDetails,
    getSettings: { projects: { allow_project_creation: true, default_max_projects: 5 },
      pools: { warn_pct: 75, block_pct: 90 }, placement: { cpu_overcommit: 2, disk_overcommit: 1 }, etag },
    getClusterConfig: { voter_target: 1, promotion_wait_s: 60, underlay_mtu: 1500, etag },
    getClusterStatus: status, getClusterOverview: { status, capacity: { millivcpu_allocated: 8000,
      millivcpu_limit: 32000, ram_allocated_mib: 16384, ram_limit_mib: 65536, disk_promised_gib: 128,
      disk_limit_gib: 512, public_ips_used: 1, public_ips_total: 80 }, nodes: [host], pools: [pool], open_incidents: [] },
    listNodes: page(host), getNode: host, listStoragePools: page(pool),
    listSizes: page({ id: id(19), series: "n1", name: "small", full_name: "n1.small", millivcpu: 2000, ram_mib: 4096, etag }),
    listAdminImages: page(image), listImageDestinations: page({ location: "nas", node: null, available: true, recommended: true }),
    listCatalogReleases: page({ id: id(20), family: "debian", version: "12", architecture: "amd64",
      size_bytes: gib, cloud_init: true, source_url: "https://example.invalid/debian", sha256: "0".repeat(64),
      retired: false, refreshed_at: created_at, image_id: image.id, enabled: true, state: "ready" }),
    listRecipes: page(recipe), getRecipeFile: { file: "versions: [3.13]", etag },
    listDevices: page({ id: id(21), node, pci_address: "0000:01:00.0", vendor_id: "10de",
      description: "RTX 4090", state: "assignable", node_up: true, etag }),
    listReservedRanges: page(range), getReservedRange: range, listAdminIpPools: page(addresses), getIpPool: addresses,
    listNodeInterfaces: page({ name: "eth0", link_up: true }),
  };
}

// Match only declared operations. Never relay a request to a backend.
const routes = Object.entries(operations).map(([name, op]) => ({
  name, method: op.method, path: new RegExp("^" + op.url.replace(/\{(\w+)\}/g, "(?<$1>[^/]+)") + "$"),
}));
export function matchOperation(method, pathname) {
  for (const route of routes) {
    const match = route.method === method && route.path.exec(pathname);
    if (match) return { name: route.name, ...match.groups };
  }
  return {};
}
