// Renders the selected node and its scoped metrics. The owner reads and navigates.
import { CalendarDays, Maximize2, RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import { useCallback, useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import { Switch } from "../../../components/ui/switch";
import type { ClusterStatus, GetNodeOutput } from "../../../data/contract";
import { NodeActivity, type NodeActivityInput } from "./node-activity";
import { NodeStorage, type NodeStorageInput } from "./node-storage";
import { NodeWorkloads, type NodeWorkloadsInput } from "./node-workloads";
import { RemoveNode, type RemoveNodeReview } from "./remove-node";
import "./node-overview.css";

const ranges = ["1 hour", "6 hours", "12 hours", "1 day", "2 days", "7 days", "14 days", "30 days", "Custom"] as const;
const tabs = ["Workloads", "Storage", "Activity"] as const;
const chartTitles = ["CPU utilization", "Memory used", "Load average", "Disk throughput", "Disk IOPS", "Network"] as const;

type Range = typeof ranges[number];
type Tab = typeof tabs[number];
type Chart = typeof chartTitles[number];
type Metric = "cpu" | "memory" | "load_1m" | "load_5m" | "load_15m" | "disk_read_bytes"
  | "disk_write_bytes" | "disk_read_ops" | "disk_write_ops" | "net_rx_bytes" | "net_tx_bytes";

// MetricResult is absent from the generated web bindings. This is the subset of
// queryClusterMetrics used here, with one aligned series per metric, filtered by
// the owner to the selected node. Samples use the dashboard units shown below.
export type NodeMetricResult = {
  alignment_period_s: number;
  series: readonly { points: readonly (readonly number[])[] }[];
};

export type NodeOverviewInput = {
  metrics: { kind: "ready"; values: Partial<Record<Metric, NodeMetricResult>> }
    | { kind: "deferred"; values?: Partial<Record<Metric, NodeMetricResult>> }
    | { kind: "loading" } | { kind: "error" };
  outage?: {
    observedAt?: string;
    quorum?: Pick<ClusterStatus, "quorum" | "voters_up" | "voters">;
    // null records that the owner confirmed there is no eligible candidate.
    standIn?: { name: string } | null;
    poolName?: string;
  };
  window: { range: Range; start: string; end: string; timeZone: string };
  refreshSeconds: number;
  autoRefresh: boolean;
  canRemove: boolean;
  removal?: RemoveNodeReview;
  workloads?: NodeWorkloadsInput;
  storage?: NodeStorageInput;
  activity?: NodeActivityInput;
  onRange: (nodeId: string, range: Range) => void;
  onAutoRefresh: (nodeId: string, enabled: boolean) => void;
  onRefresh: (nodeId: string, target: "node" | "metrics") => void;
  onTab: (nodeId: string, tab: Tab) => void;
  onExpand: (nodeId: string, chart: Chart) => void;
  onRemove: (nodeId: string) => void;
};

const health = {
  ready: { label: "Up", variant: "success" },
  unreachable: { label: "Down", variant: "error" },
  upgrading: { label: "Upgrading", variant: "warning" },
  joining: { label: "Joining", variant: "info" },
} as const;
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const value = (n: number | undefined, suffix = "") => n === undefined ? "Unavailable" : number.format(n) + suffix;
function allocation(used?: number, limit?: number, divisor = 1, unit = "") {
  if (used === undefined) return limit === undefined ? "Unavailable" : `Unavailable · limit ${value(limit / divisor, unit)}`;
  if (limit === undefined) return `${value(used / divisor, unit)} · limit unavailable`;
  return `${value(used / divisor)} of ${value(limit / divisor, unit)}`;
}

function Stat({ label, reading, hint }: { label: string; reading: string; hint?: ReactNode }) {
  return <div><dt>{label}</dt><dd>{reading}</dd>{hint && <dd>{hint}</dd>}</div>;
}

type Sample = [time: number, value: number];
type Trace = { name: string; points: Sample[]; interval: number };
function readTrace(name: string, result: NodeMetricResult | undefined, start: number, end: number): Trace {
  const points: Sample[] = [];
  const interval = (result?.alignment_period_s ?? 0) * 1000;
  const series = result?.series;
  if (series?.length === 1) {
    for (const [time, reading] of series[0].points) {
      if (time >= start && time <= end && Number.isFinite(reading) && reading >= 0) points.push([time, reading]);
    }
  }
  return { name, points, interval };
}

function chartPath({ points, interval }: Trace, start: number, end: number, ceiling: number) {
  return points.map(([time, reading], index) => {
    const previous = points[index - 1];
    const move = !previous || time <= previous[0] || time - previous[0] > interval;
    const x = (time - start) / (end - start) * 400;
    const y = 128 - reading / ceiling * 128;
    // A zero-length line with a round cap also shows an isolated sample.
    return move ? `M${x},${y}h0` : `L${x},${y}`;
  }).join(" ");
}

const ticks = [0, 1, 2, 3, 4];
function chartCeiling(max: number) {
  const scale = 10 ** Math.floor(Math.log10(Math.max(max, 4) / 4));
  return Math.ceil(Math.max(max, 4) / (4 * scale)) * 4 * scale;
}

function MetricChart({ title, hint, traces, start, end, time, unit = "", minimum = 0, threads, expand }: {
  title: Chart; hint: string; traces: Trace[]; start: number; end: number; time: Intl.DateTimeFormat;
  unit?: string; minimum?: number; threads?: number; expand: () => void;
}) {
  const peak = traces.reduce((max, trace) => trace.points.reduce((high, [, reading]) => Math.max(high, reading), max), threads ?? 0);
  const ceiling = Math.max(minimum, chartCeiling(peak));
  return <figure className="node-overview-chart" aria-label={title}>
    <figcaption>
      <div><h2>{title}</h2><p>{hint}</p></div>
      <Button className="node-overview-icon node-overview-expand" aria-label={`Expand ${title}`} onClick={expand}>
        <Maximize2 size={14} aria-hidden="true" />
      </Button>
    </figcaption>
    {end > start && traces.some(trace => trace.points.length) ? <>
      <div className="node-overview-plot" aria-hidden="true">
        <div className="node-overview-y-axis">{ticks.map(tick => <span key={tick}>{value(ceiling * (4 - tick) / 4, unit === "%" ? unit : "")}</span>)}</div>
        <svg viewBox="0 -2 400 132" preserveAspectRatio="none">
          {ticks.map(tick => <line className="node-overview-gridline" key={tick} x2="400" y1={32 * tick} y2={32 * tick} />)}
          {threads !== undefined && <line className="node-overview-threshold" x2="400"
            y1={128 - threads / ceiling * 128} y2={128 - threads / ceiling * 128} />}
          {traces.map((trace, index) => <path key={trace.name} className="node-overview-trace" data-series={index}
            d={chartPath(trace, start, end, ceiling)} />)}
        </svg>
        <div className="node-overview-time-axis">{ticks.map(tick => <span key={tick}>{time.format(start + (end - start) * tick / 4)}</span>)}</div>
      </div>
      <ul className="node-overview-legend" aria-label="Latest plotted samples">
        {traces.map(({ name, points }, index) => <li data-series={index} key={name}>
          <span aria-hidden="true" />{name}<span className="node-overview-reading">, {value(points.at(-1)?.[1], unit && (unit === "%" ? unit : ` ${unit}`))}</span>
        </li>)}
      </ul>
    </> : <p className="node-overview-no-samples">No samples in this range.</p>}
  </figure>;
}

export function NodeOverview({ node, overview, onBack }: { node: GetNodeOutput; overview: NodeOverviewInput; onBack: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const removeTrigger = useRef<HTMLButtonElement>(null);
  const workloadsTrigger = useRef<HTMLButtonElement>(null);
  const workloadsHeading = useRef<HTMLHeadingElement>(null);
  const showingWorkloads = overview.workloads !== undefined;
  const storage = showingWorkloads ? undefined : overview.storage;
  const showingStorage = storage !== undefined;
  const storageTrigger = useRef<HTMLButtonElement>(null);
  const storageHeading = useRef<HTMLHeadingElement>(null);
  const wasShowingStorage = useRef(false);
  const wasShowingWorkloads = useRef(false);
  const activity = showingWorkloads || showingStorage ? undefined : overview.activity;
  const showingActivity = activity !== undefined;
  const activityTrigger = useRef<HTMLButtonElement>(null);
  const activityHeading = useRef<HTMLHeadingElement>(null);
  const wasShowingActivity = useRef(false);
  useLayoutEffect(() => {
    if (showingWorkloads) workloadsHeading.current?.focus();
    else if (wasShowingWorkloads.current) workloadsTrigger.current?.focus();
    wasShowingWorkloads.current = showingWorkloads;
  }, [showingWorkloads]);
  useLayoutEffect(() => {
    if (showingStorage) storageHeading.current?.focus();
    else if (wasShowingStorage.current && !showingWorkloads) storageTrigger.current?.focus();
    wasShowingStorage.current = showingStorage;
  }, [showingStorage, showingWorkloads]);
  useLayoutEffect(() => {
    if (showingActivity) activityHeading.current?.focus();
    else if (wasShowingActivity.current && !showingWorkloads && !showingStorage) activityTrigger.current?.focus();
    wasShowingActivity.current = showingActivity;
  }, [showingActivity, showingWorkloads, showingStorage]);
  const focusHeading = useCallback((element: HTMLHeadingElement | null) => {
    heading.current = element;
    element?.focus();
  }, []);
  const { id, name, allocated } = node;
  const { metrics, window, refreshSeconds, outage } = overview;
  const down = node.health === "unreachable";
  const downSince = Date.parse(node.down_since ?? "");
  const standInAt = Date.parse(node.stand_in_at ?? "");
  const downMinutes = Math.floor((Date.parse(outage?.observedAt ?? "") - downSince) / 60000);
  const status = down && downMinutes > 0 ? `Down for ${number.format(downMinutes)} min` : health[node.health].label;
  const start = Date.parse(window.start);
  const end = Date.parse(window.end);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: window.timeZone, hour: "2-digit", minute: "2-digit",
    ...(end - start > 86400000 ? { day: "numeric", month: "short" } : {}) });
  const dateFields = { timeZone: window.timeZone, day: "numeric", month: "short",
    year: "numeric", hour: "2-digit", minute: "2-digit" } as const;
  const date = new Intl.DateTimeFormat("en-GB", dateFields);
  const dateWithZone = new Intl.DateTimeFormat("en-GB", { ...dateFields, timeZoneName: "short" });
  const history = metrics.kind === "ready" || metrics.kind === "deferred" ? metrics.values : undefined;
  const trace = (name: string, metric: Metric) => readTrace(name, history?.[metric], start, end);
  const memory = trace(name, "memory");
  const load = [trace("1 min", "load_1m"), trace("5 min", "load_5m"), trace("15 min", "load_15m")];
  const latest = (line: Trace) => {
    const sample = line.points.at(-1);
    return node.health === "ready" && metrics.kind === "ready" && sample && end - sample[0] <= line.interval ? sample[1] : undefined;
  };
  const loadValues = load.map(latest);
  const memoryUsed = latest(memory);
  const threads = `${value(node.cpu_threads)} threads`;
  const ram = value(node.ram_mib / 1024, " GiB");
  const role = [node.role === "compute" ? "Compute" : "Control + compute", node.role === "learner" && "learner",
    node.is_leader && "leader", node.leader_rank !== undefined && `rank ${node.leader_rank}`,
    node.preferred_control && "preferred"].filter(Boolean).join(" · ");
  const charts = [
    { hint: `Mean · ${threads}`, traces: [trace(name, "cpu")], unit: "%", minimum: 100 },
    { hint: `Share of ${ram}`, traces: [memory], unit: "%", minimum: 100 },
    { hint: down ? "Tasks · historical samples" : `Tasks · line at ${threads}`, traces: load, unit: "tasks", threads: down ? undefined : node.cpu_threads },
    { hint: "MiB/s · node total", traces: [trace("Read", "disk_read_bytes"), trace("Write", "disk_write_bytes")], unit: "MiB/s" },
    { hint: "Operations/s · node total", traces: [trace("Read", "disk_read_ops"), trace("Write", "disk_write_ops")], unit: "ops/s" },
    { hint: "Mbit/s · node total", traces: [trace("Received", "net_rx_bytes"), trace("Sent", "net_tx_bytes")], unit: "Mbit/s" },
  ];
  const alertTime = new Intl.DateTimeFormat("en-GB", { timeZone: window.timeZone, hour: "2-digit", minute: "2-digit" });
  const quorum = outage?.quorum;
  const memoryHint = down && allocated?.ram_mib !== undefined ? "Allocation retained" :
    memoryUsed === undefined || memoryUsed > 100 ? "Live memory unavailable" : `${value(node.ram_mib / 1024 * (1 - memoryUsed / 100), " GiB")} free`;
  const loadReading = loadValues.every(reading => reading === undefined) ? "Unavailable" : loadValues.map(reading => value(reading)).join(" / ");
  return <section className="node-overview" data-down={down || undefined}
    aria-label={showingWorkloads || showingStorage || showingActivity ? "Node details" : "Node overview"}>
    <nav className="node-overview-breadcrumb" aria-label="Breadcrumb">
      <a href="/admin/overview/">Cluster</a><span aria-hidden="true">›</span>
      <Button onClick={onBack}>Nodes</Button><span aria-hidden="true">›</span><span aria-current="page">{name}</span>
    </nav>
    <header className="node-overview-header">
      <div className="node-overview-identity">
        <h1 tabIndex={-1} ref={focusHeading}>{name}</h1>
        <StatusBadge variant={health[node.health].variant}>{status}</StatusBadge>
      </div>
      <div className="node-overview-actions">
        <Button className="node-overview-icon" aria-label="Refresh node" onClick={() => overview.onRefresh(id, "node")}>
          <RefreshCw size={14} aria-hidden="true" />
        </Button>
        {overview.canRemove && <Button ref={removeTrigger} className="node-overview-remove" aria-haspopup="dialog"
          onClick={() => overview.onRemove(id)}>
          <Trash2 size={14} aria-hidden="true" />Remove node
        </Button>}
      </div>
      <p>{role}</p>
    </header>
    <nav className="node-overview-tabs" aria-label="Node views">
      {overview.workloads
        ? <Button onClick={() => overview.workloads?.onOverview(id)}>Overview</Button>
        : storage ? <Button onClick={() => storage.onOverview(id)}>Overview</Button>
          : activity ? <Button onClick={() => activity.onOverview(id)}>Overview</Button>
            : <span aria-current="page">Overview</span>}
      {tabs.map(tab => tab === "Workloads" && showingWorkloads
        ? <span key={tab} aria-current="page">Workloads</span>
        : tab === "Storage" && showingStorage
          ? <span key={tab} aria-current="page">Storage</span>
          : tab === "Activity" && showingActivity
            ? <span key={tab} aria-current="page">Activity</span>
            : <Button key={tab} ref={tab === "Workloads" ? workloadsTrigger : tab === "Storage" ? storageTrigger : activityTrigger}
              onClick={() => overview.onTab(id, tab)}>{tab}</Button>)}
    </nav>
    {overview.workloads ? <NodeWorkloads node={node} workloads={overview.workloads} heading={workloadsHeading} />
      : storage ? <NodeStorage node={node} storage={storage} heading={storageHeading} />
      : activity ? <NodeActivity node={node} activity={activity} timeZone={window.timeZone} heading={activityHeading} /> : <>
    {down && <Alert className="feedback-alert node-overview-outage" tone="error">
      <TriangleAlert size={16} aria-hidden="true" />
      <p>
        <strong>{name} stopped answering{node.down_since && Number.isFinite(downSince) && <> at <time dateTime={node.down_since}>{alertTime.format(downSince)}</time></>}.</strong>{" "}
        {quorum ? `Quorum ${quorum.quorum === "holds" ? "holds" : "is lost"} with ${number.format(quorum.voters_up)} of ${number.format(quorum.voters)} control nodes.` : "Quorum status unavailable."}{" "}
        {outage?.standIn && node.stand_in_at && Number.isFinite(standInAt) && <>
          If {name} is still down at <time dateTime={node.stand_in_at}>{alertTime.format(standInAt)}</time>, Strata makes {outage.standIn.name} a stand-in.
        </>}
        {outage?.standIn === null && "No eligible stand-in. The voter set stays unchanged with reduced redundancy."}
      </p>
    </Alert>}
    <div className="node-overview-tools">
      <div className="node-overview-ranges" role="group" aria-label="Metric time range">
        {ranges.map(range => <Button key={range} aria-pressed={window.range === range}
          onClick={() => overview.onRange(id, range)}>{range}</Button>)}
      </div>
      {end > start && <p className="node-overview-period"><CalendarDays size={14} aria-hidden="true" />
        <time dateTime={window.start}>{date.format(start)}</time><span aria-hidden="true">–</span>
        <time dateTime={window.end}>{dateWithZone.format(end)}</time>
      </p>}
      <div className="node-overview-refresh">
        <Switch aria-label="Auto-refresh" checked={overview.autoRefresh} onCheckedChange={enabled => overview.onAutoRefresh(id, enabled)} />
        <span>Auto-refresh: {refreshSeconds % 60 === 0 ? `${refreshSeconds / 60} min` : `${refreshSeconds} sec`}</span>
        <Button className="node-overview-icon" aria-label="Refresh metrics" onClick={() => overview.onRefresh(id, "metrics")}>
          <RefreshCw size={14} aria-hidden="true" />
        </Button>
      </div>
    </div>
    {metrics.kind === "loading" && <p role="status">Loading node metrics…</p>}
    {metrics.kind === "error" && <Alert tone="error">Could not load node metrics. Use Refresh metrics to try again.</Alert>}
    {metrics.kind === "deferred" && !history && <p role="status">Node metric history unavailable.</p>}
    <dl className="node-overview-stats" aria-label="Node capacity and load">
      <Stat label="vCPU allocated" reading={allocation(allocated?.millivcpu, allocated?.millivcpu_limit, 1000)}
        hint={node.effective_cpu_overcommit === undefined ? threads :
          `${threads} · ${value(node.effective_cpu_overcommit, "×")}${node.cpu_overcommit === null ? " cluster default" : ""}`} />
      <Stat label="RAM allocated" reading={allocation(allocated?.ram_mib, allocated?.ram_limit_mib ?? node.ram_mib, 1024, " GiB")}
        hint={memoryHint} />
      <Stat label={down ? outage?.poolName ?? "Storage pool" : "Storage pool"} reading={down ? "—" : "Unavailable"}
        hint={down ? "Usage unavailable" : undefined} />
      <Stat label="Load average" reading={down ? "—" : loadReading}
        hint={down ? "Live readings unavailable" : `1 / 5 / 15 minutes · ${threads}`} />
    </dl>
    <div className="node-overview-charts">
      {chartTitles.map((title, index) => <MetricChart key={title} title={title} {...charts[index]} start={start} end={end} time={time}
        expand={() => overview.onExpand(id, title)} />)}
    </div>
    </>}
    {overview.removal && <RemoveNode key={id} {...overview.removal} node={node} canRemove={overview.canRemove}
      trigger={removeTrigger} fallback={heading} />}
  </section>;
}
