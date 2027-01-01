// Mounts O17 from the Metrics explorer's Save action with a test owner for the
// createDashboard intent; the owner never touches the real API.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Activity, Gauge } from "lucide-react";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import {
  SaveToDashboard, type DashboardChartProjection, type DashboardProjection, type SaveToDashboardDraft,
  type SaveToDashboardFailure, type SaveToDashboardIntent,
} from "../../app/project/monitoring/save-to-dashboard";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";

declare global {
  var observeSaveToDashboard: (intent: SaveToDashboardIntent) => Promise<200 | 422>;
}

const start = "2026-12-11T11:51:00Z";
const end = "2026-12-18T11:51:00Z";

const chart: DashboardChartProjection = {
  title: "Orb CPU utilization",
  query: {
    metric: "orb.cpu.utilization",
    group_by: ["resource"],
    aggregation: "mean",
    alignment_period_s: 300,
    aligner: "mean",
    start, end,
  },
  range: "7d",
};

const dashboards: DashboardProjection[] = [
  {
    id: "dashboard-capacity", project_id: "project-ml", name: "Capacity",
    charts: [{ title: "Disk by Orb", query: { metric: "orb.disk.utilization", start, end } }],
    created_by: { id: "account-tae", name: "Tae" },
    created_at: "2026-12-14T04:00:00Z", updated_at: "2026-12-15T04:00:00Z", etag: '"dash-capacity"',
  },
  {
    id: "dashboard-incident-review", project_id: "project-ml", name: "Incident review",
    charts: [], created_at: "2026-12-16T04:00:00Z", updated_at: "2026-12-16T04:00:00Z",
  },
];

function Fixture() {
  const params = new URLSearchParams(location.search);
  const canSave = !params.has("viewer");
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<SaveToDashboardDraft>({
    chartName: "Orb CPU utilization", destination: "new", dashboardName: "Training overview",
  });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<SaveToDashboardFailure>();

  async function save(intent: SaveToDashboardIntent) {
    if (pending || !canSave) return;
    setPending(true);
    const status = await globalThis.observeSaveToDashboard(intent);
    setPending(false);
    if (status === 200) {
      setOpen(false);
      return;
    }
    setFailure({
      instruction: "A dashboard with this name already exists in ml (CONFLICT). Pick another name or save into an existing dashboard.",
      requestId: "conflict-409",
    });
  }

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Observability navigation" items={[
      { id: "monitoring", label: "Monitoring", href: "/project/metrics/", icon: <Activity size={16} />, current: "page", group: "Observability" },
      { id: "alerts", label: "Alerts", href: "/project/alerts/", icon: <Gauge size={16} />, group: "Observability" },
    ]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>ml</span>}
  >
    <main className="route-shell">
      <h1>Metrics explorer</h1>
      <p>Chart any metric in ml. Nephos keeps 7 days at full detail and 1 year of hourly averages.</p>
      <button type="button" className="dashboard-button" onClick={() => { setFailure(undefined); setOpen(true); }}>
        Save to dashboard
      </button>
    </main>
    {open && <SaveToDashboard projectId="project-ml" projectName="ml" chart={chart}
      dashboards={dashboards} draft={draft} canSave={canSave}
      pending={pending} failure={failure} onDraftChange={setDraft} onSubmit={save}
      onClose={() => { if (!pending) setOpen(false); }} />}
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
