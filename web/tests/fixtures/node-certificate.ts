// Synthetic Node detail reads for the valid and expired A41 states.
import type { Node } from "../../data/contract";
import { nodes } from "./add-node";

export const certificateClock = "2027-01-01T00:00:00Z";
export const validNode: Node = {
  ...nodes.items[0],
  name: "cedar-control",
  certificate: { serial: "TEST-CEDAR", not_after: "2027-02-10T10:00:00Z", renews_at: "2027-02-03T10:00:00Z" },
};
export const expiredNode: Node = {
  ...nodes.items[1],
  name: "willow-edge-recovery",
  certificate: { serial: "TEST-WILLOW", not_after: "2026-12-23T10:00:00Z", renews_at: "2026-12-16T10:00:00Z" },
};

// The list snapshot can lag behind the read for the selected node.
export const certificateNodes = {
  ...nodes,
  items: [
    { ...validNode, name: "cedar", certificate: { renews_at: "2027-02-02T10:00:00Z" } },
    { ...expiredNode, name: "willow" },
    ...nodes.items.slice(2),
  ],
};
