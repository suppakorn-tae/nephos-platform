// O1 is the controlled Monitoring view. Its owner resolves scope, data, and action access.
"use client";

import { Bell, CalendarDays, Download, EllipsisVertical, Maximize2, Minus, Pin, Plus, RefreshCw, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { UnsavedChanges } from "../../../components/feedback/unsaved-changes";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../../../components/ui/dropdown-menu";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { Select, SelectItem } from "../../../components/ui/select";
import { Switch } from "../../../components/ui/switch";
import { Textarea } from "../../../components/ui/textarea";
import { GroupBy, type GroupByOption } from "./group-by";
import { MetricsExplorerChart, metricValue, seriesColor, type ExplorerChartType, type ExplorerSeries } from "./metrics-explorer-chart";
import type { MetricQueryProjection } from "./save-to-dashboard";
import "../../account/services-menu.css";
import "./metrics-explorer.css";

const ranges = {
  "1h": "1 hour", "6h": "6 hours", "12h": "12 hours", "1d": "1 day", "2d": "2 days",
  "7d": "7 days", "14d": "14 days", "30d": "30 days", custom: "Custom",
} as const;
const charts = { line: "Line", stacked: "Stacked area", bar: "Bar", heatmap: "Heatmap" } as const;
const aggregations = { mean: "Mean", max: "Max", min: "Min", sum: "Sum", count: "Count", p50: "P50", p95: "P95", p99: "P99" };
const statFields = { last: "Value", mean: "Mean", max: "Max", min: "Min" } as const;

type Range = keyof typeof ranges;
type View = "builder" | "query";
type Panel = "chart" | "series";
type Option<T = string> = { value: T; label: string };
type Query = MetricQueryProjection;
type ExplorerFilter = { id: string; label: string };
type ExplorerScope = { kind: "project"; id: string; label: string } | { kind: "cluster"; label: string };
type ReadState<T> =
  | { kind: "loading" }
  | { kind: "ready" | "stale"; data: T }
  | { kind: "error"; instruction: string; requestId?: string; data?: T };

type ExplorerData = {
  query: Query;
  title: string;
  description?: string;
  unit: string;
  alignmentSeconds: number;
  series: readonly ExplorerSeries[];
  truncated?: boolean;
  /** The recoverable filter on the applied query, supplied with an empty result. */
  emptyFilter?: ExplorerFilter;
};

type ExplorerAction =
  | { type: "monitoring" | "refresh" | "add-filter" }
  | { type: "clear-filter"; id: string }
  | { type: "retry"; panel: Panel }
  | { type: "run"; draft: string }
  | { type: "save-dashboard" | "create-alert" | "expand" | "export"; query: Query };

export type MetricsExplorerProps = {
  scope: ExplorerScope;
  timeZone?: string;
  retention?: { fullDetail: string; hourlyAverages: string };
  query: Query;
  range: Range;
  chartType: ExplorerChartType;
  threshold: string;
  autoRefresh: boolean;
  refreshLabel: string;
  filters: readonly ExplorerFilter[];
  metrics: readonly Option[];
  groups: readonly GroupByOption[];
  alignments: readonly Option<number>[];
  hiddenSeries: readonly string[];
  chart: ReadState<ExplorerData>;
  series: ReadState<ExplorerData>;
  view: View;
  queryEditor: { draft: string; dirty: boolean; canRun: boolean; messages?: readonly string[] };
  permissions: { queryMetrics: boolean; saveDashboard: boolean; createAlert: boolean };
  onAction: (action: ExplorerAction) => void;
  onViewChange: (view: View) => void;
  onDraftChange: (draft: string) => void;
  onQueryChange: (query: Query) => void;
  onRangeChange: (range: Range) => void;
  onChartTypeChange: (chart: ExplorerChartType) => void;
  onThresholdChange: (threshold: string) => void;
  onAutoRefreshChange: (enabled: boolean) => void;
  onSeriesVisibilityChange: (id: string, visible: boolean) => void;
};

function PanelStatus({ state, onRetry }: { state: ReadState<ExplorerData>; onRetry: () => void }) {
  if (state.kind === "loading") return <Skeleton label="Loading metrics…" />;
  if (state.kind === "stale") return <p className="metrics-explorer-stale" role="status">Refreshing… Showing previous results.</p>;
  if (state.kind === "error") return <ErrorState title="Couldn’t load metrics." instruction={state.instruction}
    requestId={state.requestId} action={<Button onClick={onRetry}>Retry</Button>} />;
  return null;
}

function PanelSelect<T extends string | number>({ id, label, value, options, onChange }: {
  id: string; label: ReactNode; value: string | number; options: readonly Option<T>[]; onChange: (value: T) => void;
}) {
  return <FormField id={id} label={label}>{control =>
    <Select {...control} value={value} onValueChange={next => {
      const option = options.find(item => String(item.value) === next);
      if (option) onChange(option.value);
    }}>
      {options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
    </Select>}</FormField>;
}

function SeriesTable({ data, hiddenSeries, onVisibility }: {
  data: ExplorerData; hiddenSeries: readonly string[]; onVisibility: MetricsExplorerProps["onSeriesVisibilityChange"];
}) {
  type Field = "label" | "node" | keyof typeof statFields;
  const [sort, setSort] = useState<{ field: Field; order: "ascending" | "descending" }>();
  const rows = data.series.map((item, index) => ({ item, index }));
  if (sort) {
    const { field, order } = sort;
    const value = (item: ExplorerSeries) => field === "label" || field === "node" ? item[field] : item.stats?.[field];
    rows.sort((a, b) => {
      const left = value(a.item);
      const right = value(b.item);
      if (left == null) return right == null ? 0 : 1;
      if (right == null) return -1;
      const compare = typeof left === "number" && typeof right === "number"
        ? left - right : String(left).localeCompare(String(right));
      return order === "ascending" ? compare : -compare;
    });
  }
  function header(field: Field, label: string) {
    const order = sort?.field === field ? sort.order : undefined;
    return <th key={field} scope="col" aria-sort={order}>
      <Button onClick={() => setSort({ field, order: order === "ascending" ? "descending" : "ascending" })}>
        {label}{order && <span aria-hidden="true">{order === "ascending" ? " ↑" : " ↓"}</span>}
      </Button>
    </th>;
  }
  return <div className="metrics-explorer-series-scroll" tabIndex={0} role="region" aria-label="Metric series">
    <table>
      <thead><tr>
        {header("label", "Series")}
        {header("node", "Node")}
        {Object.entries(statFields).map(([field, label]) => header(field as keyof typeof statFields, label))}
      </tr></thead>
      <tbody>{rows.map(({ item, index }) => <tr key={item.id}>
        <th scope="row">
          <Checkbox checked={!hiddenSeries.includes(item.id)} aria-label={`Show series ${item.label}`}
            onCheckedChange={value => onVisibility(item.id, value === true)} />
          <span className="metrics-explorer-swatch" style={{ background: seriesColor(index) }} />
          {item.label}
        </th>
        <td>{item.node ?? "—"}</td>
        {Object.keys(statFields).map(field => <td key={field}>
          {metricValue(item.stats?.[field as keyof typeof statFields], data.unit)}
        </td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

export function MetricsExplorer(props: MetricsExplorerProps) {
  const {
    scope, timeZone, retention, query, range, chartType, threshold, autoRefresh, refreshLabel, filters,
    metrics, groups, alignments, hiddenSeries, chart, series, view, queryEditor, permissions, onAction,
    onViewChange, onDraftChange, onQueryChange, onRangeChange, onChartTypeChange, onThresholdChange,
    onAutoRefreshChange, onSeriesVisibilityChange,
  } = props;
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const builderTab = useRef<HTMLButtonElement>(null);
  const queryTab = useRef<HTMLButtonElement>(null);
  const addFilter = useRef<HTMLButtonElement>(null);
  const previousView = useRef(view);
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    if (previousView.current === view) return;
    previousView.current = view;
    (view === "builder" ? builderTab : queryTab).current?.focus();
  }, [view]);

  const chartData = chart.kind === "loading" ? undefined : chart.data;
  const seriesData = series.kind === "loading" ? undefined : series.data;
  const chartHasPoints = chartData?.series.some(item => item.points.length > 0);
  const emptyChart = chart.kind === "ready" && !chartHasPoints;
  const emptyFilter = emptyChart ? chartData?.emptyFilter : undefined;
  const canClearEmptyFilter = emptyFilter && permissions.queryMetrics && filters.some(
    filter => filter.id === emptyFilter.id && filter.label === emptyFilter.label,
  );
  const showSeries = !(emptyChart && series.kind === "ready" && series.data.series.every(item => item.points.length === 0));
  const metric = metrics.find(option => option.value === query.metric);
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short",
    year: "numeric", hour: "2-digit", minute: "2-digit" });
  const offset = new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "shortOffset" });
  const start = Date.parse(query.start);
  const end = Date.parse(query.end);
  const zone = (time: number) => offset.formatToParts(time).find(part => part.type === "timeZoneName")?.value;
  const displayedRange = end > start
    ? `${clock.format(start)}${zone(start) !== zone(end) ? ` (${zone(start)})` : ""} – ${clock.format(end)} (${zone(end)})`
    : "Time range unavailable";
  const leave = () => onAction({ type: "monitoring" });
  const exit = <Button className="metrics-explorer-crumb">Monitoring</Button>;

  function tabKey(event: KeyboardEvent) {
    const target = event.target;
    const fromBuilder = target === builderTab.current;
    if (event.key === "Home") builderTab.current?.focus();
    else if (event.key === "End") queryTab.current?.focus();
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      (fromBuilder ? queryTab : builderTab).current?.focus();
    } else return;
    event.preventDefault();
  }

  const builderTabProps = {
    ref: builderTab, id: `${id}-builder`, role: "tab", "aria-selected": view === "builder",
    "aria-controls": `${id}-builder-panel`, tabIndex: view === "builder" ? 0 : -1,
  };
  const thresholdValue = threshold.trim() === "" ? undefined : Number(threshold);
  const chartQuery = chartData?.query;
  return <main className="metrics-explorer" aria-labelledby={`${id}-heading`}>
    <nav className="metrics-explorer-breadcrumb" aria-label="Breadcrumb">
      <span>{scope.label}</span><span aria-hidden="true">›</span>
      {queryEditor.dirty
        ? <UnsavedChanges trigger={exit} changeDescription="Your unapplied metric query will be discarded." onLeave={leave} />
        : <Button className="metrics-explorer-crumb" onClick={leave}>Monitoring</Button>}
      <span aria-hidden="true">›</span><span aria-current="page">Metrics explorer</span>
    </nav>
    <header className="metrics-explorer-heading">
      <h1 id={`${id}-heading`} ref={heading} tabIndex={-1}>
        <span className="services-menu-icon" data-service="monitoring" aria-hidden="true" />Metrics explorer
      </h1>
      <div className="metrics-explorer-actions">
        <Button aria-disabled={!permissions.saveDashboard || !chartQuery}
          title={!permissions.saveDashboard ? "You need permission to save dashboards." : undefined} onClick={() => {
          if (chartQuery) onAction({ type: "save-dashboard", query: chartQuery });
        }}><Pin size={14} />Save to dashboard</Button>
        <Button aria-disabled={!permissions.createAlert || !chartQuery}
          title={!permissions.createAlert ? "You need permission to create alert policies." : undefined} onClick={() => {
          if (chartQuery) onAction({ type: "create-alert", query: chartQuery });
        }}><Bell size={14} />Create alert</Button>
      </div>
    </header>
    <p className="metrics-explorer-intro">Chart metrics in {scope.label}.{retention &&
      ` Nephos keeps ${retention.fullDetail} at full detail and ${retention.hourlyAverages} of hourly averages.`}</p>
    <div className="metrics-explorer-toolbar">
      <div className="metrics-explorer-segmented" role="group" aria-label="Time range">
        {Object.entries(ranges).map(([key, label]) => <Button key={key} aria-pressed={range === key}
          onClick={() => onRangeChange(key as Range)}>{label}</Button>)}
      </div>
      <span className="metrics-explorer-window"><CalendarDays size={14} aria-hidden="true" />{displayedRange}</span>
      <div className="metrics-explorer-refresh">
        <Label htmlFor={`${id}-refresh`} className="metrics-explorer-auto-refresh">
          <Switch id={`${id}-refresh`} checked={autoRefresh} onCheckedChange={onAutoRefreshChange} />
          Auto-refresh: {refreshLabel}
        </Label>
        <Button aria-label="Refresh metrics" onClick={() => onAction({ type: "refresh" })}><RefreshCw size={15} /></Button>
      </div>
    </div>

    <div className="metrics-explorer-layout" data-empty={emptyChart || undefined}>
      <section className="metrics-explorer-card metrics-explorer-controls" aria-label="Query controls">
        <div className="metrics-explorer-tabs" role="tablist" aria-label="Query mode" onKeyDown={tabKey}>
          {view === "query" && queryEditor.dirty
            ? <UnsavedChanges trigger={<Button {...builderTabProps}>Builder</Button>} changeDescription="Your unapplied metric query will be discarded."
                onLeave={() => onViewChange("builder")} />
            : <Button {...builderTabProps} onClick={() => onViewChange("builder")}>Builder</Button>}
          <Button ref={queryTab} id={`${id}-query`} role="tab" aria-selected={view === "query"}
            aria-controls={`${id}-query-panel`} tabIndex={view === "query" ? 0 : -1} onClick={() => onViewChange("query")}>
            Query
          </Button>
        </div>
        <div id={`${id}-builder-panel`} role="tabpanel" aria-labelledby={`${id}-builder`} hidden={view !== "builder"}>
          <PanelSelect id={`${id}-metric`} label="Metric" value={query.metric} options={metrics}
            onChange={value => onQueryChange({ ...query, metric: value })} />
          <div className="metrics-explorer-field">
            <span id={`${id}-filters`}>Filter</span>
            <div className="metrics-explorer-filters" role="group" aria-labelledby={`${id}-filters`}>
              <span>{scope.kind === "project" ? "project" : "scope"} = {scope.label}</span>
              {filters.map(filter => <Button key={filter.id} aria-label={`Remove filter ${filter.label}`}
                aria-disabled={!permissions.queryMetrics}
                onClick={() => onAction({ type: "clear-filter", id: filter.id })}>{filter.label}<X size={12} /></Button>)}
              <Button ref={addFilter} onClick={() => onAction({ type: "add-filter" })}>+ Add filter</Button>
            </div>
          </div>
          <div className="metrics-explorer-aggregation">
            <PanelSelect id={`${id}-aggregation`} label="Aggregation" value={query.aggregation ?? ""}
              options={[{ value: "", label: "None" }, ...Object.entries(aggregations).map(([value, label]) => ({ value, label }))]}
              onChange={value => onQueryChange({ ...query, aggregation: (value || undefined) as Query["aggregation"] })} />
            <span aria-hidden="true">by</span>
            <GroupBy options={groups} selected={query.group_by} permitted={permissions.queryMetrics}
              onChange={group => onQueryChange({ ...query, group_by: group ? [group] : undefined })} />
          </div>
          <PanelSelect id={`${id}-alignment`} label="Alignment period" value={query.alignment_period_s ?? 60}
            options={alignments} onChange={value => onQueryChange({ ...query, alignment_period_s: value })} />
          <div className="metrics-explorer-field">
            <span id={`${id}-chart-types`}>Chart</span>
            <div className="metrics-explorer-segmented" role="group" aria-labelledby={`${id}-chart-types`}>
              {Object.entries(charts).map(([key, label]) => <Button key={key} aria-pressed={chartType === key}
                onClick={() => onChartTypeChange(key as ExplorerChartType)}>{label}</Button>)}
            </div>
          </div>
          <FormField id={`${id}-threshold`} label={<>Threshold line <span className="metrics-explorer-optional">optional</span></>}>
            {control => <div className="metrics-explorer-threshold-field">
              <Input {...control} type="number" step="any" value={threshold}
                onChange={event => onThresholdChange(event.target.value)} />
              {chartData?.unit && <span>{chartData.unit}</span>}
              <Button aria-label="Decrease threshold" onClick={() => onThresholdChange(String((thresholdValue ?? 0) - 1))}>
                <Minus size={14} />
              </Button>
              <Button aria-label="Increase threshold" onClick={() => onThresholdChange(String((thresholdValue ?? 0) + 1))}>
                <Plus size={14} />
              </Button>
            </div>}
          </FormField>
        </div>
        <div id={`${id}-query-panel`} role="tabpanel" aria-labelledby={`${id}-query`} hidden={view !== "query"}>
          <form onSubmit={event => {
            event.preventDefault();
            if (queryEditor.canRun) onAction({ type: "run", draft: queryEditor.draft });
          }}>
            <FormField id={`${id}-editor`} label="Metric query" messages={queryEditor.messages}
              hint="Edit the query as JSON. The selected scope and time range apply.">
              {control => <Textarea {...control} spellCheck={false} rows={12} value={queryEditor.draft}
                onChange={event => onDraftChange(event.target.value)} />}
            </FormField>
            <Button type="submit" variant="primary" aria-disabled={!queryEditor.canRun}>Run</Button>
          </form>
        </div>
      </section>

      <div className="metrics-explorer-results">
        <section className="metrics-explorer-card metrics-explorer-chart-card" aria-labelledby={`${id}-chart-heading`}>
          <header className="metrics-explorer-panel-heading">
            <div>
              <h2 id={`${id}-chart-heading`}>{chartData?.title ?? metric?.label ?? "Metric chart"}</h2>
              {!emptyChart && chartData?.description && <p>{chartData.description}</p>}
            </div>
            {chartQuery && chartHasPoints && <div className="metrics-explorer-actions">
              <Button aria-label="Expand chart" onClick={() => onAction({ type: "expand", query: chartQuery })}>
                <Maximize2 size={14} />
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button aria-label="Chart actions"><EllipsisVertical size={15} /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => onAction({ type: "export", query: chartQuery })}>
                    Export CSV
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>}
          </header>
          <PanelStatus state={chart} onRetry={() => onAction({ type: "retry", panel: "chart" })} />
          {emptyChart ? <div className="metrics-explorer-empty">
            <EmptyState
              icon={<span className="services-menu-icon" data-service="monitoring" />}
              title={emptyFilter ? "No data for this filter" : "No data for this range"}
              message={emptyFilter
                ? `No samples in ${scope.label} matched ${emptyFilter.label} in the queried time range.`
                : "Choose another metric or widen the time range."}
              action={emptyFilter && <Button aria-disabled={!canClearEmptyFilter} onClick={() => {
                onAction({ type: "clear-filter", id: emptyFilter.id });
                (view === "builder" ? addFilter : queryTab).current?.focus();
              }}>Clear filter</Button>}
            />
          </div> : chartData && chartHasPoints
            && Date.parse(chartData.query.end) > Date.parse(chartData.query.start) && <MetricsExplorerChart
              query={chartData.query} unit={chartData.unit} timeZone={timeZone} interval={chartData.alignmentSeconds}
              chartType={chartType} threshold={Number.isFinite(thresholdValue) ? thresholdValue : undefined}
              series={chartData.series.flatMap((item, index) => hiddenSeries.includes(item.id) ? [] : [{ ...item, colorIndex: index }])} />}
          {chartData?.truncated && <p className="metrics-explorer-stale" role="status">Only part of the result is shown. Narrow the query to see all matching series.</p>}
        </section>
        {showSeries && <section className="metrics-explorer-card metrics-explorer-series" aria-labelledby={`${id}-series-heading`}>
          <header className="metrics-explorer-panel-heading">
            <h2 id={`${id}-series-heading`}>Series {seriesData && <span>({seriesData.series.length})</span>}</h2>
            {seriesData && seriesData.series.length > 0 && <Button aria-label="Export series"
              onClick={() => onAction({ type: "export", query: seriesData.query })}><Download size={15} /></Button>}
          </header>
          <PanelStatus state={series} onRetry={() => onAction({ type: "retry", panel: "series" })} />
          {seriesData && (seriesData.series.length
            ? <SeriesTable data={seriesData} hiddenSeries={hiddenSeries} onVisibility={onSeriesVisibilityChange} />
            : <EmptyState message="No matching series." />)}
        </section>}
      </div>
    </div>
  </main>;
}
