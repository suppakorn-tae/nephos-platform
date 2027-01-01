// Renders C15–C18 inside Orb Details from metric reads and commands supplied by their owner.
"use client";

import { Bell, CalendarDays, ChartNoAxesCombined, ChevronDown, Download, EllipsisVertical, Maximize2, Minus, RefreshCw, X } from "lucide-react";
import { useId, useRef, useState, type RefObject } from "react";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import { Close, Content, Overlay, Portal, Root, Title } from "../../../components/ui/dialog";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import { Label } from "../../../components/ui/label";
import { Select, SelectItem } from "../../../components/ui/select";
import { Switch } from "../../../components/ui/switch";
import type { Problem, Ref } from "../../../data/contract";
import { OrbCustomRange, type OrbRangeZone } from "./orb-custom-range";
import { OrbMetricPlot, readTraces } from "./orb-metric-plot";
import { OrbMetricPicker, type OrbMetricCatalog } from "./orb-metric-picker";
import "./orb-observability.css";

const panels = {
  cpu: { title: "CPU utilization", label: "CPU", minimum: 100 },
  memory: { title: "Memory used", label: "memory", minimum: 100 },
  disk: { title: "Disk throughput", label: "disk", minimum: 200 },
  diskIops: { title: "Disk IOPS", label: "IOPS", minimum: 4 },
  network: { title: "Network traffic", label: "net", minimum: 1000 },
  networkPackets: { title: "Network packets", label: "packets", minimum: 4 },
  uptime: { title: "Uptime", label: "uptime", minimum: 4 },
} as const;
const metricKeys = Object.keys(panels) as OrbMetric[];
const defaultMetrics = ["cpu", "memory", "disk", "network"] as const;
const ranges = {
  "1h": "1 hour", "6h": "6 hours", "12h": "12 hours", "1d": "1 day",
  "2d": "2 days", "7d": "7 days", "14d": "14 days", "30d": "30 days", custom: "Custom",
} as const;
const aggregations = {
  mean: "Mean", max: "Max", min: "Min", sum: "Sum", count: "Count", p50: "P50", p95: "P95", p99: "P99",
} as const;
const alignments = { 10: "10 seconds", 60: "1 minute", 300: "5 minutes", 3600: "1 hour" } as const;

export type OrbMetric = keyof typeof panels;
type OrbScope = { project: string; orb: string };
type Window = { start: string; end: string };
type Preset = Exclude<keyof typeof ranges, "custom">;

// Local queryMetrics projections. Replace when the generated dashboard bindings include this operation.
export type OrbMetricQuery = {
  project: string;
  body: Window & {
    metric: string;
    filter: { resource_ids: readonly [string] };
    group_by?: readonly ("resource" | "device" | "interface")[];
    aggregation: keyof typeof aggregations;
    alignment_period_s: number;
    aligner?: "mean" | "max" | "min" | "rate" | "delta";
  };
};
export type OrbMetricResult = {
  metric: { name: string; unit: string };
  tier: "full" | "hourly";
  alignment_period_s: number;
  series: readonly {
    resource?: Ref | null;
    labels: Readonly<Record<string, string>>;
    points: readonly (readonly number[])[];
  }[];
  truncated?: boolean;
};
type MetricRead =
  | { kind: "loading" }
  | { kind: "error"; problem: Problem }
  | { kind: "ready" | "stale"; queries: readonly { request: OrbMetricQuery; result: OrbMetricResult }[] };
type Settings = {
  window: Window;
  preset: keyof typeof ranges;
  metrics: readonly OrbMetric[];
  aggregation: keyof typeof aggregations;
  alignment: keyof typeof alignments;
  chart: "Line" | "Area";
  autoRefresh: boolean;
};
type Change = Partial<Omit<Settings, "preset" | "window">>
  & ({ preset?: Preset; window?: never } | { preset: "custom"; window: Window });
type PanelAction = "explore" | "createAlert" | "downloadCsv" | "downloadPng";
const chartCommands = [
  { action: "explore", label: "View in Metrics explorer", Icon: ChartNoAxesCombined },
  { action: "createAlert", label: "Create alert from chart", Icon: Bell },
  { action: "downloadCsv", label: "Download CSV", Icon: Download },
  { action: "downloadPng", label: "Download PNG", Icon: Download },
] as const;
export type OrbObservabilityProps = {
  target: OrbScope;
  settings: Settings;
  timeZone: string;
  reads: Partial<Record<OrbMetric, MetricRead>>;
  metricCatalog?: OrbMetricCatalog;
  /** Zone choices for the C17 editor; the account zone is the default choice. */
  rangeZones?: readonly OrbRangeZone[];
  cpuAlertPercent?: number;
  onBackToDetails: (target: OrbScope) => void;
  onChange?: (target: OrbScope, change: Change) => void;
  onCustomRange?: (target: OrbScope, window: Window) => void;
  onRefresh?: (target: OrbScope, metric?: OrbMetric) => void;
  onExplore?: (target: OrbScope, settings: Settings) => void;
  /** The owner supplies permitted commands. createAlert opens the policy editor. */
  panelActions?: Partial<Record<PanelAction, (input: {
    target: OrbScope; metric: OrbMetric; settings: Settings; queries: readonly OrbMetricQuery[];
  }) => void>>;
};

type OrbIdentity = { name: string; cpu: string; ram: string };
type ChartProps = OrbObservabilityProps & {
  metric: OrbMetric; orb: OrbIdentity; metricSelector: RefObject<HTMLButtonElement | null>;
};

function ChartCard({ metric, orb, target, settings, timeZone, reads, metricCatalog, cpuAlertPercent, onChange, onRefresh, panelActions, metricSelector }: ChartProps) {
  const { title: defaultTitle, minimum } = panels[metric];
  const descriptor = metricCatalog?.[metric];
  const title = descriptor?.resource_type === "orb" ? descriptor.title : defaultTitle;
  const heading = useId();
  const expand = useRef<HTMLButtonElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const read = reads[metric];
  const { window, chart, aggregation, alignment } = settings;
  const queries = read?.kind === "ready" || read?.kind === "stale" ? read.queries.filter(({ request, result }) =>
    request.project === target.project && request.body.filter.resource_ids.length === 1 &&
    request.body.filter.resource_ids[0] === target.orb && request.body.metric === result.metric.name &&
    (read.kind === "stale" || (
      Date.parse(request.body.start) === Date.parse(window.start) && Date.parse(request.body.end) === Date.parse(window.end) &&
      request.body.aggregation === aggregation && request.body.alignment_period_s === alignment
    ))
  ) : [];
  const { traces, unit } = readTraces(metric, queries, target.orb, orb.name, window);
  const capacity = metric === "cpu" ? orb.cpu : orb.ram;
  const displayedAggregation = queries[0]?.request.body.aggregation ?? aggregation;
  const description = unit === "%" && (metric === "cpu" || metric === "memory") ?
    `${aggregations[displayedAggregation]} · % of ${capacity}` :
    [metric === "disk" && "Rate · sum by device", metric === "network" && "Rate", unit].filter(Boolean).join(" · ");
  const plotted = traces.length > 0;
  const chartProps = {
    title, traces, window, timeZone, unit, minimum, fill: chart === "Area" || unit === "%",
    threshold: metric === "cpu" && unit === "%" ? cpuAlertPercent : undefined,
    onZoom: onChange && ((zoom: Window) => onChange(target, { preset: "custom", window: zoom })),
  };

  return <section className="orb-observability-card" aria-labelledby={heading}>
    <header>
      <div><h2 id={heading}>{title}</h2>{description && <p>{description}</p>}</div>
      <div className="orb-observability-card-actions">
        <Button ref={expand} className="orb-observability-icon" aria-label={`Expand ${title}`} disabled={!plotted}
          onClick={() => setExpanded(true)}><Maximize2 size={14} aria-hidden="true" /></Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button ref={menuTrigger} className="orb-observability-icon" aria-label={`${title} options`}>
            <EllipsisVertical size={14} aria-hidden="true" />
          </Button></DropdownMenuTrigger>
          <DropdownMenuContent className="orb-chart-menu" align="end" collisionPadding={8}
            onCloseAutoFocus={event => {
              // Hiding the chart removes the trigger. The metric selector can show it again.
              if (!menuTrigger.current && metricSelector.current) {
                event.preventDefault();
                metricSelector.current.focus();
              }
            }}>
            {chartCommands.map(({ action, label, Icon }) => <DropdownMenuItem key={action}
              disabled={!panelActions?.[action] || !plotted || read?.kind !== "ready"} onSelect={() =>
                panelActions?.[action]?.({ target, metric, settings, queries: queries.map(({ request }) => request) })}>
              <Icon aria-hidden="true" />{label}
            </DropdownMenuItem>)}
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={!onChange} onSelect={() =>
              onChange?.(target, { metrics: settings.metrics.filter(item => item !== metric) })}>
              <Minus aria-hidden="true" />Hide chart
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
    {(read?.kind === "stale" || (read?.kind === "ready" && read.queries.length > 0 && !queries.length)) &&
      <p role="status">Metrics are out of date.</p>}
    {read?.kind === "loading" ? <Skeleton layout="status" label={`Loading ${title.toLowerCase()}…`} /> :
      read?.kind === "error" ? <ErrorState title={`Could not load ${title.toLowerCase()}`}
        instruction={read.problem.status === 403 ? "You no longer have access to these metrics." : read.problem.title}
        requestId={read.problem.request_id}
        action={onRefresh && <Button onClick={() => onRefresh(target, metric)}>Retry</Button>} /> :
      plotted ? <OrbMetricPlot {...chartProps} /> :
        <EmptyState message={queries.length ? "No data in this range." : "Metrics unavailable."} />}
    {queries.some(({ result }) => result.truncated) && <p role="status">Some samples were omitted.</p>}
    <Root open={expanded} onOpenChange={setExpanded}>
      <Portal>
        <Overlay className="orb-observability-overlay" />
        <Content className="orb-observability-expanded" aria-describedby={undefined}
          onCloseAutoFocus={event => { event.preventDefault(); expand.current?.focus(); }}>
          <header><Title>{title}</Title><Close asChild>
            <Button className="orb-observability-icon" aria-label="Close expanded chart"><X size={16} aria-hidden="true" /></Button>
          </Close></header>
          {description && <p>{description}</p>}
          {read?.kind === "stale" && <p role="status">Metrics are out of date.</p>}
          {plotted ? <OrbMetricPlot {...chartProps} /> : <EmptyState message="Metrics unavailable." />}
        </Content>
      </Portal>
    </Root>
  </section>;
}

export function OrbObservability(props: OrbObservabilityProps & { orb: OrbIdentity }) {
  const refreshId = useId();
  const metricSelector = useRef<HTMLButtonElement>(null);
  const { target, settings, timeZone, metricCatalog, rangeZones, onChange, onCustomRange, onRefresh, onExplore } = props;
  const { window, preset, metrics, autoRefresh, aggregation, alignment, chart } = settings;
  const date = new Intl.DateTimeFormat("en-GB", { timeZone, dateStyle: "medium", timeStyle: "short" });
  const zone = new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "shortOffset" })
    .formatToParts(Date.parse(window.end)).find(part => part.type === "timeZoneName")?.value.replace("GMT", "UTC").replace(/^UTC([+-])0$/, "UTC");
  const selected = metricKeys.filter(metric => metrics.includes(metric));
  const summary = selected.map(metric => panels[metric].label).join(", ") || "None";
  const selectMetric = (metric: OrbMetric, checked: boolean) => onChange?.(target, {
    metrics: checked ? [...metrics, metric] : metrics.filter(item => item !== metric),
  });
  const metricTrigger = <Button ref={metricSelector} className="orb-observability-filter" aria-label={`Metrics ${summary}`} disabled={!onChange}>
    <span>Metrics</span>
    <span className="orb-observability-metric-summary">{summary}</span>
    <ChevronDown size={14} aria-hidden="true" />
  </Button>;

  return <section className="orb-observability" aria-label="Observability">
    <div className="orb-observability-toolbar">
      <div className="orb-observability-ranges" role="group" aria-label="Time range">
        {Object.entries(ranges).map(([id, label]) =>
          id === "custom"
            ? <OrbCustomRange key={id} window={window} timeZone={timeZone} zones={rangeZones}
                trigger={<Button aria-pressed={preset === "custom"} disabled={!onCustomRange}>{label}</Button>}
                onApply={next => onCustomRange?.(target, next)} />
            : <Button key={id} aria-pressed={preset === id} disabled={!onChange}
                onClick={() => onChange?.(target, { preset: id as Preset })}>
                {label}
              </Button>)}
      </div>
      <div className="orb-observability-window"><CalendarDays size={14} aria-hidden="true" />
        <span><time dateTime={window.start}>{date.format(Date.parse(window.start))}</time>{" – "}
          <time dateTime={window.end}>{date.format(Date.parse(window.end))}</time> ({zone})</span>
      </div>
      <div className="orb-observability-refresh">
        <Switch id={refreshId} checked={autoRefresh} disabled={!onChange}
          onCheckedChange={checked => onChange?.(target, { autoRefresh: checked })} />
        <Label htmlFor={refreshId}>Auto-refresh: {autoRefresh ? "1 min" : "Off"}</Label>
        <Button aria-label="Refresh metrics" disabled={!onRefresh} onClick={() => onRefresh?.(target)}>
          <RefreshCw size={14} aria-hidden="true" />
        </Button>
      </div>
    </div>
    <div className="orb-observability-toolbar orb-observability-filters">
      {metricCatalog ? <OrbMetricPicker trigger={metricTrigger} catalog={metricCatalog} order={metricKeys}
        selected={metrics} onSelect={selectMetric} /> : <DropdownMenu>
        <DropdownMenuTrigger asChild>{metricTrigger}</DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {defaultMetrics.map(metric => <DropdownMenuCheckboxItem key={metric} checked={metrics.includes(metric)}
            onSelect={event => event.preventDefault()} onCheckedChange={checked => selectMetric(metric, checked)}>
            {panels[metric].title}
          </DropdownMenuCheckboxItem>)}
        </DropdownMenuContent>
      </DropdownMenu>}
      <div className="orb-observability-select"><span aria-hidden="true">Aggregation</span><Select aria-label="Aggregation" value={aggregation} disabled={!onChange}
        onValueChange={value => onChange?.(target, { aggregation: value as Settings["aggregation"] })}>
        {Object.entries(aggregations).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
      </Select></div>
      <div className="orb-observability-select"><span aria-hidden="true">Alignment</span><Select aria-label="Alignment" value={alignment} disabled={!onChange}
        onValueChange={value => onChange?.(target, { alignment: Number(value) as Settings["alignment"] })}>
        {Object.entries(alignments).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
      </Select></div>
      <div className="orb-observability-select"><span aria-hidden="true">Chart</span><Select aria-label="Chart" value={chart} disabled={!onChange}
        onValueChange={value => onChange?.(target, { chart: value as Settings["chart"] })}>
        <SelectItem value="Line">Line</SelectItem><SelectItem value="Area">Area</SelectItem>
      </Select></div>
      <Button className="orb-observability-explore" disabled={!onExplore} onClick={() => onExplore?.(target, settings)}>
        Open in Metrics explorer
      </Button>
    </div>
    {selected.length ? <div className="orb-observability-grid">
      {selected.map(metric => <ChartCard key={metric} metric={metric} metricSelector={metricSelector} {...props} />)}
    </div> : <EmptyState message="Select a metric to show its chart." />}
  </section>;
}
