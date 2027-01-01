// Mounts C15, C16 and C17 through C12 with synthetic metric reads and records owner intents.
import { Bell, CircleHelp, Database, Layers, LayoutGrid, Server } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbDetails, type GetOrbDetails } from "../../app/project/orbs/orb-details";
import type { OrbMetric, OrbMetricQuery, OrbMetricResult, OrbObservabilityProps } from "../../app/project/orbs/orb-observability";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import "./orbs-loading.css";

declare global {
  interface Window { c15Intent?: (action: string, input: object) => void }
}

const end = "2026-12-18T11:51:00Z";
const durations = { "1h": 1, "6h": 6, "12h": 12, "1d": 24, "2d": 48, "7d": 168, "14d": 336, "30d": 720 };
const start = (hours: number) => new Date(Date.parse(end) - hours * 3600000).toISOString();
const initial: OrbObservabilityProps["settings"] = {
  window: { start: start(24), end }, preset: "1d", metrics: ["cpu", "memory", "disk", "network"],
  aggregation: "mean", alignment: 60, chart: "Line", autoRefresh: true,
};

const metrics = {
  cpu: { name: "orb.cpu.utilization", unit: "%", base: 28, amplitude: 22 },
  memory: { name: "orb.memory.used", unit: "%", base: 64, amplitude: 5 },
  disk: { name: "orb.disk.throughput", unit: "MiB/s", base: 58, amplitude: 40 },
  diskIops: { name: "orb.disk.iops", unit: "ops/s", base: 60, amplitude: 35 },
  network: { name: "orb.network.traffic", unit: "Mbit/s", base: 280, amplitude: 210 },
  networkPackets: { name: "orb.network.packets", unit: "packets/s", base: 180, amplitude: 90 },
  uptime: { name: "orb.uptime", unit: "s", base: 3600, amplitude: 50 },
};

const catalog = {
  cpu: { name: metrics.cpu.name, title: "CPU utilization", resource_type: "orb" },
  memory: { name: metrics.memory.name, title: "Memory used", resource_type: "orb" },
  disk: { name: metrics.disk.name, title: "Disk throughput", resource_type: "orb" },
  diskIops: { name: metrics.diskIops.name, title: "Disk IOPS", resource_type: "orb" },
  network: { name: metrics.network.name, title: "Network traffic", resource_type: "orb" },
  networkPackets: { name: metrics.networkPackets.name, title: "Network packets", resource_type: "orb" },
  uptime: { name: metrics.uptime.name, title: "Uptime", resource_type: "orb" },
} satisfies NonNullable<OrbObservabilityProps["metricCatalog"]>;

function response(metric: OrbMetric, target: OrbObservabilityProps["target"], orb: GetOrbDetails,
  settings: OrbObservabilityProps["settings"], alternate: boolean, empty = false) {
  const { name, unit, base, amplitude } = metrics[metric];
  const request: OrbMetricQuery = {
    project: target.project, body: {
      ...settings.window, metric: name, filter: { resource_ids: [target.orb] },
      alignment_period_s: settings.alignment,
      aggregation: settings.aggregation,
      ...(metric === "disk" ? { group_by: ["device"], aligner: "rate" } :
        metric === "network" ? { group_by: ["interface"], aligner: "rate" } : {}),
    },
  };
  const from = Date.parse(settings.window.start);
  const to = Date.parse(settings.window.end);
  const interval = Math.max(settings.alignment * 1000, Math.ceil((to - from) / 1999));
  const count = Math.floor((to - from) / interval) + 1;
  const vectors = metric === "disk" ? [
    { direction: "read", device: alternate ? "vdb" : "vda" },
    { direction: "write", device: alternate ? "vdb" : "vda" },
  ] : metric === "network" ? [
    { direction: "received", interface: "eth0" }, { direction: "sent", interface: "eth0" },
  ] : [{}];
  const result: OrbMetricResult = {
    metric: { name, unit }, alignment_period_s: interval / 1000, tier: "full",
    series: empty ? [] : vectors.map((labels, series) => ({
      resource: { id: orb.id, name: orb.name }, labels: { ...labels } as Record<string, string>,
      points: Array.from({ length: count }, (_, index) => {
        const time = from + interval * index;
        const position = index / Math.max(count - 1, 1) * 120;
        const wave = Math.sin(position / 12) * .75 + Math.cos(position / 4) * .18 + Math.sin(position * 2.1) * .17;
        const reading = (base + amplitude * wave) * (series ? .52 : 1) + (alternate ? 7 : 0);
        return [time, Math.round(reading * 10) / 10];
      }),
    })),
  };
  return { request, result };
}

function Fixture() {
  const query = new URLSearchParams(location.search);
  const alternate = query.has("alternate");
  const restricted = query.has("restricted");
  const [active, setActive] = useState(() => query.get("tab") === "observability");
  const [settings, setSettings] = useState(initial);
  const [retryDisk, setRetryDisk] = useState(false);
  const projectName = alternate ? "ops" : "ml";
  const orb: GetOrbDetails = {
    id: alternate ? "orb-archive" : "orb-dev", name: alternate ? "archive-2" : "dev-1",
    project_id: `project-${projectName}`, state: "running",
    millivcpu: alternate ? 8000 : 2000, ram_mib: alternate ? 16384 : 4096,
    home_node: { id: "node-1", name: "forge-1" }, volumes: [],
    etag: '"orb-v1"', created_at: "2026-12-02T17:00:00Z",
  };
  const target = { project: orb.project_id, orb: orb.id };
  const record = (action: string, input: object) => window.c15Intent?.(action, input);
  const unstable = query.has("partial");
  const compact = matchMedia("(width < 48rem)").matches;

  function navigate(open: boolean) {
    const url = new URL(location.href);
    if (open) url.searchParams.set("tab", "observability");
    else url.searchParams.delete("tab");
    history.replaceState(null, "", url);
    setActive(open);
  }

  const ready = (metric: OrbMetric, empty = false) => ({
    kind: "ready" as const, queries: [response(metric, target, orb, settings, alternate, empty)],
  });

  const observability: OrbObservabilityProps = {
    target, settings, timeZone: alternate ? "UTC" : "Asia/Bangkok", cpuAlertPercent: alternate ? 65 : 80,
    metricCatalog: query.has("c16") ? query.has("empty-catalog") ? {} : alternate ? {
      ...catalog,
      diskIops: { ...catalog.diskIops, title: "Storage operations per second" },
      uptime: { name: "node.uptime", title: "Node uptime", resource_type: "node" },
    } : catalog : undefined,
    rangeZones: query.has("c17z") && !alternate ? [
      { id: "Asia/Bangkok", label: "UTC+7 · Bangkok" }, { id: "UTC", label: "UTC" },
    ] : undefined,
    reads: {
      cpu: unstable ? { ...ready("cpu"), kind: "stale" } : ready("cpu"),
      memory: unstable ? { kind: "loading" } : ready("memory"),
      disk: unstable && !retryDisk ? { kind: "error", problem: {
        type: "about:blank", title: "Metrics unavailable", status: 503, code: "UNAVAILABLE", request_id: "c15-disk",
      } } : ready("disk"),
      network: ready("network", unstable),
      ...(query.has("c16") && {
        diskIops: ready("diskIops"),
        networkPackets: ready("networkPackets"),
        uptime: ready("uptime"),
      }),
    },
    onBackToDetails: scope => { record("details", scope); navigate(false); },
    ...(!restricted && {
      onChange: (scope, change) => {
        record("change", { target: scope, change });
        setSettings(current => {
          if (change.preset && change.preset !== "custom") {
            return { ...current, ...change, window: { start: start(durations[change.preset]), end } };
          }
          return { ...current, ...change };
        });
      },
      onCustomRange: (scope, window) => {
        record("custom", { target: scope, window });
        setSettings(current => ({ ...current, preset: "custom", window }));
      },
      onRefresh: (scope, metric) => {
        record("refresh", { target: scope, metric });
        if (metric === "disk") setRetryDisk(true);
      },
      onExplore: (scope, settings) => record("explore", { target: scope, settings }),
      panelActions: {
        explore: input => record("explore-chart", input),
        downloadCsv: input => record("csv", input),
        downloadPng: query.has("c18") ? input => record("png", input) : undefined,
        createAlert: query.has("c18") && !query.has("viewer") ? input => record("open-alert-editor", input) : undefined,
      },
    }),
  };

  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Compute" items={[
    { id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <Server size={16} />, current: "page" },
    { id: "images", label: "Images", href: "#images", group: "Compute", icon: <Layers size={16} /> },
    { id: "devices", label: "Devices", href: "#devices", group: "Compute", icon: <Database size={16} /> },
  ]} flyout={{ service: { label: "Compute", icon: <span className="services-menu-icon" data-service="orbs" /> } }}
    onActivate={(_, event) => event.preventDefault()} />}
    services={!compact && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{projectName}{!compact && !alternate && " · Model training"}</Button>}
    search={!compact && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={!compact && <Bell size={16} />} help={!compact && <CircleHelp size={16} />}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <main><OrbDetails target={target} projectName={projectName} state={{ orb }}
      observability={active ? observability : undefined}
      actions={{
        tabs: { Observability: scope => { record("observability", scope); navigate(true); } },
        power: !restricted ? { stopOrb: () => {}, restartOrb: () => {} } : undefined,
        more: { allowedActions: ["copy-id"], onAction: () => {} },
        connect: { onOpen: scope => record("connect", scope) },
      }}
      onBackToOrbs={() => {}} /></main>
  </AppShell>;
}

const el = document.getElementById("fixture");
if (el) createRoot(el).render(<Fixture />);
