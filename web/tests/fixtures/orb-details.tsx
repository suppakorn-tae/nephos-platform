import { Bell, CircleHelp, Database, Layers, LayoutGrid, Server } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbDetails, type GetOrbDetails, type OrbDetailsProps } from "../../app/project/orbs/orb-details";
import { OrbsListFrame } from "../../app/project/orbs/orbs-list";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import "./orbs-loading.css";

declare global {
  interface Window { c12Intent?: (action: string, input: object | string) => void }
}

const ref = (id: string, name: string) => ({ id, name });
const reference: GetOrbDetails = {
  ...ref("orb-dev", "dev-1"), project_id: "project-ml", hostname: "dev-1", state: "running",
  image: ref("ubuntu", "Ubuntu 24.04"), size: ref("medium", "n1.medium"), millivcpu: 2000, ram_mib: 4096,
  home_node: ref("node-1", "forge-1"),
  interface: {
    private_ip: "10.0.1.21", public_ip: { address: "10.10.40.121" },
    vpc: ref("vpc", "default"), subnet: ref("subnet", "default-a"),
    security_groups: [ref("default-group", "default"), ref("ssh-group", "ssh")],
  },
  volumes: [
    { ...ref("root", "dev-1-root"), kind: "root", size_gib: 20 },
    { ...ref("data", "dev-1-data"), kind: "data", size_gib: 100 },
  ],
  recipes: [{ recipe: ref("docker", "Docker"), version: "27.3" }, { recipe: ref("python", "Python"), version: "3.13" }],
  created_at: "2026-12-02T17:00:00Z", created_by: ref("creator", "Tae"),
  labels: { team: "ml", env: "dev" }, etag: '"dev-1-v3"',
  connect: { ssh_command: "ssh ubuntu@10.10.40.121", inside_vpc_ip: "10.0.1.21" },
};

const alternate: GetOrbDetails = {
  ...reference, ...ref("orb-edge", "edge-cache"), project_id: "project-edge", hostname: "cache-original",
  state: "stopped", home_node: ref("node-2", "forge-9"), image: ref("alpine", "Alpine 3.22"),
  size: null, millivcpu: 4000, ram_mib: 8192, interface: null, volumes: [], recipes: [],
  labels: { env: "staging" }, connect: undefined, etag: '"edge-v9"',
};

type SshConnection = NonNullable<OrbDetailsProps["sshConnection"]>;
type SshDrawer = NonNullable<SshConnection["drawer"]>;

const sshStates = {
  ready: { kind: "ready", user: "ubuntu", address: "10.10.40.121",
    command: "ssh ubuntu@10.10.40.121", insideVpcIp: "10.0.1.21" },
  viewer: { kind: "ready", user: "operator", address: "192.0.2.72",
    command: "ssh -p 2222 operator@192.0.2.72" },
  denied: { kind: "error", problem: { type: "about:blank", title: "Forbidden", status: 403,
    code: "PERMISSION_DENIED", request_id: "ssh-denied-1" } },
} satisfies Record<string, SshDrawer["state"]>;

function metricReads(orb: GetOrbDetails, narrowData: boolean): OrbDetailsProps["metrics"] {
  const start = "2026-12-17T18:00:00Z";
  const end = "2026-12-18T18:00:00Z";
  const interval = 720;
  const points = (base: number, amplitude: number, noise: number) => Array.from({ length: 121 }, (_, i) => [
    Date.parse(start) + i * interval * 1000,
    Math.round(base + amplitude * Math.sin(i * .19) + noise * Math.cos(i * 2.53)),
  ]);
  const resource = ref(orb.id, orb.name);
  return {
    cpu: { start, end, result: { metric: { unit: "%" }, alignment_period_s: interval, series: [
      { resource, labels: {}, points: narrowData ? [[Date.parse(end), 73]] : points(30, 9, 6) },
    ] } },
    memory: { start, end, result: { metric: { unit: "%" }, alignment_period_s: interval,
      series: narrowData ? [] : [{ resource, labels: {}, points: points(64, 4, 1) }] } },
    network: narrowData ? undefined : { start, end, result: { metric: { unit: "Mbit/s" }, alignment_period_s: interval,
      series: [{ resource, labels: { direction: "received" }, points: points(342, 188, 93) },
        { resource, labels: { direction: "sent" }, points: points(137, 62, 34) }] } },
  };
}

function Fixture() {
  const query = new URLSearchParams(location.search);
  const viewer = query.has("viewer");
  const denied = query.has("denied");
  const stale = query.has("stale");
  const sshMode = query.get("ssh");
  const orb = viewer ? alternate : reference;
  const projectName = viewer ? "edge" : "ml";
  const target = { project: orb.project_id, orb: orb.id };
  const [selected, setSelected] = useState(() => location.hash === `#${orb.id}`);
  const [sshTarget, setSshTarget] = useState<SshDrawer["target"]>();
  const list = useRef<HTMLDivElement>(null);
  const compact = matchMedia("(width < 48rem)").matches;

  useLayoutEffect(() => {
    if (!selected) list.current?.querySelector<HTMLButtonElement>(".orbs-name")?.focus();
  }, [selected]);

  function record(action: string, input: object | string) {
    window.c12Intent?.(action, input);
  }

  const actions: OrbDetailsProps["actions"] = {
    tabs: {
      Observability: scope => record("observability", scope), Console: scope => record("console", scope),
      Disks: scope => record("disks", scope), Networking: scope => record("networking", scope),
      Snapshots: scope => record("snapshots", scope), Backups: scope => record("backups", scope),
      Activity: scope => record("activity", scope),
    },
    update: viewer ? undefined : {
      name: intent => record("open-rename", intent), labels: intent => record("open-edit-labels", intent),
    },
    power: viewer ? undefined : {
      stopOrb: scope => record("open-stop", scope), restartOrb: scope => record("open-restart", scope),
    },
    more: { allowedActions: viewer ? ["copy-id"] : ["copy-id", "resize", "move"],
      onAction: (action, scope) => record(action, scope) },
    connect: { onCopyCommand: command => record("copy-command", command) },
    turnOnBackups: viewer ? undefined : scope => record("open-backup-policy", scope),
    refresh: scope => record("refresh", scope),
  };

  const sshConnection: OrbDetailsProps["sshConnection"] = sshMode ? {
    onOpen: scope => {
      record("getOrbSshConfig", scope);
      setSshTarget(scope);
    },
    drawer: sshTarget ? {
      target: sshTarget,
      state: sshMode === "denied" ? sshStates.denied : viewer ? sshStates.viewer : sshStates.ready,
      onCopyCommand: viewer ? undefined : (scope, command) => record("copy-ssh-connection", { scope, command }),
      onClose: scope => {
        record("close-ssh-connection", scope);
        setSshTarget(undefined);
      },
    } : undefined,
  } : undefined;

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
      state={denied ? { problem: { type: "about:blank", title: "Forbidden", status: 403, code: "PERMISSION_DENIED" } } : {
        orb, updateFailure: stale ? { type: "about:blank", title: "Precondition failed", status: 412,
          code: "PRECONDITION_FAILED", request_id: "update-conflict-1" } : undefined,
      }}
      backupPolicy={{ workload: ref(orb.id, orb.name), enabled: viewer }}
      metrics={metricReads(orb, viewer)} actions={actions} sshConnection={sshConnection}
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
            history.replaceState(null, "", `#${orbId}`);
            setSelected(true);
          },
        }} /></div>}
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
