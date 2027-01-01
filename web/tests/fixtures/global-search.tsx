// Mounts U41-G10 in the shared shell with a fixture owner for the search read and commands.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ToastProvider } from "../../components/feedback/toast";
import { Bell, CircleHelp, LayoutDashboard } from "lucide-react";
import { GlobalSearch, type GlobalSearchProps } from "../../app/account/global-search";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { DashboardView } from "../../app/project/overview/dashboard-view";
import { ProjectSwitcher } from "../../app/projects/project-switcher";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import type { Project } from "../../data/contract";

declare global {
  var observeSearch: (action: { type: string; value: string }) => Promise<void>;
}

const params = new URLSearchParams(location.search);
const alternate = params.has("alternate");
const account = { id: "test-account", name: "Test user" };
const project: Project = {
  id: alternate ? "edge-project" : "training-project",
  name: alternate ? "edge" : "ml",
  description: alternate ? "Regional services" : "Model training",
  created_by: account,
  created_at: "2026-12-18T03:12:00Z",
  my_role: alternate ? "viewer" : "owner",
};
const web = { id: "web-project", name: "web" };
const noAction = () => {};
type ReadyRead = Extract<GlobalSearchProps["read"], { kind: "ready" }>;
const hits: ReadyRead["results"] = alternate ? [
  { key: "network-4", type: "vpc", name: "edge-net", project, canOpen: true },
  { key: "remote-5", type: "orb", name: "edge-private", project: web, canOpen: false },
  { key: "chart-6", type: "chart", name: "edge memory", project, canOpen: false },
] : [
  { key: "orb-1", type: "orb", name: "db-1", project, subtitle: "Orb · n1.large · forge-2 · Unknown", canOpen: true },
  { key: "volume-2", type: "volume", name: "db-1-data", project, subtitle: "Volume · 200 GiB · attached to db-1", canOpen: true },
  { key: "backup-3", type: "backup", name: "db-1 · today 03:12", project, subtitle: "Backup · 5.4 GiB", canOpen: true },
  { key: "cpu", type: "chart", name: "db-1 · CPU utilization", project, subtitle: "Open in Metrics explorer", canOpen: true },
  { key: "orb-4", type: "orb", name: "db-main", project: web, subtitle: "Orb in web · Running", canOpen: true },
];

function Fixture() {
  const [query, setQuery] = useState("");
  const [failed, setFailed] = useState(params.has("failure"));
  const read: GlobalSearchProps["read"] = failed
    ? { kind: "error", requestId: "search-fixture-42" }
    : { kind: "ready", results: hits.filter(hit => hit.name.includes(query.trim())) };

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Project navigation" items={[
      { id: "dashboard", label: "Dashboard", href: "#dashboard", icon: <LayoutDashboard size={16} />, current: "page", group: "Project" },
    ]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={noAction} onActivate={noAction} onToggleFavorite={noAction} />}
    project={<ProjectSwitcher projects={[project]} accountId={account.id} active={project} select={noAction} />}
    search={<GlobalSearch project={project} query={query} read={read}
      onQueryChange={value => { setQuery(value); void globalThis.observeSearch({ type: "query", value }); }}
      onOpenResult={value => { void globalThis.observeSearch({ type: "open", value }); }}
      onSearchAll={alternate ? undefined : value => { void globalThis.observeSearch({ type: "all", value }); }}
      onRetry={() => { setFailed(false); void globalThis.observeSearch({ type: "retry", value: query }); }} />}
    notifications={<Button aria-label="Notifications"><Bell size={16} /></Button>}
    help={<Button aria-label="Help"><CircleHelp size={16} /></Button>}>
    <DashboardView selection={{ kind: "selected", projectId: project.id }}
      projectName={project.name} projectDescription={project.description} role={project.my_role}
      readOnly={false} stream={{ kind: "live" }}
      summary={{ kind: "ready", value: {
        project, counts: { orbs: { total: 6 }, volumes: { total: 5 }, backups: { total: 2 }, alerts: { total: 2 } },
        quotas: { project_id: project.id, lines: [
          { resource: "millivcpu", used: 12000, cap: 32000, source: "project" },
          { resource: "ram_mib", used: 22528, cap: 32768, source: "project" },
        ] }, recent_activity: [],
      } }}
      cluster={{ kind: "loading" }} activity={{ kind: "ready", value: [] }}
      onRetrySummary={noAction} onRetryCluster={noAction} onRetryActivity={noAction}
      onRetryStream={noAction} onCreateOrb={noAction} />
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<ToastProvider><Fixture /></ToastProvider>);
