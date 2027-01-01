// Mounts O7 from the real Alerts toolbar. All reads and writes are synthetic.
import { Bell, ChartLine } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { AlertsIncidentsView } from "../../app/project/monitoring/alerts-incidents";
import { AlertsPoliciesPanel, type PolicyQuery } from "../../app/project/monitoring/alerts-policies";
import {
  CreateAlertPolicy, type AlertPolicyCreateDraft, type CreatePolicyPreview,
} from "../../app/project/monitoring/create-alert-policy";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";

type Props = ComponentProps<typeof CreateAlertPolicy>;
declare global {
  var o7Creates: Parameters<Props["onCreate"]>[0][];
  var o7Previews: Parameters<Props["onPreview"]>[0][];
}

const referenceRows = [
  ["High CPU", "CPU utilization > 80% for 15 min", "All Orbs in ml"],
  ["Quota near cap", "Any quota > 90% used", "ml"],
  ["Network conflict", "Built in: a VPC range becomes reserved", "VPCs owned by ml"],
  ["Node down", "Built in: node stops answering", "Nodes running ml’s Orbs"],
  ["Backup failed", "Built in: a backup job fails", "Orbs with backups"],
  ["Low disk", "Disk used > 90% for 30 min", "train-data, db-1-data"],
].map(([name, conditionLabel, appliesTo], index) => ({
  id: String(index), name, conditionLabel, appliesTo, enabled: true,
  built_in: null, openIncidents: Number(index === 2), allowedCommands: [],
}));

const start = "2026-12-17T18:00:00Z";
const end = "2026-12-18T18:00:00Z";
const interval = 900;
const series = ["dev-1", "train-3", "web-1"].map((label, colorIndex) => ({
  id: label, label, colorIndex,
  points: Array.from({ length: 97 }, (_, i) => [
    Date.parse(start) + i * interval * 1000,
    [65, 83, 34][colorIndex] + 6 * Math.sin(i / 9 + colorIndex) + 2 * Math.sin(i * 2.3) +
      (colorIndex === 1 && (i === 5 || i === 56) ? 13 : 0),
  ] as const),
}));

function Fixture() {
  const params = new URLSearchParams(location.search);
  const alternate = params.has("alternate");
  const projectName = alternate ? "Build engineering" : "ml";
  const projectId = alternate ? "build" : "project-ml";
  const unit = alternate ? "GiB" : "%";
  const [open, setOpen] = useState(false);
  const [canCreate, setCanCreate] = useState(!params.has("viewer"));
  const [canPreview, setCanPreview] = useState(true);
  const [draft, setDraft] = useState<AlertPolicyCreateDraft>({
    name: alternate ? "Disk reserve" : "Memory pressure",
    condition: {
      metric: alternate ? "disk.free" : "orb.memory", scope: alternate ? "build-cache" : "all",
      aggregation: alternate ? "min" : "mean", comparison: alternate ? "below" : "above",
      threshold: alternate ? "12.5" : "90", duration: alternate ? "1800" : "600",
    },
  });
  const [preview, setPreview] = useState<CreatePolicyPreview>(alternate ? {
    kind: "ready", wouldHaveTripped: 0,
  } : {
    kind: "ready", wouldHaveTripped: 2, chart: {
      query: { start, end, metric: draft.condition.metric }, unit, interval, series, threshold: 90, timeZone: "UTC",
    },
  });
  const [rejection, setRejection] = useState<Props["rejection"]>();
  const [query, setQuery] = useState<PolicyQuery>({ filter: "", order_by: "name", page_size: 25 });
  const choices = {
    metric: [{ value: "orb.memory", label: "Orb · Memory used" }, { value: "disk.free", label: "Disk · Free space" }],
    scope: [{ value: "all", label: `All Orbs in ${projectName}` }, { value: "build-cache", label: "Build cache" }],
    aggregation: [{ value: "mean", label: "Mean per Orb" }, { value: "min", label: "Minimum" }],
    duration: [{ value: "600", label: "10 minutes" }, { value: "1800", label: "30 minutes" }],
  };
  const rows = alternate ? [] : referenceRows.filter(row => row.name.toLowerCase().includes(query.filter.toLowerCase()));

  return <AppShell menuPlacement="rail" project={projectName}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    menu={<NavRail label="Monitoring" onActivate={(_, event) => event.preventDefault()} items={[
      { id: "metrics", label: "Metrics explorer", href: "/project/metrics/", icon: <ChartLine size={16} />, group: "Monitoring" },
      { id: "alerts", label: "Alerts", href: "/project/alerts/", icon: <Bell size={16} />, group: "Monitoring", current: "location" },
    ]} />}>
    <AlertsIncidentsView project={projectId} projectName={projectName} tab="policies" onTabChange={() => {}}
      state={{ kind: "ready", result: { items: [], total_size: 0 },
        query: { q: "", order_by: "message", status: "", page_size: 25 }, offset: 0, pageNumber: 1,
        timeWindow: null, hiddenColumns: [], openIncidents: alternate ? 0 : 2,
        canCreatePolicy: canCreate, canAcknowledge: false }}
      onAction={action => { if (action.kind === "createPolicy" && canCreate) setOpen(true); }}
      onQueryChange={() => {}} onColumnChange={() => {}} onClearFilters={() => {}}
      onRemoveTimeWindow={() => {}} onPage={() => {}}
      policiesPanel={<AlertsPoliciesPanel projectId={projectId}
        state={{ kind: "ready", result: { items: rows, total_size: rows.length }, query, hiddenColumns: [], offset: 0, pageNumber: 1 }}
        onQueryChange={setQuery} onAction={() => {}} onColumnChange={() => {}}
        onPage={() => {}} onRetry={() => {}} onExit={() => {}} />} />
    {open && <CreateAlertPolicy projectId={projectId} projectName={projectName} choices={choices} unit={unit}
      draft={draft} canCreate={canCreate} canPreview={canPreview} preview={preview} rejection={rejection}
      onDraftChange={next => {
        if (next.condition !== draft.condition) setPreview({ kind: "idle" });
        setDraft(next);
      }}
      onClose={() => setOpen(false)}
      onCreate={intent => {
        if (!canCreate) return;
        globalThis.o7Creates.push(intent);
        setRejection({ instruction: "Choose an available threshold and try again.", requestId: "policy-422" });
        if (alternate) setCanCreate(false);
      }}
      onPreview={intent => {
        if (!canPreview) return;
        globalThis.o7Previews.push(intent);
        setPreview({ kind: "failed", instruction: "Try the preview again." });
        if (globalThis.o7Previews.length > 1) setCanPreview(false);
      }} />}
  </AppShell>;
}

globalThis.o7Creates = [];
globalThis.o7Previews = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
