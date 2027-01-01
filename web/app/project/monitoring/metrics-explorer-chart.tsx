// Plots O1's selected series within the applied query window.
"use client";

import { useState } from "react";
import type { MetricQueryProjection } from "./save-to-dashboard";

type Point = readonly [time: number, value: number];

export type ExplorerSeries = {
  id: string;
  label: string;
  node?: string;
  points: readonly Point[];
  stats?: Partial<Record<"last" | "mean" | "max" | "min", number | null>>;
};

export type ExplorerChartType = "line" | "stacked" | "bar" | "heatmap";

const number = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });
const ticks = [0, 1, 2, 3, 4];

export function metricValue(value: number | null | undefined, unit: string) {
  return value == null ? "Unknown" : number.format(value) + (unit === "%" ? unit : unit && ` ${unit}`);
}

export function seriesColor(index: number) {
  return `var(--series-${index % 6 + 1})`;
}

export function MetricsExplorerChart({ series, query, unit, interval, chartType, threshold, timeZone }: {
  series: readonly (ExplorerSeries & { colorIndex: number })[];
  query: MetricQueryProjection;
  unit: string;
  interval: number;
  chartType: ExplorerChartType;
  threshold?: number;
  timeZone?: string;
}) {
  const [cursor, setCursor] = useState<number>();
  const start = Date.parse(query.start);
  const end = Date.parse(query.end);
  const duration = end - start;
  const bucket = interval * 1000;
  const readings = new Map<number, { label: string; value: number; index: number }[]>();
  const stacks = new Map<number, { positive: number; negative: number }>();
  let low = Math.min(0, threshold ?? 0);
  let high = Math.max(unit === "%" ? 100 : 0, threshold ?? 0);
  const traces = series.map(({ id, label, points, colorIndex }) => ({
    id,
    colorIndex,
    segments: points.reduce<{ time: number; value: number; base: number }[][]>((segments, [time, value]) => {
      if (!(time >= start && time <= end && Number.isFinite(value))) return segments;
      const samples = readings.get(time) ?? [];
      samples.push({ label, value, index: colorIndex });
      readings.set(time, samples);
      const stack = stacks.get(time) ?? { positive: 0, negative: 0 };
      const sign = value < 0 ? "negative" : "positive";
      const base = chartType === "stacked" ? stack[sign] : 0;
      stack[sign] = base + value;
      stacks.set(time, stack);
      low = Math.min(low, base + value);
      high = Math.max(high, base + value);
      const segment = segments.at(-1);
      const point = { time, value: base + value, base };
      if (!segment || time - segment[segment.length - 1].time > bucket) segments.push([point]);
      else segment.push(point);
      return segments;
    }, []),
  }));
  if (high === low) high = low + 1;
  const times = [...readings.keys()].sort((a, b) => a - b);
  const width = 1000;
  const height = 320;
  const x = (time: number) => (time - start) / duration * width;
  const y = (value: number) => (high - value) / (high - low) * height;
  const column = Math.min(width, Math.max(1, bucket / duration * width));
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone, dateStyle: "medium", timeStyle: "short" });
  const axis = new Intl.DateTimeFormat("en-GB", duration >= 86400000
    ? { timeZone, day: "numeric", month: "short" } : { timeZone, hour: "2-digit", minute: "2-digit" });
  const sample = cursor === undefined ? undefined : readings.get(cursor);
  const heatmap = chartType === "heatmap";

  if (times.length === 0) return <p role="status">No samples to plot in this range.</p>;

  return <div className="metrics-explorer-chart">
    <div className="metrics-explorer-y-axis" aria-hidden="true">
      {heatmap ? series.map(({ id, label }) => <span key={id} title={label}>{label}</span>)
        : ticks.map(tick => <span key={tick}>{metricValue(high - (high - low) * tick / 4, unit)}</span>)}
    </div>
    <div className="metrics-explorer-plot" tabIndex={0} role="group"
      aria-label="Metric plot. Use left and right arrows to inspect samples."
      onBlur={() => setCursor(undefined)} onPointerLeave={() => setCursor(undefined)}
      onPointerMove={event => {
        const bounds = event.currentTarget.getBoundingClientRect();
        const target = start + (event.clientX - bounds.left) / bounds.width * duration;
        let first = 0;
        let last = times.length - 1;
        while (first < last) {
          const middle = Math.floor((first + last) / 2);
          if (target > (times[middle] + times[middle + 1]) / 2) first = middle + 1;
          else last = middle;
        }
        setCursor(times[first]);
      }}
      onKeyDown={event => {
        if (event.key === "Escape") { setCursor(undefined); return; }
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const index = cursor === undefined ? -1 : times.indexOf(cursor);
        const next = index === -1 ? (event.key === "ArrowLeft" ? times.length - 1 : 0)
          : Math.min(times.length - 1, Math.max(0, index + (event.key === "ArrowLeft" ? -1 : 1)));
        setCursor(times[next]);
      }}>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
        {!heatmap && ticks.map(tick => <line key={tick} className="metrics-explorer-gridline" x2={width}
          y1={height * tick / 4} y2={height * tick / 4} />)}
        {traces.map(({ id, segments, colorIndex }, index) => <g key={id} style={{ color: seriesColor(colorIndex) }}>
          {segments.map(points => {
            if (chartType === "bar" || heatmap) {
              const band = heatmap ? height / traces.length : column / traces.length;
              return points.map(({ time, value }) => <rect key={time} fill="currentColor"
                x={heatmap ? x(time) : x(time) - column / 2 + band * index}
                y={heatmap ? band * index : Math.min(y(0), y(value))}
                width={heatmap ? column : band} height={heatmap ? band : Math.abs(y(value) - y(0))}
                opacity={heatmap ? 0.15 + 0.85 * (value - low) / (high - low) : undefined} />);
            }
            const line = points.map(({ time, value }) => `${x(time)},${y(value)}`).join(" L");
            const baseline = chartType === "stacked" && points.length > 1
              ? points.slice().reverse().map(({ time, base }) => `${x(time)},${y(base)}`).join(" L") : "";
            return <g key={points[0].time}>
              {baseline && <path d={`M${line} L${baseline} Z`} fill="currentColor" opacity={0.35} />}
              <path className="metrics-explorer-trace" d={`M${line}${points.length === 1 ? "h0" : ""}`} />
            </g>;
          })}
        </g>)}
        {!heatmap && threshold !== undefined && <line className="metrics-explorer-threshold" x2={width}
          y1={y(threshold)} y2={y(threshold)} />}
        {sample && cursor !== undefined && <line className="metrics-explorer-cursor"
          x1={x(cursor)} x2={x(cursor)} y2={height} />}
      </svg>
      {!heatmap && threshold !== undefined && <span className="metrics-explorer-threshold-label"
        style={{ top: `${y(threshold) / height * 100}%` }}>Alert: {metricValue(threshold, unit)}</span>}
      {sample && cursor !== undefined && <div className="metrics-explorer-tooltip" aria-hidden="true"
        style={{ insetInlineStart: `${x(cursor) / width * 100}%`, translate: x(cursor) > width / 2 ? "-100%" : undefined }}>
        <strong>{clock.format(cursor)}</strong>
        {sample.slice(0, 8).map(({ label, value, index }) => <p key={index}>
          <span className="metrics-explorer-swatch" style={{ background: seriesColor(index) }} />
          {label} <b>{metricValue(value, unit)}</b>
        </p>)}
        {sample.length > 8 && <p>+{sample.length - 8} more</p>}
      </div>}
    </div>
    <div className="metrics-explorer-x-axis" aria-hidden="true">
      {ticks.map(tick => <span key={tick}>{axis.format(start + duration * tick / 4)}</span>)}
    </div>
    <span className="sr-only" role="status">{sample && cursor !== undefined &&
      `${clock.format(cursor)}. ${sample.map(({ label, value }) => `${label}: ${metricValue(value, unit)}`).join(", ")}`}</span>
  </div>;
}
