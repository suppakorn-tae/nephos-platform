import type { Operation } from "../../data/contract";
import { nodes, session } from "./add-node";

export { session };
export const removalNode = nodes.items[1];
export const alternateNode = { ...nodes.items[3], name: "north-storage-recovery-17" };

export const runningOperation: Operation = {
  id: "0193e0a4-1003-74f3-8b5e-4c83230866c7",
  kind: "node.remove",
  state: "running",
  target: { type: "node", id: removalNode.id, name: removalNode.name },
  created_by: { kind: "account", id: session(true).account.id, name: "Test Operator" },
  created_at: "2026-12-28T08:09:00Z",
  steps: [
    { seq: 3, name: "Update control roles", state: "pending" },
    { seq: 1, name: "Check quorum and membership", state: "done" },
    { seq: 4, name: "Refresh node inventory", state: "pending" },
    { seq: 2, name: "Commit removal and revocation", state: "running" },
  ],
};

export const failedOperation: Operation = {
  ...runningOperation,
  id: "0193e0a4-1003-74f3-8b5e-4c83230866c8",
  target: { type: "node", id: alternateNode.id, name: alternateNode.name },
  state: "failed",
  steps: [
    { seq: 6, name: "Refresh storage inventory", state: "skipped" },
    { seq: 5, name: "Recheck voting members", state: "failed" },
  ],
  error: {
    type: "https://nephos.dev/problems/unavailable",
    title: "Cluster unavailable",
    detail: "The remaining voting members could not reach quorum.",
    status: 503,
    code: "UNAVAILABLE",
    request_id: "fixture-remove-quorum-17",
  },
};

