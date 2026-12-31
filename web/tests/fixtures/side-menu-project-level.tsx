// Drives Flow 8 from G9 with local project selection, route and permission inputs.
import { Bell, CircleHelp, Clock, LayoutGrid, ListFilter, Settings, ShieldCheck, UserRound } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { DashboardView } from "../../app/project/overview/dashboard-view";
import { ProjectSwitcher } from "../../app/projects/project-switcher";
import { AppShell } from "../../components/app-shell";
import { ToastProvider } from "../../components/feedback/toast";
import { NavRail, type NavRailItem } from "../../components/nav-rail";
import { RouteShell } from "../../components/route-shell";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import type { Project, ProjectSummary } from "../../data/contract";
import "./side-menu-project-level.css";

const ownerId = "account-owner";
const projects: Project[] = [
  { id: "project-training", name: "ml", description: "Model training", my_role: "owner",
    created_at: "2026-12-01T00:00:00Z", created_by: { id: ownerId, name: "Tae" } },
  { id: "project-field", name: "field-station", description: "Weather observations", my_role: "viewer",
    created_at: "2026-12-02T00:00:00Z", created_by: { id: "account-observer", name: "Mai" } },
];

const projectPages = [
  { id: "overview", label: "Dashboard", icon: <LayoutGrid size={16} /> },
  { id: "activity", label: "Event history", icon: <Clock size={16} /> },
  { id: "members", label: "Members", icon: <UserRound size={16} /> },
  { id: "quotas", label: "Quotas", icon: <ListFilter size={16} /> },
  { id: "settings", label: "Settings", icon: <Settings size={16} /> },
];
const administration = "Administration";
const catalogue = serviceCatalogue.filter(({ id }) => ["orbs", "vpc", "peering", "sparks"].includes(id));

declare global {
  var t6Events: Array<
    { project: string } | { route: string; href: string } | { open: boolean } | { pinned: boolean }
  >;
}

function ProjectDashboard({ project }: { project: Project }) {
  const isOwner = project.my_role === "owner";
  const summary: ProjectSummary = {
    project,
    counts: {
      orbs: isOwner ? { total: 6, by_state: { running: 3, unknown: 1, stopped: 1, failed: 1 } }
        : { total: 2, by_state: { running: 2 } },
      volumes: { total: isOwner ? 5 : 2 },
      backups: { total: isOwner ? 2 : 0, by_state: { failed: isOwner ? 1 : 0 } },
      alerts: { total: isOwner ? 2 : 0 },
    },
    quotas: { project_id: project.id, lines: [
      { resource: "millivcpu", used: isOwner ? 12_000 : 2000, cap: 32_000, source: "project" },
      { resource: "ram_mib", used: (isOwner ? 22 : 4) * 1024, cap: 64 * 1024, source: "project" },
      { resource: "disk_gib", used: isOwner ? 870 : 100, cap: null, source: "project" },
      { resource: "public_ip", used: isOwner ? 3 : 0, cap: 5, source: "project" },
    ] },
    recent_activity: [],
  };
  return <DashboardView selection={{ kind: "selected", projectId: project.id }} readOnly={false}
    projectName={project.name} projectDescription={project.description} role={project.my_role}
    summary={{ kind: "ready", value: summary }} stream={{ kind: "live" }}
    activity={{ kind: "ready", value: summary.recent_activity ?? [] }}
    cluster={{ kind: "ready", value: {
      status: "degraded", quorum: "holds", voters_up: 3, voters: 3, nodes_up: 3, nodes: 4,
      leader: { id: "node-1", name: "forge-1" },
      down: [{ node: { id: "node-2", name: "forge-2" }, since: project.created_at }],
      nephos_version: "Nephos 1.0.0",
    } }}
    onRetrySummary={() => {}} onRetryCluster={() => {}} onRetryActivity={() => {}}
    onRetryStream={() => {}} onCreateOrb={() => {}} />;
}

function Fixture() {
  const [project, setProject] = useState<Project>();
  const [route, setRoute] = useState("overview");
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const items: NavRailItem[] = project ? [
    ...projectPages.map((item): NavRailItem => ({
      ...item,
      href: item.id === "settings" && project.my_role === "viewer" ? null : `#${project.id}/${item.id}`,
      group: "Project pages",
      current: item.id === route ? "page" : undefined,
    })),
    ...(project.my_role === "viewer" ? [
      { id: "peering", label: "Peering", href: null, group: "Project pages", icon: <LayoutGrid size={16} /> },
      { id: "tokens", label: "API tokens", href: null, group: "Project pages", icon: <ShieldCheck size={16} /> },
    ] : []),
    { id: "admin", label: administration, href: project.my_role === "owner" ? "#admin" : null,
      group: administration, icon: <ShieldCheck size={16} /> },
  ] : [];

  return <AppShell menuPlacement="rail"
    services={<ServicesMenu catalogue={catalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onToggleFavorite={() => {}} onActivate={() => {}} />}
    project={<ProjectSwitcher accountId={ownerId} projects={projects} active={project} select={next => {
      globalThis.t6Events.push({ project: next.id });
      setProject(next);
      setRoute("overview");
      setOpen(true);
    }} />}
    search={<Input className="t6-search form-field-control" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" />}
    cluster={<StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={<Bell size={16} aria-label="Notifications" />}
    help={<CircleHelp size={16} aria-label="Help" />}
    account={<span className="t6-account">TK</span>}
    menu={project
      ? <NavRail label="Project navigation" flyout={{
        project: { ...project, items }, open, pinned, canPin: true, footerGroup: administration,
        onOpenChange: next => { setOpen(next); globalThis.t6Events.push({ open: next }); },
        onPinnedChange: next => { setPinned(next); setOpen(false); globalThis.t6Events.push({ pinned: next }); },
      }} onActivate={(item, event) => {
        event.preventDefault();
        setRoute(item.id);
        globalThis.t6Events.push({ route: item.id, href: item.href });
      }} />
      : <NavRail label="Service navigation"
        items={[{ id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <LayoutGrid size={16} /> }]}
        onActivate={() => {}} />}
  >
    {project && route === "overview" ? <ProjectDashboard project={project} />
      : <RouteShell scope="public" title={items.find(item => item.id === route)?.label ?? "Orbs"} />}
  </AppShell>;
}

globalThis.t6Events = [];
createRoot(document.getElementById("fixture")!).render(<ToastProvider><Fixture /></ToastProvider>);
