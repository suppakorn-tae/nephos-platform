import type { GetNodeOutput } from "../../data/contract";
import type { NodeMetricResult, NodeOverviewInput } from "../../app/admin/nodes/node-overview";
import { overviewNode, alternateNode } from "./node-overview-data";

export const downNode: GetNodeOutput = {
  ...overviewNode, name: "forge-2", health: "unreachable", is_leader: false, leader_rank: 2,
  preferred_control: true, cpu_threads: 16, ram_mib: 49152, down_since: "2026-12-18T07:08:00Z",
  stand_in_at: "2026-12-18T07:13:00Z",
  allocated: { millivcpu: 12000, millivcpu_limit: 23250, ram_mib: 18432, ram_limit_mib: 49152 },
};
export const alternateDownNode: GetNodeOutput = {
  ...alternateNode, id: "0193e0a4-1003-74f3-8b5e-4c83230866c8", health: "unreachable",
  down_since: "2026-12-18T06:58:00Z", stand_in_at: null,
};

const window: NodeOverviewInput["window"] = {
  range: "1 hour", start: "2026-12-18T06:11:00Z", end: "2026-12-18T07:11:00Z", timeZone: "Asia/Bangkok",
};

function series(base: number, swing: number, phase: number, load = false): NodeMetricResult {
  return {
    alignment_period_s: 30,
    series: [{ points: Array.from({ length: 115 }, (_, index) => {
      const trend = load ? Math.exp(-((index - 37 - phase) ** 2) / 65) : Math.sin(index / 12 + phase);
      const variance = load ? .08 : .3;
      const reading = base + swing * (trend + variance * Math.sin(index * 1.7 + phase) + variance * Math.sin(index * 2.8));
      return [Date.parse(window.start) + index * 30000, Math.max(0, reading)];
    }) }],
  };
}

type FixtureInput = Pick<NodeOverviewInput, "metrics" | "window" | "outage" | "autoRefresh" | "refreshSeconds" | "canRemove">;
export const downInput: FixtureInput = {
  window, autoRefresh: true, refreshSeconds: 60, canRemove: true,
  outage: { observedAt: window.end, quorum: { quorum: "holds", voters_up: 2, voters: 3 }, standIn: { name: "atlas" }, poolName: "nvme-thin" },
  metrics: { kind: "deferred", values: {
    cpu: series(53, 16, .4), memory: series(36, 4, 1),
    load_1m: series(2, 15, .4, true), load_5m: series(2, 13, 1.8, true), load_15m: series(2, 11, 3.7, true),
    disk_read_bytes: series(178, 42, 1.8), disk_write_bytes: series(112, 30, 2),
    disk_read_ops: series(3980, 1400, 1.2), disk_write_ops: series(2350, 800, 1),
    net_rx_bytes: series(395, 140, 2.2), net_tx_bytes: series(224, 100, 1.5),
  } },
};

export const alternateDownInput: FixtureInput = {
  window, autoRefresh: false, refreshSeconds: 30, canRemove: false, metrics: { kind: "deferred" },
  outage: { observedAt: window.end, quorum: { quorum: "lost", voters_up: 1, voters: 5 }, standIn: null },
};
