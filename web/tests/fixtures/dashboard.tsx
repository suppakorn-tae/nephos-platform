// Mounts the G17 dashboard with typed fixtures and records owner callbacks.
import { createRoot } from "react-dom/client";
import { ToastProvider } from "../../components/feedback/toast";
import { DashboardView } from "../../app/project/overview/dashboard-view";
import type { DashboardViewProps } from "../../app/project/overview/dashboard-view";

type RecordedEvent = { event: string };

declare global {
  interface Window {
    dashboardFixture: Partial<DashboardViewProps>;
    dashboardEvents: RecordedEvent[];
  }
}

const record = (event: string) => { window.dashboardEvents.push({ event }); };

function Dashboard() {
  const initial = window.dashboardFixture;
  const callbacks: Pick<DashboardViewProps, "onRetrySummary" | "onRetryCluster" | "onRetryActivity"
    | "onRetryStream" | "onCreateOrb"> = {
    onRetrySummary: () => record("retry-summary"),
    onRetryCluster: () => record("retry-cluster"),
    onRetryActivity: () => record("retry-activity"),
    onRetryStream: () => record("retry-stream"),
    onCreateOrb: () => record("create-orb"),
  };
  // The fixture global carries only the keys the permutation sets; JSON drops the rest.
  const view: DashboardViewProps = {
    selection: { kind: "selected", projectId: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07" },
    projectName: "ml",
    projectDescription: "Model training",
    role: "owner",
    readOnly: false,
    stream: { kind: "live" },
    summary: { kind: "loading" },
    cluster: { kind: "loading" },
    activity: { kind: "loading" },
    ...callbacks,
    ...initial,
  };
  return <ToastProvider><DashboardView {...view} /></ToastProvider>;
}

window.dashboardEvents = window.dashboardEvents ?? [];
createRoot(document.getElementById("fixture")!).render(<Dashboard />);
