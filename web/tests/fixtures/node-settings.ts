// Synthetic Node details and update responses for A40.
import type { Node, Problem } from "../../data/contract.ts";
import { nodes } from "./add-node.tsx";

export const inherited: Node = {
  ...nodes.items[2], cpu_overcommit: null, effective_cpu_overcommit: 1.5,
};
export const overridden: Node = {
  ...nodes.items[3], preferred_control: false, leader_rank: 0, cpu_overcommit: 2.75, effective_cpu_overcommit: 2.75,
};
export const refreshed: Node = { ...inherited, preferred_control: false, leader_rank: 2, effective_cpu_overcommit: 1.75 };
export const settingsNodes = { ...nodes, items: [nodes.items[0], nodes.items[1], inherited, overridden] };
export const rankRejected: Problem = {
  type: "https://nephos.dev/problems/invalid-argument", title: "Invalid argument",
  status: 422, code: "INVALID_ARGUMENT", request_id: "fixture-rank-rejection",
  violations: [{ field: "/leader_rank", code: "INVALID_ARGUMENT", message: "The member is still catching up." }],
};
