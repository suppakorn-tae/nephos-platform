import type { ListNodeWorkloadsOutput } from "../../app/admin/nodes/node-workloads";
import type { GetNodeOutput } from "../../data/contract";
import { alternateNode, overviewNode } from "./node-overview-data";

export const referenceWorkloadNode = overviewNode;
export const alternateWorkloadNode: GetNodeOutput = {
  ...alternateNode, id: "92000000-0000-4000-8000-000000000002", health: "unreachable",
};

const projects = {
  web: { id: "93000000-0000-4000-8000-000000000001", name: "web" },
  course: { id: "93000000-0000-4000-8000-000000000002", name: "course-sen201" },
  ml: { id: "93000000-0000-4000-8000-000000000003", name: "ml" },
};

const rows = [
  ["api-1", "web", 2, 4], ["build-1", "course", 2, 4], ["cache-1", "web", 1, 2],
  ["db-2", "ml", 4, 6], ["dev-1", "ml", 2, 4], ["docs-1", "web", 1, 1],
  ["gateway-1", "web", 1, 1], ["runner-2", "course", 1, 2], ["worker-1", "ml", 1, 1],
] as const;

export const referenceWorkloads: ListNodeWorkloadsOutput = {
  total_size: rows.length,
  items: rows.map(([name, project, cpu, ram], index) => ({
    id: `94000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    name, project: projects[project], kind: "orb", state: name === "worker-1" ? "stopped" : "running",
    millivcpu: cpu * 1000, ram_mib: ram * 1024,
  })),
};

export const alternateWorkloads: ListNodeWorkloadsOutput = {
  total_size: 2, next_page_token: "cursor-2",
  items: [{
    id: "94000000-0000-4000-8000-000000000010", name: "telemetry-pipeline",
    project: { id: "93000000-0000-4000-8000-000000000004", name: "Observability" },
    kind: "orb", state: "stopped", millivcpu: 1234, ram_mib: 1536,
  }],
};
