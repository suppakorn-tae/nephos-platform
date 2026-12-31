import type { ListNodeVolumesOutput } from "../../app/admin/nodes/node-storage";
import type { GetNodeOutput, ListStoragePoolsOutput } from "../../data/contract";
import { alternateNode, overviewNode } from "./node-overview-data";

export const referenceStorageNode = overviewNode;
export const alternateStorageNode: GetNodeOutput = {
  ...alternateNode, id: "95000000-0000-4000-8000-000000000001",
};

const gib = 1024 ** 3;
const pool = { id: "95000000-0000-4000-8000-000000000002", name: "nvme-thin" };
const ml = { id: "95000000-0000-4000-8000-000000000003", name: "ml" };
const web = { id: "95000000-0000-4000-8000-000000000004", name: "web" };
const course = { id: "95000000-0000-4000-8000-000000000005", name: "course-sen201" };

export const referencePools: ListStoragePoolsOutput = {
  total_size: 1,
  items: [{
    ...pool, node: { id: overviewNode.id, name: overviewNode.name }, size_bytes: 2048 * gib,
    used_bytes: Math.round(1.24 * 1024 * gib), usage: .62, promised_bytes: Math.round(2.6 * 1024 * gib),
    disk_limit_gib: 4096, disk_overcommit: null, effective_disk_overcommit: 2,
    warn_pct: null, block_pct: null, effective_warn_pct: 80, effective_block_pct: 90, state: "healthy",
  }],
};

const rows = [
  ["api-1-root", web, "api-1", 40], ["archive", ml, null, 512], ["build-1-root", course, "build-1", 80],
  ["cache-1-root", web, "cache-1", 40], ["db-2-data", ml, "db-2", 1024], ["db-2-root", ml, "db-2", 120],
] as const;

export const referenceVolumes: ListNodeVolumesOutput = {
  total_size: 12, next_page_token: "volume-cursor-next",
  items: rows.map(([name, project, workload, size_gib], index) => ({
    id: `96000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    name, project, pool, size_gib,
    workload: workload && { id: `97000000-0000-4000-8000-${String(index < 4 ? index + 1 : 5).padStart(12, "0")}`, name: workload },
    attachment: workload ? "in_use" : "detached",
  })),
};

const alternatePool = { id: "95000000-0000-4000-8000-000000000006", name: "bulk-ssd" };
export const alternatePools: ListStoragePoolsOutput = {
  total_size: 1,
  items: [{
    ...alternatePool, node: { id: alternateStorageNode.id, name: alternateStorageNode.name },
    size_bytes: 100 * gib, used_bytes: 88 * gib, promised_bytes: 140 * gib,
    disk_overcommit: 1.5, disk_limit_gib: 150, warn_pct: 85, block_pct: 95, state: "warning",
  }],
};
export const alternateVolumes: ListNodeVolumesOutput = {
  total_size: 3, next_page_token: "bulk-next",
  items: [{
    id: "96000000-0000-4000-8000-000000000010", name: "telemetry-cache",
    project: { id: "95000000-0000-4000-8000-000000000007", name: "Observability" },
    pool: alternatePool, workload: null, size_gib: 77, attachment: "detached",
  }],
};
