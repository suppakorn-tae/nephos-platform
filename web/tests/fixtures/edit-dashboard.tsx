// Mounts O18 from a saved dashboard's Edit action with a test owner for the
// updateDashboard intent; the owner never touches the real API.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Activity, Gauge } from "lucide-react";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import {
  EditDashboard, type EditDashboardDraft, type EditDashboardFailure, type EditDashboardIntent,
} from "../../app/project/monitoring/edit-dashboard";
import type { DashboardProjection } from "../../app/project/monitoring/save-to-dashboard";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";

declare global {
  var observeUpdateDashboard: (intent: EditDashboardIntent) => Promise<200 | 412>;
}

const start = "2026-12-11T11:51:00Z";
const end = "2026-12-18T11:51:00Z";

const savedDashboard: DashboardProjection = {
  id: "dashboard-training", project_id: "project-ml", name: "Training overview",
  charts: [
    {
      title: "CPU utilization by Orb",
      query: {
        metric: "orb.cpu.utilization", group_by: ["resource"], aggregation: "mean",
        alignment_period_s: 300, aligner: "mean", start, end,
      },
      range: "6h",
    },
    {
      title: "Memory usage by Orb",
      query: {
        metric: "orb.memory.utilization", group_by: ["resource"], aggregation: "mean",
        alignment_period_s: 300, aligner: "mean", start, end,
      },
    },
    {
      title: "Peak CPU utilization by Orb",
      query: {
        metric: "orb.cpu.utilization", group_by: ["resource"], aggregation: "max",
        alignment_period_s: 300, aligner: "max", start, end,
      },
      range: "1d",
    },
  ],
  created_by: { id: "account-tae", name: "Tae" },
  created_at: "2026-12-14T04:00:00Z", updated_at: "2026-12-15T04:00:00Z", etag: '"dash-training-v1"',
};

function Fixture() {
  const params = new URLSearchParams(location.search);
  const canSave = !params.has("viewer");
  const initialDashboard = params.has("extra-chart")
    ? savedDashboard : { ...savedDashboard, charts: savedDashboard.charts.slice(0, 2) };
  const [open, setOpen] = useState(false);
  const [dashboard, setDashboard] = useState(initialDashboard);
  const [draft, setDraft] = useState<EditDashboardDraft>(() => ({
    name: initialDashboard.name,
    slots: initialDashboard.charts.map((_, index) => String(index)),
    range: "6h",
  }));
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<EditDashboardFailure>();

  async function save(intent: EditDashboardIntent) {
    if (pending || !canSave) return;
    setPending(true);
    const status = await globalThis.observeUpdateDashboard(intent);
    setPending(false);
    if (status === 200) {
      setOpen(false);
      return;
    }
    // 412: the owner refreshed getDashboard; the draft stays so the edit is reviewed.
    setDashboard({
      ...initialDashboard, charts: initialDashboard.charts.slice(0, -1),
      etag: '"dash-training-v2"', updated_at: "2026-12-16T04:00:00Z",
    });
    setFailure({
      instruction: "Another member saved this dashboard first (PRECONDITION_FAILED). Review the refreshed charts and save again.",
      requestId: "precondition-412",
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
      <h2>Saved dashboards</h2>
      <ul>
        <li>
          <span>{dashboard.name}</span>
          <button type="button" className="dashboard-button" aria-label={`Edit ${dashboard.name}`}
            onClick={() => { setFailure(undefined); setOpen(true); }}>
            Edit
          </button>
        </li>
      </ul>
    </main>
    {open && <EditDashboard projectId="project-ml" projectName="ml" dashboard={dashboard}
      draft={draft} canSave={canSave} pending={pending} failure={failure}
      onDraftChange={setDraft} onSubmit={save}
      onClose={() => { if (!pending) setOpen(false); }} />}
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
