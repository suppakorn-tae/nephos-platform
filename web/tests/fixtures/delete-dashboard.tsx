// Mounts O19 from a saved dashboard's Delete action with a test owner for the
// deleteDashboard intent; the owner never touches the real API.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Activity, Gauge } from "lucide-react";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import {
  DeleteDashboard, type DeleteDashboardFailure, type DeleteDashboardIntent,
} from "../../app/project/monitoring/delete-dashboard";
import type { DashboardProjection } from "../../app/project/monitoring/save-to-dashboard";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";

declare global {
  var observeDeleteDashboard: (intent: DeleteDashboardIntent) => Promise<204 | 412>;
}

const start = "2026-12-11T11:51:00Z";
const end = "2026-12-18T11:51:00Z";

const dashboards: DashboardProjection[] = [
  {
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
        range: "6h",
      },
    ],
    created_by: { id: "account-tae", name: "Tae" },
    created_at: "2026-12-14T04:00:00Z", updated_at: "2026-12-15T04:00:00Z", etag: '"dash-training-v1"',
  },
  {
    id: "dashboard-capacity", project_id: "project-ml", name: "Capacity",
    charts: [{ title: "Disk by Orb", query: { metric: "orb.disk.utilization", start, end } }],
    created_at: "2026-12-16T04:00:00Z", updated_at: "2026-12-16T04:00:00Z",
  },
];

function Fixture() {
  const params = new URLSearchParams(location.search);
  const canDelete = !params.has("viewer");
  const [items, setItems] = useState(dashboards);
  const [openId, setOpenId] = useState<string>();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<DeleteDashboardFailure>();
  const dashboard = items.find(item => item.id === openId);

  async function remove(intent: DeleteDashboardIntent) {
    if (pending || !canDelete) return;
    setPending(true);
    const status = await globalThis.observeDeleteDashboard(intent);
    setPending(false);
    if (status === 204) {
      setItems(previous => previous.filter(item => item.id !== intent.dashboardId));
      setOpenId(undefined);
      return;
    }
    // 412: the owner refreshed getDashboard; the dialog stays so the change is reviewed.
    setItems(previous => previous.map(item => item.id === intent.dashboardId
      ? { ...item, etag: '"dash-training-v2"', updated_at: "2026-12-16T04:00:00Z" } : item));
    setFailure({
      instruction: "Another member changed this dashboard first (PRECONDITION_FAILED). Review the refreshed dashboard and delete again.",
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
        {items.map(item =>
          <li key={item.id}>
            <span>{item.name}</span>
            <button type="button" className="dashboard-button" aria-label={`Delete ${item.name}`}
              onClick={() => { setFailure(undefined); setOpenId(item.id); }}>
              Delete
            </button>
          </li>)}
      </ul>
    </main>
    {dashboard && <DeleteDashboard projectId="project-ml" projectName="ml" dashboard={dashboard}
      canDelete={canDelete} pending={pending} failure={failure}
      onDelete={remove} onCancel={() => { if (!pending) setOpenId(undefined); }} />}
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
