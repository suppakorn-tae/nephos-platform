// Supplies synthetic project audit data and an owner for the O26 browser tests.
import { useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { History } from "lucide-react";
import { AuditEventDetails, type AuditEventDetailsProps } from "../../app/admin/audit/audit-event-details";
import { whenLabel } from "../../app/project/orbs/orb-activity";
import { Button } from "../../components/ui/button";
import { RouteShell } from "../../components/route-shell";
import { StatusBadge } from "../../components/ui/status-badge";
import type { AuditEvent } from "../../data/contract";
import "../../app/admin/audit/audit-log.css";

type ReadyRead = Extract<AuditEventDetailsProps["read"], { kind: "ready" }>;
// The fixture owner may relabel a row for the design copy, e.g. "DNS record api".
type Row = AuditEvent & { label?: string };

const tae = { kind: "account", id: "account-tae", name: "Tae" } as const;
const mai = { kind: "account", id: "account-mai", name: "Mai" } as const;
// The spec freezes the browser clock at 2026-12-26T12:00:00Z, so the rows sit on the
// +07:00 timeZone's today (26 Dec), yesterday (25 Dec) and an older day (16 Dec), which
// render the O9 design copy's "Today, 11:02", "Yesterday, 18:40" and "16 Dec, 21:03".
const rows: Row[] = [
  { id: 7, at: "2026-12-26T04:02:00Z", actor: tae, action: "update", resource_type: "orb",
    resource_id: "orb-train-3", resource_name: "train-3", summary: "Resized n1.medium to n1.large, live" },
  { id: 6, at: "2026-12-26T02:02:00Z", actor: tae, action: "create", resource_type: "snapshot",
    resource_id: "snapshot-before-upgrade", resource_name: "before-upgrade",
    summary: "Of dev-1-root and dev-1-data" },
  { id: 5, at: "2026-12-25T11:40:00Z", actor: tae, action: "create", resource_type: "dns_record",
    resource_id: "dns-api", resource_name: "api", label: "DNS record api",
    summary: "CNAME to lb-1.train-net" },
  { id: 4, at: "2026-12-25T02:15:00Z", actor: tae, action: "delete", resource_type: "orb",
    resource_id: "orb-web-0", resource_name: "web-0", summary: "Root disk deleted with it" },
  { id: 3, at: "2026-12-24T19:00:00Z", actor: mai, action: "create", resource_type: "snapshot",
    resource_id: "snapshot-nightly-1217", resource_name: "nightly-1217", summary: "Of db-1-data" },
  { id: 2, at: "2026-12-16T14:03:00Z", actor: tae, action: "update", resource_type: "quota",
    resource_id: "quota-ml", label: "Quotas", summary: "vCPU cap 16 to 32" },
  { id: 1, at: "2026-12-16T13:55:00Z", actor: tae, action: "update", resource_type: "member",
    resource_id: "member-nok", label: "Member Nok", summary: "Role: Member to Viewer" },
];
const alternateRows: Row[] = [{
  id: 12, at: "2026-12-25T11:40:00Z", actor: { kind: "account", id: "account-casey", name: "Casey" },
  action: "delete", resource_type: "orb", resource_id: "orb-web-0", resource_name: "web-0",
  summary: "Root disk deleted with it",
}];

const actions = {
  create: { label: "Created", tone: "success" },
  update: { label: "Changed", tone: "info" },
  delete: { label: "Deleted", tone: "error" },
} as const;

declare global {
  var observeAuditIntent: (intent: unknown) => Promise<void>;
}

// The owner projects the selected event into the O26 display fields. Only event 6 of the
// reference project carries the design copy's approved detail fields and next step.
function detailRead(row: Row, readKind: "ready" | "error" | "denied", project: string): AuditEventDetailsProps["read"] {
  if (readKind !== "ready") return { kind: readKind, requestId: "audit-event-details-fixture" };
  return row.id === 6 && project === "ml" ? {
    kind: "ready", event: row, project,
    eventLabel: "Snapshot created", resourceLabel: "dev-1",
    fields: [{ label: "Snapshot", value: "before-upgrade" }, { label: "Result", value: "Succeeded" }],
    nextStep: "Use the resource name and event time to find related activity on the Orb.",
  } : { kind: "ready", event: row, project };
}

function Fixture() {
  const activityId = useId();
  const params = new URLSearchParams(location.search);
  const alternate = params.has("alternate");
  const [readKind, setReadKind] = useState<"ready" | "error" | "denied">(
    params.has("denied") ? "denied" : params.has("error") ? "error" : "ready");
  const [selectedId, setSelectedId] = useState<number>();
  const rowsShown = alternate ? alternateRows : rows;
  const project = alternate ? "Research" : "ml";
  const selected = rowsShown.find(row => row.id === selectedId);
  const now = new Date();
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "+07:00", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });
  const observe = (type: string, value?: unknown) => { void globalThis.observeAuditIntent({ type, value }); };

  return <>
    <RouteShell scope="public" className="audit-log">
      <nav aria-label="Breadcrumb">
        <a href="/ml/">ml</a> <span aria-hidden="true">›</span> <a href="/ml/audit/">Audit log</a>{" "}
        <span aria-hidden="true">›</span> <span aria-current="page">Event history</span>
      </nav>
      <h1 tabIndex={-1}><History aria-hidden="true" size={20} /> Event history</h1>
      <p>Who created, changed or deleted what in {project}, from the cluster audit log.</p>
      <section className="audit-panel" aria-labelledby={activityId}>
        <header className="audit-panel-header">
          <h2 id={activityId}>Activity ({rowsShown.length})</h2>
        </header>
        <table role="table" aria-labelledby={activityId}>
          <thead role="rowgroup"><tr role="row">
            <th role="columnheader" scope="col" data-column="when">When (UTC+7)</th>
            <th role="columnheader" scope="col" data-column="who">Who</th>
            <th role="columnheader" scope="col" data-column="action">Action</th>
            <th role="columnheader" scope="col" data-column="resource">Resource</th>
            <th role="columnheader" scope="col" data-column="details">Details</th>
          </tr></thead>
          <tbody role="rowgroup">{rowsShown.map(row => {
            const action = actions[row.action];
            const type = row.resource_type.replaceAll("_", " ");
            const label = row.label ||
              `${type.charAt(0).toUpperCase()}${type.slice(1)} ${row.resource_name || row.resource_id}`;
            return <tr role="row" key={row.id}>
              <td role="cell">
                <span className="audit-cell-label" aria-hidden="true">When (UTC+7)</span>
                <div><time dateTime={row.at}>{whenLabel(row.at, now, "+07:00", time)}</time></div>
              </td>
              <td role="cell">
                <span className="audit-cell-label" aria-hidden="true">Who</span>
                <div>{row.actor.name}</div>
              </td>
              <td role="cell">
                <span className="audit-cell-label" aria-hidden="true">Action</span>
                <div><StatusBadge variant={action.tone}>{action.label}</StatusBadge></div>
              </td>
              <td role="cell">
                <span className="audit-cell-label" aria-hidden="true">Resource</span>
                <div><Button className="audit-text-button" onClick={() => {
                  setSelectedId(row.id);
                  if (params.has("revoked")) setReadKind("denied");
                  observe("select", row.id);
                }}>{label}</Button></div>
              </td>
              <td role="cell">
                <span className="audit-cell-label" aria-hidden="true">Details</span>
                <div>{row.summary}</div>
              </td>
            </tr>;
          })}</tbody>
        </table>
      </section>
    </RouteShell>
    {selectedId !== undefined && selected && <AuditEventDetails
      read={detailRead(selected, readKind, project)}
      onClose={() => {
        setSelectedId(undefined);
        if (readKind === "denied") document.querySelector("h1")?.focus();
        observe("close", selectedId);
      }} />}
  </>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
