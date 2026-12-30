import type { GetNodeOutput } from "../../data/contract";
import type { NodeMetricResult, NodeOverviewInput } from "../../app/admin/nodes/node-overview";
import { validNode } from "./node-certificate";

export const overviewNode: GetNodeOutput = {
  ...validNode, name: "forge-1", cpu_overcommit: null, effective_cpu_overcommit: 1.5,
  allocated: { ...validNode.allocated, millivcpu: 15000, ram_mib: 25600 },
};
export const alternateNode: GetNodeOutput = {
  ...validNode, name: "north-observability-compute", role: "compute", is_leader: false,
  preferred_control: false, leader_rank: undefined, cpu_threads: 8, ram_mib: 16384,
  allocated: { millivcpu: 2300, millivcpu_limit: 7500 },
};

export const referenceWindow: NodeOverviewInput["window"] = {
  range: "1 day", start: "2026-12-17T11:51:00Z", end: "2026-12-18T11:51:00Z", timeZone: "Asia/Bangkok",
};

const start = Date.parse(referenceWindow.start);
const samples = 96;
function series(base: number, swing: number, phase: number, last: number): NodeMetricResult {
  return {
    alignment_period_s: 900,
    series: [{ points: Array.from({ length: samples + 1 }, (_, index) => [
      start + index * 900000,
      index === samples ? last : Math.max(0, base + swing * (
        .58 * Math.sin(index / 7 + phase) + .24 * Math.sin(index * 1.9) + .18 * Math.sin(index * 2.9 + phase))),
    ]) }],
  };
}

export const referenceMetrics: NodeOverviewInput["metrics"] = {
  kind: "ready", values: {
    cpu: series(53, 22, .4, 54), memory: series(38, 9, 1, 41.40625),
    load_1m: series(6, 6, 4, 3.21), load_5m: series(5, 5, 3.8, 2.84), load_15m: series(4, 4, 3.7, 2.16),
    disk_read_bytes: series(178, 86, 1.8, 180), disk_write_bytes: series(112, 46, 2, 111),
    disk_read_ops: series(3980, 1760, 1.2, 4050), disk_write_ops: series(2350, 1160, 1, 2400),
    net_rx_bytes: series(395, 210, 2.2, 390), net_tx_bytes: series(224, 150, 1.5, 220),
  },
};

export const alternateMetrics: NodeOverviewInput["metrics"] = {
  kind: "ready", values: {
    cpu: { alignment_period_s: 900, series: [{ points: [
      [start - 900000, 80], [start, 10], [start + 900000, 11], [start + 2700000, 13],
    ] }] },
  },
};
