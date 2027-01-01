// Mounts O8 through O5 Details or a bell entry using synthetic owner state.
import { useLayoutEffect, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { Bell, ChartLine } from "lucide-react";
import { AlertsIncidentsView, type AlertsTab } from "../../app/project/monitoring/alerts-incidents";
import { IncidentView, type IncidentAction, type IncidentState } from "../../app/project/monitoring/incident";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";

const now = new Date("2026-12-18T11:51:00Z");
const samples = [53, 44, 56, 60, 66, 53, 54, 57, 55, 58, 54, 56, 49, 51, 49, 62, 55, 50, 54, 40, 49, 44,
  36, 40, 31, 34, 38, 32, 35, 84, 87, 91, 93, 97, 93, 90, 87, 84, 37, 36, 39, 37, 42, 44, 40, 49, 47, 51,
  55, 58, 66, 68, 72, 66, 60, 58, 61, 53, 64, 67, 60, 65, 62, 66, 55, 49, 55, 54, 50];
const start = Date.parse("2026-12-17T23:00:00Z");
const end = Date.parse("2026-12-18T11:00:00Z");
const reference = {
  id: "inc-train-3", kind: "policy", severity: "warning", status: "resolved", project_id: "project-ml",
  message: "train-3 CPU above 80% for 15 min",
  policy: { id: "policy-high-cpu", name: "High CPU" },
  resource: { type: "orb", id: "orb-train-3", name: "train-3" },
  raised_at: "2026-12-18T04:40:00Z", resolved_at: "2026-12-18T05:45:00Z", peak: 97,
  timeline: [
    { at: "2026-12-18T04:40:00Z", event: "Opened: CPU above 80% since 11:25" },
    { at: "2026-12-18T05:45:00Z", event: "Resolved: CPU below 80% for 5 min" },
    { at: "2026-12-18T04:58:00Z", event: "Tae acknowledged" },
  ],
} as const;
const changed = {
  id: "inc-volume-9", kind: "policy", severity: "critical", status: "open", project_id: "project-archive",
  message: "Archive volume crossed its sustained space usage threshold",
  policy: { id: "policy-disk-9", name: "Disk space" },
  resource: { type: "volume", id: "volume-9", name: "archive-volume-9" },
  raised_at: "2026-12-18T08:07:00Z", peak: 93,
  timeline: [{ at: "2026-12-18T08:07:00Z", event: "Opened: volume usage above 90%" }],
} as const;

export const referenceProps: ComponentProps<typeof IncidentView> = {
  project: reference.project_id, projectName: "ml", incident: reference.id, tab: "incidents", timeZone: "Asia/Bangkok",
  now, onAction: () => {},
  state: {
    kind: "ready", detail: reference, canOpenResource: true, canOpenMetrics: true, canOpenPolicy: true, canEditPolicy: true,
    canAcknowledge: true, peakLabel: "97% at 12:02", notificationSummary: "Bell, 4 members",
    chart: {
      title: "train-3 · CPU utilization", description: "Today · % of 4 vCPU", minimum: 100, unit: "%", fill: true,
      window: { start: new Date(start).toISOString(), end: new Date(end).toISOString() },
      threshold: 80,
      traces: [{
        label: "train-3 · mean", latest: 50,
        segments: [samples.map((value, index) => [start + (end - start) * index / (samples.length - 1), value])],
      }],
    },
  },
};

export const alternateProps: ComponentProps<typeof IncidentView> = {
  ...referenceProps, project: changed.project_id, projectName: "archive", incident: changed.id, timeZone: "UTC",
  state: { kind: "ready", detail: changed },
};

declare global {
  var o8Intents: IncidentAction[];
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const role = params.get("role");
  const props = role ? alternateProps : referenceProps;
  const baseState = props.state;
  if (baseState.kind !== "ready") throw new Error("Expected a ready fixture");
  const row = role ? changed : reference;
  const [selected, setSelected] = useState(params.get("incident"));
  const [tab, setTab] = useState<AlertsTab>(params.get("tab") === "policies" ? "policies" : "incidents");
  const [failed, setFailed] = useState(params.has("error"));
  const [ackOpen, setAckOpen] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [returnTo, setReturnTo] = useState<HTMLElement | null>(null);
  const canAcknowledge = role === "member" || !!baseState.canAcknowledge;

  useLayoutEffect(() => {
    if (selected) return;
    if (returnTo?.isConnected) returnTo.focus();
    else if (returnTo) document.querySelector<HTMLButtonElement>('[data-incident] button[aria-label^="Details"]')?.focus();
  }, [returnTo, selected]);

  function select(incident: string | null) {
    const url = new URL(location.href);
    if (incident) url.searchParams.set("incident", incident);
    else url.searchParams.delete("incident");
    url.searchParams.set("tab", tab);
    history.replaceState(null, "", url);
    setSelected(incident);
  }

  function enter(incident: string) {
    if (document.activeElement instanceof HTMLElement) setReturnTo(document.activeElement);
    select(incident);
  }

  function handle(action: IncidentAction) {
    globalThis.o8Intents.push(action);
    if (action.kind === "back") { setTab(action.tab); select(null); }
    if (action.kind === "refresh") setFailed(false);
    if (action.kind === "setAcknowledgementOpen") setAckOpen(action.open);
    if (action.kind === "acknowledgeIncident") { setAcknowledged(true); setAckOpen(false); }
  }

  const denied = params.has("denied");
  const state: IncidentState = denied ? { kind: "denied", instruction: "You no longer have access to this incident.", requestId: "req-o8-denied" }
    : failed ? { kind: "error", instruction: "Retry the incident read.", requestId: "req-o8" }
    : { ...baseState, detail: { ...row, status: acknowledged ? "acknowledged" : row.status }, canAcknowledge,
      acknowledgement: { open: ackOpen } };

  const rail = <NavRail label="Monitoring" onActivate={(_item, event) => event.preventDefault()} items={[
    { id: "metrics", label: "Metrics explorer", href: "/project/metrics/", icon: <ChartLine size={16} />, group: "Monitoring" },
    { id: "alerts", label: "Alerts", href: "/project/alerts/", icon: <Bell size={16} />, group: "Monitoring", current: "location" },
  ]} />;

  return <AppShell menuPlacement="rail" menu={rail} project={props.projectName}
    notifications={<Button aria-label="Open incident from bell" onClick={() => enter(row.id)}><Bell size={16} /></Button>}>
    {selected ? <IncidentView {...props} incident={selected} tab={tab} state={state} onAction={handle} />
      : <AlertsIncidentsView project={props.project} projectName={props.projectName} tab={tab} onTabChange={setTab}
        policiesPanel={<p>Policy list</p>} now={now}
        state={{ kind: "ready", result: { items: [row], total_size: 1 },
          query: { q: "", status: "", order_by: "message", page_size: 25 }, timeWindow: null,
          pageNumber: 1, offset: 0, hiddenColumns: [], openIncidents: row.status === "open" ? 1 : 0,
          canCreatePolicy: false, canAcknowledge }}
        onAction={action => { if (action.kind === "openIncident") enter(action.incidentId); }}
        onQueryChange={() => {}} onClearFilters={() => {}} onRemoveTimeWindow={() => {}}
        onColumnChange={() => {}} onPage={() => {}} />}
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) {
  globalThis.o8Intents = [];
  createRoot(root).render(<Fixture />);
}
