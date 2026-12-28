import type { GetSessionOutput, JoinToken, NodeList } from "../../data/contract";

const id = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01";
export const joinTokensPath = "/api/v1/admin/join-tokens";
export const csrf = "fixture-csrf";
export const clock = "2026-12-28T08:10:00Z";

export function session(is_admin: boolean): GetSessionOutput {
  return { is_admin, csrf_token: csrf, auth: "session", expires_at: "2026-12-29T00:00:00Z",
    account: { id, username: "operator", display_name: "Test Operator", kind: "local" } };
}

export const nodes: NodeList = {
  total_size: 4,
  items: ["cedar", "willow", "birch", "maple"].map((name, index) => ({
    id: `0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b0${index + 2}`, name, role: index === 3 ? "compute" : "voter",
    health: index === 1 ? "unreachable" : "ready", is_leader: index === 0,
    leader_rank: index === 3 ? undefined : index + 1, preferred_control: index !== 3,
    down_since: index === 1 ? "2026-12-28T08:07:00Z" : undefined,
    joined_at: "2026-10-18T09:00:00Z", cpu_threads: 24, ram_mib: 65536,
    allocated: { millivcpu: 12000, millivcpu_limit: 35250, ram_mib: 25600, ram_limit_mib: 65536 },
  })),
};

export const host = "juniper-04";
export const discovery: JoinToken = {
  id, cluster_name: "ridge-lab", vip_address: "192.0.2.30", token: "FIXTURE_DISCOVERY_ONLY",
  command: ["sudo stratad join", "  --token FIXTURE_DISCOVERY_ONLY"].join(" \\\n"),
  ca_sha256: "8".repeat(64), expires_at: "2026-12-28T08:11:00Z",
};

export const automationHost = "larch-edge-27";
export const disks = ["/dev/nvme0n1p3", "/dev/disk/by-id/nvme-fixture-alt-pool-00123456789abcdef"];
export const automation: JoinToken = {
  ...discovery,
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09", cluster_name: "coastal-edge-test-cluster", vip_address: "198.51.100.104",
  token: "FIXTURE_AUTOMATION_ONLY", ca_sha256: "a".repeat(64), expires_at: "2026-12-28T08:13:00Z",
  command: ["sudo stratad join", "  --token FIXTURE_AUTOMATION_ONLY", ...disks.map(disk => `  --disk ${disk}`)].join(" \\\n"),
};
