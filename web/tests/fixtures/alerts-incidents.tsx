// Mounts O5 from the Alerts entry action of the Monitoring rail over a synthetic listIncidents page.
// The owner filters rows per query and records intents; nothing here fetches or writes.
import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Bell, ChartLine } from "lucide-react";
import {
  AlertsIncidentsView, type AlertsAction, type AlertsTab, type IncidentColumn, type IncidentsQuery,
} from "../../app/project/monitoring/alerts-incidents.tsx";
import { AppShell } from "../../components/app-shell.tsx";
import { NavRail } from "../../components/nav-rail.tsx";

export type AlertsFixtureData = {
  project: string;
  projectName: string;
  /** The owner's clock as a local ISO string so labels stay deterministic. */
  now: string;
  openIncidents: number;
  canAcknowledge: boolean;
  canCreatePolicy: boolean;
  timeWindow: { label: string; since: string } | null;
  query: IncidentsQuery;
  result: { total_size: number; next_page_token: null; items: import("../../app/project/monitoring/alerts-incidents").IncidentListRow[] };
  mode?: "ready" | "loading" | "denied" | "error";
  instruction?: string;
  requestId?: string;
};

declare global {
  var o5Data: AlertsFixtureData;
  var o5Intents: AlertsAction[];
}

// The rows from O5-alerts-incidents.png, ordered by the reference message-desc query.
export const referenceData: AlertsFixtureData = {
  project: "project-ml",
  projectName: "ml",
  now: "2026-12-18T18:51:00",
  openIncidents: 2,
  canAcknowledge: true,
  canCreatePolicy: true,
  timeWindow: { label: "Last 7 days", since: "2026-12-11T18:51:00" },
  query: { q: "", status: "", order_by: "message desc", page_size: 25 },
  result: {
    total_size: 4,
    next_page_token: null,
    items: [
      { id: "inc-train-3", kind: "high_cpu", severity: "warning", policy: { id: "policy-high-cpu", name: "High CPU" },
        resource: { id: "orb-train-3", name: "train-3" }, message: "train-3 CPU above 80% for 15 min",
        status: "resolved", raised_at: "2026-12-18T11:40:00", resolved_at: "2026-12-18T12:45:00" },
      { id: "inc-lab-legacy", kind: "range_reserved", severity: "warning", policy: { id: "policy-network", name: "Network conflict" },
        resource: { id: "orb-lab-legacy", name: "lab-legacy" }, message: "lab-legacy uses a reserved range",
        status: "open", raised_at: "2026-12-18T13:00:00", resolved_at: null },
      { id: "inc-forge-2", kind: "node_down", severity: "warning", policy: { id: "policy-node-down", name: "Node down" },
        resource: { id: "node-forge-2", name: "forge-2" }, message: "forge-2 not answering",
        status: "open", raised_at: "2026-12-18T14:08:00", resolved_at: null },
      { id: "inc-backup", kind: "backup_failed", severity: "warning", policy: { id: "policy-backup", name: "Backup failed" },
        resource: { id: "orb-web-1", name: "web-1" }, message: "Backup failed: NAS folder full",
        status: "acknowledged", raised_at: "2026-12-18T13:51:00", resolved_at: null },
    ],
  },
};

// Changed values and permissions: a viewer, a critical incident without policy or resource, and no filters.
export const alternateData: AlertsFixtureData = {
  project: "project-archive",
  projectName: "archive",
  now: "2027-01-05T09:30:00",
  openIncidents: 1,
  canAcknowledge: false,
  canCreatePolicy: false,
  timeWindow: null,
  query: { q: "", status: "open", order_by: "message", page_size: 10 },
  result: {
    total_size: 1,
    next_page_token: null,
    items: [
      { id: "inc-disk-2", kind: "quota_near_cap", severity: "critical", policy: null, resource: null,
        message: "disk-2 quota near cap", status: "open", raised_at: "2027-01-05T08:15:00", resolved_at: null },
    ],
  },
};

function Fixture() {
  const data = globalThis.o5Data;
  const [entered, setEntered] = useState(false);
  const [tab, setTab] = useState<AlertsTab>("incidents");
  const [query, setQuery] = useState(data.query);
  const [timeWindow, setTimeWindow] = useState(data.timeWindow);
  const [hidden, setHidden] = useState<IncidentColumn[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    if (entered) heading.current?.focus();
  }, [entered]);

  const rail = <NavRail label="Monitoring" onActivate={(item, event) => {
    event.preventDefault();
    if (item.id === "alerts") setEntered(true);
  }} items={[
    { id: "metrics", label: "Metrics explorer", href: "/project/metrics/", icon: <ChartLine size={16} />, group: "Monitoring" },
    { id: "alerts", label: "Alerts", href: "/project/alerts/", icon: <Bell size={16} />, group: "Monitoring",
      current: entered ? "location" : undefined },
  ]} />;

  if (!entered) return <AppShell menuPlacement="rail" project={data.projectName} menu={rail}>
    <main><h1>Monitoring</h1><p>The monitoring home opens every view in this group.</p></main>
  </AppShell>;

  // The owner's scoped read: filter rows per query, then page within the matched set.
  const now = new Date(data.now);
  const matched = data.result.items.filter(row =>
    (!query.q || row.message.toLowerCase().includes(query.q.toLowerCase())) &&
    (!query.status || row.status === query.status)).slice().sort((a, b) => query.order_by === "message desc"
    ? b.message.localeCompare(a.message) : a.message.localeCompare(b.message));
  const items = matched.slice(0, query.page_size);
  const ready = {
    kind: "ready" as const, result: { ...data.result, items, total_size: matched.length, next_page_token: null },
    query, timeWindow, pageNumber: 1, offset: 0, hiddenColumns: hidden,
    openIncidents: data.openIncidents, canCreatePolicy: data.canCreatePolicy, canAcknowledge: data.canAcknowledge,
  };
  const state = data.mode === "denied" ? { kind: "denied" as const, instruction: data.instruction ?? "Access denied." }
    : data.mode === "error" ? { kind: "error" as const, instruction: data.instruction ?? "Try again.", requestId: data.requestId }
    : data.mode === "loading" ? { kind: "loading" as const }
    : ready;

  return <AppShell menuPlacement="rail" project={data.projectName} menu={rail}>
    <AlertsIncidentsView project={data.project} projectName={data.projectName} state={state} tab={tab}
      policiesPanel={<p className="o5-policies-stand-in">Policies are owned by the O6 screen.</p>} now={now} headingRef={heading}
      onAction={action => { globalThis.o5Intents.push(action); }}
      onTabChange={next => setTab(next)}
      onQueryChange={next => setQuery(next)}
      onClearFilters={() => { setQuery({ ...query, q: "", status: "" }); setTimeWindow(null); }}
      onRemoveTimeWindow={() => setTimeWindow(null)}
      onColumnChange={(column, visible) => setHidden(prev => visible ? prev.filter(c => c !== column) : [...prev, column])}
      onPage={() => {}} />
  </AppShell>;
}

globalThis.o5Intents = globalThis.o5Intents ?? [];
const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
