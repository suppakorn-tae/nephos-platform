// Supplies synthetic cluster audit data and an owner for the A22 and A72 browser tests.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Archive, Database, History, LayoutGrid, Network, Server, Settings, Users } from "lucide-react";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { AuditLog, type AuditLogProps } from "../../app/admin/audit/audit-log";
import { ClusterAuditEvent } from "../../app/admin/audit/cluster-audit-event";
import { ClusterMenu } from "../../app/admin/cluster-menu";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { RouteShell } from "../../components/route-shell";
import type { ClusterStatus } from "../../data/contract";

type ReadyPage = Extract<AuditLogProps["read"], { kind: "ready" }>["page"];
// The spec freezes the browser clock at 2026-12-26T12:00:00Z, so the rows sit on the
// +07:00 timeZone's today (26 Dec), yesterday (25 Dec) and an older day (16 Dec), which
// render the design copy's "Today, 14:13", "Yesterday, 22:10" and "16 Dec, 11:30".
const rows: ReadyPage["items"] = [
  { id: 7, at: "2026-12-26T07:13:00Z", actor: { kind: "strata", name: "Strata" },
    action: "update", resource_type: "node", resource_id: "node-atlas", resource_name: "atlas",
    summary: "Promoted to stand-in control node" },
  { id: 6, at: "2026-12-26T07:08:00Z", actor: { kind: "strata", name: "Strata" },
    action: "update", resource_type: "node", resource_id: "node-forge-2", resource_name: "forge-2",
    summary: "Stopped answering, marked Down" },
  { id: 5, at: "2026-12-26T04:02:00Z", actor: { kind: "account", id: "account-ren", name: "Ren" },
    action: "update", resource_type: "orb", resource_id: "orb-train-3", resource_name: "train-3",
    project_id: "project-ml", projectName: "ml", summary: "Resized to n1.large, live" },
  { id: 4, at: "2026-12-26T02:01:00Z", actor: { kind: "account", id: "account-ren", name: "Ren" },
    action: "update", resource_type: "pool", resource_id: "pool-hdd", resource_name: "hdd-thin",
    summary: "Warn 80% → 70%, block 90% → 85%", detail: { private: "raw-storage-detail" } },
  { id: 3, at: "2026-12-25T15:10:00Z", actor: { kind: "account", id: "account-sol", name: "Sol" },
    action: "create", resource_type: "orb", resource_id: "orb-ci-2", resource_name: "ci-2",
    project_id: "project-courses", projectName: "course-sen201", summary: "n1.medium on forge-2" },
  { id: 2, at: "2026-12-25T11:02:00Z", actor: { kind: "account", id: "account-ren", name: "Ren" },
    action: "update", resource_type: "sign-in", resource_id: "cluster",
    summary: "SSO client secret replaced", detail: { private: "this-value-must-never-render" } },
  { id: 1, at: "2026-12-16T04:30:00Z", actor: { kind: "account", id: "account-ren", name: "Ren" },
    action: "delete", resource_type: "node", resource_id: "node-boreas", resource_name: "boreas",
    summary: "Certificate revoked" },
];
const alternateRows: ReadyPage["items"] = [{
  id: 12, at: "2027-01-01T09:55:00Z", actor: { kind: "account", id: "account-casey", name: "Casey" },
  action: "create", resource_type: "volume", resource_id: "volume-label",
  resource_name: "laboratory-backup-with-a-long-hyphenated-name", project_id: "project-research",
  projectName: "Research", summary: "Added a volume in the research project",
}];

const status: ClusterStatus = {
  status: "degraded", quorum: "holds", voters_up: 3, voters: 3, nodes_up: 3, nodes: 4,
  down: [{ node: { id: "node-forge-2", name: "forge-2" }, since: "2026-12-26T07:08:00Z" }],
};

declare global {
  var observeAuditIntent: (intent: unknown) => Promise<void>;
}

function Fixture() {
  const viewingAudit = location.pathname === "/admin/audit/";
  const params = new URLSearchParams(location.search);
  const alternate = params.has("alternate");
  const viewEvent = params.has("viewEvent");
  const [readKind, setReadKind] = useState(params.has("denied") ? "denied" : params.has("error") ? "error" : "ready");
  const [filters, setFilters] = useState<AuditLogProps["filters"]>({
    q: "", actor: "", project: "",
    range: alternate ? undefined : { label: "Last 7 days", since: "2026-12-15T00:00:00Z" },
  });
  const [pageSize, setPageSize] = useState(25);
  const [cursor, setCursor] = useState<string>();
  const [selectedId, setSelectedId] = useState<number>();
  const [hiddenColumns, setHiddenColumns] = useState<AuditLogProps["hiddenColumns"]>([]);
  const offset = cursor === "next-cursor" ? pageSize : 0;
  const scopedRows = (alternate ? alternateRows : rows).filter(event =>
    (!filters.actor || event.actor.id === filters.actor)
    && (!filters.project || event.project_id === filters.project)
    && (!filters.q || [event.summary, event.resource_name].some(text => text?.toLowerCase().includes(filters.q.toLowerCase()))));
  const read: AuditLogProps["read"] = readKind === "denied" || readKind === "error"
    ? { kind: readKind, requestId: "audit-request-fixture" }
    : { kind: "ready", page: {
      items: scopedRows.slice(offset, offset + pageSize), total_size: scopedRows.length,
      next_page_token: offset + pageSize < scopedRows.length ? "next-cursor" : undefined,
    } };
  const selectedEvent = read.kind === "ready" ? read.page.items.find(event => event.id === selectedId) : undefined;
  const overviewHref = "/admin/overview/";
  const items = [
    ["Overview", overviewHref, LayoutGrid], ["Nodes", "/admin/nodes/", Server], ["Storage pools", "/admin/pools/", Database],
    ["Cluster settings", "/admin/settings/", Settings], ["Users", "/admin/users/", Users], ["Network", "/admin/network/", Network],
    ["Backups", "/admin/backups/", Archive], ["Audit log", "/admin/audit/", History],
  ] as const;
  const observe = (type: string, value?: unknown) => { void globalThis.observeAuditIntent({ type, value }); };

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Cluster navigation" onActivate={() => {}} items={items.map(([label, href, Icon]) =>
      ({ id: href, label, href, group: "Cluster", icon: <Icon size={16} aria-hidden="true" />, current: href === location.pathname ? "page" : undefined }))} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>Administration</span>}
    cluster={<ClusterMenu status={{ kind: "ready", value: status }} overview={{ kind: "loading" }}
      retryStatus={() => {}} retryOverview={() => {}} />}>
    {viewingAudit ? <><AuditLog read={read} filters={filters}
      actors={alternate ? [{ id: "account-casey", name: "Casey" }]
        : [{ id: "account-ren", name: "Ren" }, { id: "account-sol", name: "Sol" }]}
      projects={alternate ? [{ id: "project-research", name: "Research" }]
        : [{ id: "project-ml", name: "ml" }, { id: "project-courses", name: "course-sen201" }]}
      timeZone={alternate ? "UTC" : "+07:00"} order={alternate ? "ascending" : "descending"}
      pagination={{ pageSize, pageSizes: [5, 25], offset, number: cursor ? 2 : 1, previous: cursor ? {} : undefined }}
      hiddenColumns={hiddenColumns} selectedId={selectedId}
      onFiltersChange={value => { setFilters(value); setCursor(undefined); observe("filters", value); }}
      onPageSizeChange={size => { setPageSize(size); setCursor(undefined); observe("pageSize", size); }}
      onPageChange={token => { setCursor(token); observe("page", token); }}
      onSelect={alternate && !viewEvent ? undefined : id => {
        setSelectedId(id);
        if (viewEvent && params.has("revoked")) setReadKind("denied");
        observe("select", id);
      }}
      onColumnsChange={setHiddenColumns}
      onExport={alternate ? undefined : () => observe("export")}
      onRetry={() => { observe("retry"); setReadKind("ready"); }} />
      {viewEvent && selectedId !== undefined && <ClusterAuditEvent
        read={read.kind === "denied" ? { kind: "denied", requestId: read.requestId }
          : selectedEvent ? {
            kind: "ready",
            event: selectedEvent,
            ...(selectedEvent.id === 4 ? {
              category: "Storage settings",
              actionLabel: "Updated storage thresholds",
              resourceLabel: `${selectedEvent.resource_name} · hestia`,
              fields: [{ label: "Warning", value: "70%" }, { label: "Block", value: "85%" }],
              nextStep: "Compare the new thresholds with the current pool use in Storage pools.",
            } : {}),
          } : { kind: "error" }}
        onClose={() => {
          setSelectedId(undefined);
          if (read.kind === "denied") document.querySelector("h1")?.focus();
          observe("close", selectedId);
        }} />}
    </> : <RouteShell scope="public" title="Cluster overview" />}
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
