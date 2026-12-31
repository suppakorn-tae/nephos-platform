import type { ListClusterAuditEventsOutput, NodeActivityInput } from "../../app/admin/nodes/node-activity";
import type { AuditEvent, GetNodeOutput } from "../../data/contract";
import { alternateNode, overviewNode } from "./node-overview-data";

export const referenceActivityNode = overviewNode;
export const alternateActivityNode: GetNodeOutput = { ...alternateNode, id: "77000000-0000-4000-8000-000000000001" };

const rows = [
  ["18T11:12", "Admin", "CPU ratio changed", "1× → 1.5× (inherited)"],
  ["18T07:08", "Strata", "Leadership changed", "forge-1 became leader"],
  ["17T09:32", "Admin", "Control preference changed", "Preferred control node enabled"],
  ["16T02:17", "Strata", "Certificate renewed", "Next renewal on 3 Feb"],
  ["15T04:40", "Admin", "Leader rank changed", "2 → 1"],
  ["14T01:10", "Strata", "Node joined", "Control + compute"],
] as const;

export const referenceActivity: ListClusterAuditEventsOutput = {
  total_size: rows.length,
  items: rows.map(([time, name, summary, message], index) => ({
    id: rows.length - index, at: `2026-12-${time}:00Z`,
    actor: { name, kind: name === "Admin" ? "account" : "strata" },
    action: index === rows.length - 1 ? "create" : "update",
    resource_type: "node", resource_id: overviewNode.id,
    summary, detail: { message },
  })),
};

export const alternateActivity: ListClusterAuditEventsOutput = {
  total_size: 3, next_page_token: "audit-next",
  items: [{
    id: 35, at: "2026-11-22T06:34:00Z", actor: { name: "Mira", kind: "account" },
    action: "update", resource_type: "node", resource_id: alternateActivityNode.id,
    summary: "Provisioning note added",
  }, {
    ...referenceActivity.items[0], id: 34,
  }, {
    ...referenceActivity.items[1], id: 33, resource_id: alternateActivityNode.id, resource_type: "project",
  }],
};

export const referenceQuery = { page_size: 6, since: "2026-12-11T12:00:00Z", until: "2026-12-18T12:00:00Z" };
export const alternateQuery = { page_size: 3, since: "2026-11-21T06:00:00Z" };

export const detailText: NonNullable<NodeActivityInput["detailText"]> = (event: AuditEvent) =>
  typeof event.detail?.message === "string" ? event.detail.message : undefined;
