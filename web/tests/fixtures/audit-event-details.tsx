// Supplies synthetic project audit data and an owner for the O9 and O26 browser tests.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { History } from "lucide-react";
import { AuditEventDetails, type AuditEventDetailsProps } from "../../app/admin/audit/audit-event-details";
import { ProjectActivity, type ProjectActivityProps } from "../../app/admin/audit/project-activity";
import { AppShell } from "../../components/app-shell";
import { RouteShell } from "../../components/route-shell";
import { NavRail } from "../../components/nav-rail";
import type { AuditRow } from "../../app/admin/audit/audit-table";

type Row = AuditRow;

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
    resource_id: "orb-web-0", resource_name: "web-0", canSelect: false, summary: "Root disk deleted with it" },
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
  const params = new URLSearchParams(location.search);
  const alternate = params.has("alternate");
  const inHistory = location.pathname === "/ml/event-history/";
  const restricted = params.has("restricted");
  const [readKind, setReadKind] = useState<"ready" | "error" | "denied">(
    params.has("denied") ? "denied" : params.has("error") ? "error" : "ready");
  const [listFailed, setListFailed] = useState(params.has("listError"));
  const [selectedId, setSelectedId] = useState<number>();
  const [filters, setFilters] = useState<ProjectActivityProps["filters"]>({
    q: "", actor: "", action: "", range: { preset: alternate ? "30d" : "7d" },
  });
  const [hiddenColumns, setHiddenColumns] = useState<NonNullable<ProjectActivityProps["hiddenColumns"]>>([]);
  const [pageSize, setPageSize] = useState(alternate ? 10 : 25);
  const scopedRows = alternate ? alternateRows : rows;
  const rowsShown = filters.range?.preset === "1d" ? scopedRows.slice(0, 2) : scopedRows;
  const project = alternate ? "Research" : "ml";
  const selected = rowsShown.find(row => row.id === selectedId);
  const observe = (type: string, value?: unknown) => { void globalThis.observeAuditIntent({ type, value }); };
  const changeFilters = (next: ProjectActivityProps["filters"]) => {
    setFilters(next);
    observe("filters", next);
  };

  return <AppShell project={<span>{project}</span>} menuPlacement="rail" menu={
    <NavRail label="Audit log navigation" items={[{
      id: "history", href: "/ml/event-history/", label: "Event history", group: "Audit log",
      icon: <History size={16} />, current: inHistory ? "page" : undefined,
    }]} onActivate={() => {}} />
  }>
    {inHistory ? <ProjectActivity project={{ name: project, href: "/ml/" }} auditHref="/ml/audit/"
      read={readKind === "denied" ? { kind: "denied", requestId: "audit-activity-fixture" }
        : listFailed ? { kind: "error", requestId: "audit-activity-fixture" }
          : { kind: "ready", page: { items: rowsShown, total_size: alternate ? 12 : rowsShown.length,
            next_page_token: alternate ? "opaque-next" : null } }}
      filters={filters} actors={alternate ? [{ id: "account-casey", name: "Casey" }] : [tae, mai]}
      timeZone={alternate ? "UTC" : "+07:00"} order={alternate ? "ascending" : "descending"}
      pagination={{ number: alternate ? 2 : 1, offset: alternate ? 10 : 0, pageSize, pageSizes: [10, 25] }}
      selectedId={selectedId} hiddenColumns={hiddenColumns}
      onFiltersChange={restricted ? undefined : changeFilters}
      onPresetChange={restricted ? undefined : preset => {
        setFilters({ ...filters, range: { preset } });
        observe("preset", preset);
      }}
      onCustomRange={restricted ? undefined : () => observe("custom-range")}
      onRetry={() => { setListFailed(false); observe("retry"); }}
      onColumnsChange={restricted ? undefined : setHiddenColumns}
      onPageChange={restricted ? undefined : token => observe("page", token)}
      onPageSizeChange={restricted ? undefined : size => { setPageSize(size); observe("page-size", size); }}
      onExport={restricted ? undefined : () => observe("export")}
      onSelect={restricted ? undefined : id => {
        setSelectedId(id);
        if (params.has("revoked")) setReadKind("denied");
        observe("select", id);
      }} /> : <RouteShell title="Audit log" scope="public" />}
    {selectedId !== undefined && selected && <AuditEventDetails
      read={detailRead(selected, readKind, project)}
      onClose={() => {
        setSelectedId(undefined);
        if (readKind === "denied") document.querySelector("h1")?.focus();
        observe("close", selectedId);
      }} />}
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
