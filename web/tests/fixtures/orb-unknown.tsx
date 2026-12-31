// Mounts C30 from the Orb table with synthetic reads and scoped callbacks.
import { Bell, CircleHelp, Database, Layers, LayoutGrid, Server } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbDetails, type GetOrbDetails, type OrbDetailsProps } from "../../app/project/orbs/orb-details";
import type { OrbUnknownRead } from "../../app/project/orbs/orb-unknown";
import { OrbsListFrame } from "../../app/project/orbs/orbs-list";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import "./orbs-loading.css";

declare global {
  interface Window { c30Intent?: (action: string, input: object) => void }
}

const ref = (id: string, name: string) => ({ id, name });

const primary: GetOrbDetails = {
  ...ref("orb-db", "db-1"), project_id: "project-ml", state: "unknown",
  home_node: ref("node-2", "forge-2"), volumes: [], millivcpu: 2000, ram_mib: 4096,
  interface: { private_ip: "10.0.1.12", vpc: ref("vpc", "default"), subnet: ref("subnet", "default-a") },
  created_at: "2026-11-20T09:00:00Z", etag: '"db-v3"',
  backup_policy: { mode: "interval", every_n: 1, unit: "day" },
};

const alternate: GetOrbDetails = {
  ...primary, ...ref("orb-edge", "edge-cache"), project_id: "project-edge",
  home_node: ref("node-9", "north-9"), interface: null,
  backup_policy: { mode: "interval", every_n: 2, unit: "week" },
};

function Fixture() {
  const query = new URLSearchParams(location.search);
  const viewer = query.has("viewer");
  const denied = query.has("denied");
  const historyDenied = query.has("history-denied");
  const orb = viewer ? alternate : primary;
  const projectName = viewer ? "edge" : "ml";
  const target = { project: orb.project_id, orb: orb.id };
  const [selected, setSelected] = useState(() => location.hash === `#${orb.id}`);
  const list = useRef<HTMLDivElement>(null);
  const compact = matchMedia("(width < 48rem)").matches;
  const record = (action: string, input: object) => window.c30Intent?.(action, input);

  useLayoutEffect(() => {
    if (!selected) list.current?.querySelector<HTMLButtonElement>(".orbs-name")?.focus();
  }, [selected]);

  const success = {
    project_id: target.project, workload: ref(orb.id, orb.name), state: "succeeded",
    finished_at: viewer ? "2026-12-14T05:42:00Z" : "2026-12-18T03:12:00Z",
  } as const;
  const unknown: OrbUnknownRead = {
    lastSeenRunningAt: viewer ? undefined : "2026-12-18T14:08:00Z",
    nodeUnreachableAt: viewer ? undefined : "2026-12-18T14:08:00Z",
    markedUnknownAt: viewer ? undefined : "2026-12-18T14:08:00Z",
    backups: historyDenied ? { problem: {
      type: "about:blank", title: "Forbidden", status: 403, code: "PERMISSION_DENIED", request_id: "backup-denied",
    } } : { items: [
      { ...success, workload: ref("other-orb", "other"), finished_at: "2026-12-18T22:00:00Z" },
      { ...success, project_id: "other-project", finished_at: "2026-12-18T21:00:00Z" },
      { ...success, state: "failed", finished_at: "2026-12-18T20:00:00Z" },
      success,
      { ...success, finished_at: "2026-11-18T02:00:00Z" },
    ] },
    onOpenNodeStatus: viewer ? undefined : scope => record("node-status", scope),
  };
  const keys = ["Observability", "Disks", "Networking", "Snapshots", "Backups", "Activity"] as const;
  const actions: OrbDetailsProps["actions"] = {
    tabs: { ...Object.fromEntries(keys.map(tab => [tab, (scope: typeof target) => record(tab, scope)])),
      Console: scope => record("console", scope) },
    power: { stopOrb: scope => record("stopOrb", scope), restartOrb: scope => record("restartOrb", scope) },
    more: {
      allowedActions: viewer ? [] : ["copy-id", "resize", "delete"],
      onAction: (action, scope) => record(action, scope),
    },
  };

  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Compute" items={[
    { id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <Server size={16} />, current: "page" },
    { id: "images", label: "Images", href: "#images", group: "Compute", icon: <Layers size={16} /> },
    { id: "devices", label: "Devices", href: "#devices", group: "Compute", icon: <Database size={16} /> },
  ]} flyout={{ service: { label: "Compute", icon: <span className="services-menu-icon" data-service="orbs" /> } }}
    onActivate={(_, event) => event.preventDefault()} />}
    services={!compact && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{projectName}{!compact && !viewer && " · Model training"}</Button>}
    search={!compact && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={!compact && <Bell size={16} />} help={!compact && <CircleHelp size={16} />}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    {selected ? <main><OrbDetails target={target} projectName={projectName}
      state={denied ? { problem: { type: "about:blank", title: "Forbidden", status: 403, code: "PERMISSION_DENIED" } }
        : { orb: query.has("recovered") ? { ...orb, state: "running" } : orb, unknown }}
      actions={actions}
      onBackToOrbs={scope => {
        record("back", scope);
        history.replaceState(null, "", location.pathname + location.search);
        setSelected(false);
      }} /></main>
      : <div ref={list}><OrbsListFrame projectName={projectName} request={{ project: target.project }}
        onBackToProject={() => {}} onFilter={() => {}} c1={{
          page: { items: [orb], total_size: 1, next_page_token: null },
          pageNumber: 1, offset: 0, pageSizes: [25], nodes: [orb.home_node], selectedIds: [], hiddenColumns: [],
          onColumnsChange: () => {}, onOpenOrb: ({ project, orbId }) => {
            record("getOrb", { project, orb: orbId });
            if (!denied) record("listBackups", { project, workload: orbId });
            history.replaceState(null, "", `#${orbId}`);
            setSelected(true);
          },
        }} /></div>}
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
