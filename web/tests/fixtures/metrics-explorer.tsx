// Mount the Metrics explorer and supply deterministic query outcomes from its owner.
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Activity, Bell } from "lucide-react";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { MetricsExplorer, type MetricsExplorerProps } from "../../app/project/monitoring/metrics-explorer";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";

type Action = Parameters<MetricsExplorerProps["onAction"]>[0];
type Query = MetricsExplorerProps["query"];
declare global {
  var observeExplorer: (action: Action | { type: "query-change"; query: Query }) => Promise<void>;
}

const params = new URLSearchParams(location.search);
const alternate = params.has("viewer") || params.has("no-query");
const emptyScenario = params.has("empty");
const scope = { kind: "project", id: alternate ? "project-orion" : "project-ml", label: alternate ? "Orion" : "ml" } as const;
const primaryMetric = alternate ? "volume.disk.ops" : emptyScenario ? "orb.disk.iops" : "orb.cpu.utilization";
const primaryLabel = alternate ? "Volume · Disk operations" : emptyScenario ? "Orb · Disk IOPS" : "Orb · CPU utilization";
const metrics = [
  { value: primaryMetric, label: primaryLabel },
  { value: "orb.memory.used", label: "Orb · Memory used" },
];
const unit = alternate ? "ops/s" : "%";
const start = alternate ? "2026-12-18T05:00:00Z" : "2026-12-11T11:51:00Z";
const end = alternate ? "2026-12-18T11:00:00Z" : "2026-12-18T11:51:00Z";
const groups: MetricsExplorerProps["groups"] = alternate
  ? [{ value: "resource", label: "Volume" }, { value: "device", label: "Disk attachment" }]
  : [
    { value: "resource", label: "Orb" }, { value: "node", label: "Node" },
    { value: "image", label: "Image" }, { value: "device", label: "Device (disk)" },
    { value: "interface", label: "Interface" },
  ];
const initial: Query = {
  metric: primaryMetric, start, end, aggregation: "mean",
  group_by: emptyScenario ? undefined : [alternate ? "device" : "resource"],
  filter: emptyScenario ? { node_ids: [alternate ? "node-north-2" : "node-atlas"] } : undefined,
  alignment_period_s: 300, aligner: "mean",
};
const patterns = [
  { label: "train-3", node: "forge-1", base: 68, wave: 14, mean: 61, max: 97, min: 22 },
  { label: "dev-1", node: "forge-1", base: 31, wave: 12, mean: 25, max: 58, min: 4 },
  { label: "db-1", node: "forge-2", base: 40, wave: 9, mean: 40, max: 51, min: 29 },
  { label: "web-1", node: "hestia", base: 6, wave: 3, mean: 6, max: 11, min: 2 },
  { label: "scratch-2", node: "hestia", base: 2, wave: 2, mean: 2, max: 4, min: 0 },
];
const fixtureSeries = (alternate
  ? [{ label: "archive-east", node: "north-2", base: 145, wave: 32, mean: 132, max: 177, min: 113 }]
  : patterns).map(({ label, node, base, wave, mean, max, min }, index) => ({
  id: label, label, node,
  points: Array.from({ length: 145 }, (_, sample) => {
    const time = Date.parse(start) + (Date.parse(end) - Date.parse(start)) * sample / 144;
    const oscillation = Math.sin(sample / 4 + index) + Math.sin(sample * 2.4 + index) * .35
      + Math.cos(sample * .62 + index) * .55;
    return [time, Math.max(0, Math.round(base + wave * oscillation))] as const;
  }),
  stats: { last: !alternate && index === 2 ? null : base, mean, max, min },
}));

function read(query: Query) {
  const grouping = groups.find(option => option.value === query.group_by?.[0]);
  return {
    query, title: metrics.find(option => option.value === query.metric)?.label ?? query.metric,
    description: `Mean${grouping ? ` by ${grouping.label}` : ""} · 5 min · ${alternate ? "Operations per second" : "% of each Orb’s vCPU"}`,
    unit, alignmentSeconds: (Date.parse(end) - Date.parse(start)) / 144_000, series: fixtureSeries,
  };
}

function Fixture() {
  const [open, setOpen] = useState(false);
  const [visited, setVisited] = useState(false);
  const entry = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState(initial);
  const [range, setRange] = useState<MetricsExplorerProps["range"]>(alternate ? "6h" : "7d");
  const [chartType, setChartType] = useState<MetricsExplorerProps["chartType"]>("line");
  const [threshold, setThreshold] = useState(alternate ? "" : "80");
  const [autoRefresh, setAutoRefresh] = useState(!alternate);
  const [hiddenSeries, setHiddenSeries] = useState(alternate ? [] : ["scratch-2"]);
  const [view, setView] = useState<MetricsExplorerProps["view"]>("builder");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<"series" | "chart">();
  const [stale, setStale] = useState(false);
  const [observedEmpty, setObservedEmpty] = useState(false);
  const serialized = JSON.stringify(query, null, 2);
  const validDraft = metrics.some(option => {
    try { return JSON.parse(draft).metric === option.value; }
    catch { return false; }
  });
  const filters = query.filter?.node_ids?.length || (alternate && !emptyScenario)
    ? [{ id: alternate ? "node-north-2" : "node-atlas", label: alternate ? "node = north-2" : "node = atlas" }]
    : [];
  const data = observedEmpty
    ? { ...read(query), series: [], emptyFilter: filters[0] }
    : read(query);

  useEffect(() => {
    if (visited && !open) entry.current?.focus();
  }, [open, visited]);

  function action(intent: Action) {
    void globalThis.observeExplorer(intent);
    if (intent.type === "monitoring") setOpen(false);
    if (intent.type === "refresh") {
      if (emptyScenario) setObservedEmpty(true);
      else { setStale(true); setError("series"); }
    }
    if (intent.type === "clear-filter" && filters[0]?.id === intent.id) {
      setQuery({ ...query, filter: undefined });
      setObservedEmpty(false);
    }
    if (intent.type === "retry") { setError(undefined); setStale(false); }
    if (intent.type === "run" && validDraft) {
      setQuery({ ...query, metric: JSON.parse(intent.draft).metric });
      setView("builder");
    }
  }

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Monitoring navigation" items={[
      { id: "monitoring", label: "Monitoring", href: "#monitoring", icon: <Activity size={16} />, current: "page", group: "Observability" },
      { id: "alerts", label: "Alerts", href: "#alerts", icon: <Bell size={16} />, group: "Observability" },
    ]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>{scope.label}</span>}>
    {open ? <MetricsExplorer
      scope={scope} timeZone={alternate ? "UTC" : "Asia/Bangkok"}
      retention={alternate ? undefined : { fullDetail: "7 days", hourlyAverages: "1 year" }}
      query={query} range={range} chartType={chartType} threshold={threshold} autoRefresh={autoRefresh}
      refreshLabel={alternate ? "2 min" : "1 min"} filters={filters}
      metrics={metrics} groups={groups}
      alignments={[{ value: 300, label: "5 minutes · mean" }, { value: 3600, label: "1 hour · mean" }]}
      hiddenSeries={hiddenSeries} chart={stale ? { kind: "stale", data } : { kind: "ready", data }}
      series={error ? { kind: "error", instruction: "The series request timed out.", requestId: "metrics-42" } : { kind: "ready", data }}
      view={view} queryEditor={{ draft, dirty: view === "query" && draft !== serialized, canRun: validDraft,
        messages: validDraft ? undefined : ["Enter a query with a supported metric."] }}
      permissions={{
        queryMetrics: !params.has("no-query") || (emptyScenario && !observedEmpty),
        saveDashboard: !alternate, createAlert: !alternate,
      }}
      onAction={action} onViewChange={next => { setDraft(serialized); setView(next); }}
      onDraftChange={setDraft} onQueryChange={next => {
        void globalThis.observeExplorer({ type: "query-change", query: next });
        setQuery(next);
      }} onRangeChange={next => {
        setRange(next);
        if (next === "1h") {
          setQuery({ ...query, start: new Date(Date.parse(end) - 3_600_000).toISOString() });
        }
      }}
      onChartTypeChange={setChartType} onThresholdChange={setThreshold} onAutoRefreshChange={setAutoRefresh}
      onSeriesVisibilityChange={(id, visible) => setHiddenSeries(previous =>
        visible ? previous.filter(entry => entry !== id) : [...previous, id])} />
      : <main className="route-shell">
        <h1>Monitoring</h1>
        <Button ref={entry} onClick={() => { setOpen(true); setVisited(true); }}>Open metrics explorer</Button>
      </main>}
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
