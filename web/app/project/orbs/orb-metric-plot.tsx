// Draws scoped Orb time series and exposes sample inspection to pointer and keyboard users.
"use client";

import { useRef, useState, type PointerEvent } from "react";
import type { OrbMetric, OrbMetricQuery, OrbMetricResult } from "./orb-observability";

type Sample = [time: number, value: number];
type Trace = { label: string; segments: Sample[][]; latest: number };
type Window = { start: string; end: string };

export function readTraces(metric: OrbMetric, queries: readonly { request: OrbMetricQuery; result: OrbMetricResult }[],
  orb: string, name: string, window: Window) {
  const start = Date.parse(window.start);
  const end = Date.parse(window.end);
  const unit = queries[0]?.result.metric.unit ?? "";
  const traces: Trace[] = [];
  if (end <= start) return { traces, unit };

  for (const { request, result } of queries) {
    if (result.metric.unit !== unit) continue;
    const interval = result.alignment_period_s * 1000;
    for (const { resource, labels, points } of result.series) {
      if (resource && resource.id !== orb) continue;
      const segments: Sample[][] = [];
      let latest: Sample | undefined;
      for (const [time, value] of points) {
        if (!(time >= start && time <= end && Number.isFinite(value) && value >= 0)) continue;
        if (latest && time <= latest[0]) continue;
        if (!latest || time - latest[0] > interval) segments.push([]);
        latest = [time, value];
        segments.at(-1)?.push(latest);
      }
      if (!latest) continue;
      const label = metric === "cpu" ? `${name} · ${request.body.aggregation}` :
        metric === "memory" ? `${name} · used` :
        [labels.direction || result.metric.name, labels.device || labels.interface].filter(Boolean).join(" · ");
      traces.push({ label, segments, latest: latest[1] });
    }
  }
  return { traces, unit };
}

const ticks = [0, 1, 2, 3, 4];
const width = 1000;
const height = 188;
const number = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });
const colors = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)", "var(--series-5)", "var(--series-6)"];

export function OrbMetricPlot({ title, traces, window, timeZone, unit, minimum, fill, threshold, onZoom }: {
  title: string; traces: readonly Trace[]; window: Window; timeZone: string; unit: string;
  minimum: number; fill: boolean; threshold?: number; onZoom?: (window: Window) => void;
}) {
  const [cursor, setCursor] = useState<number>();
  const drag = useRef<number>(null);
  const start = Date.parse(window.start);
  const end = Date.parse(window.end);
  const readings = new Map<number, { label: string; value: number; color: string }[]>();
  let peak = Math.max(minimum, threshold ?? 0);
  for (const [index, { label, segments }] of traces.entries()) {
    for (const [time, value] of segments.flat()) {
      peak = Math.max(peak, value);
      const sample = { label, value, color: colors[index % colors.length] };
      const values = readings.get(time);
      if (values) values.push(sample);
      else readings.set(time, [sample]);
    }
  }
  const step = minimum / 4;
  const ceiling = Math.ceil(peak / step) * step;
  const times = [...readings.keys()].sort((a, b) => a - b);
  const position = (time: number) => (time - start) / (end - start);
  const y = (value: number) => height * (1 - value / ceiling);
  const sample = cursor === undefined ? undefined : readings.get(cursor);
  const offset = sample && cursor !== undefined ? position(cursor) : undefined;
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" });
  const day = new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short" });
  const display = (value: number) => number.format(value) + (unit === "%" ? "%" : unit ? ` ${unit}` : "");
  const latestReadings = traces.map(trace => `${trace.label}: ${display(trace.latest)} latest.`).join(" ");
  const alert = threshold === undefined ? "" : ` Alert threshold: ${display(threshold)}.`;

  function fraction(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(1, (event.clientX - left) / width));
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const time = start + fraction(event) * (end - start);
    setCursor(times.reduce((nearest, timeAt) => Math.abs(timeAt - time) < Math.abs(nearest - time) ? timeAt : nearest));
  }

  return <>
    <div className="orb-observability-plot">
      <div className="orb-observability-y-axis" aria-hidden="true">
        {ticks.map(tick => <span key={tick}>{number.format(ceiling * (4 - tick) / 4)}{unit === "%" && "%"}</span>)}
      </div>
      <div className="orb-observability-graph" tabIndex={0} role="img" aria-label={`${title} chart`}
        aria-description={`Use left and right arrows to inspect samples. ${latestReadings}${alert}`}
        onPointerMove={move} onPointerLeave={() => { if (drag.current === null) setCursor(undefined); }}
        onPointerDown={event => {
          if (onZoom && event.button === 0 && event.pointerType === "mouse") {
            drag.current = fraction(event);
            event.currentTarget.setPointerCapture(event.pointerId);
          }
        }}
        onPointerUp={event => {
          const from = drag.current;
          drag.current = null;
          if (from === null) return;
          const to = fraction(event);
          if (Math.abs(to - from) * event.currentTarget.clientWidth < 8) return;
          const timeAt = (point: number) => new Date(start + point * (end - start)).toISOString();
          setCursor(undefined);
          onZoom?.({ start: timeAt(Math.min(from, to)), end: timeAt(Math.max(from, to)) });
        }}
        onPointerCancel={() => { drag.current = null; setCursor(undefined); }}
        onBlur={() => setCursor(undefined)} onKeyDown={event => {
          if (event.key === "Escape" && cursor !== undefined) {
            event.stopPropagation();
            setCursor(undefined);
          }
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          const index = cursor === undefined ? -1 : times.indexOf(cursor);
          const next = index === -1 ? (event.key === "ArrowLeft" ? times.length - 1 : 0) :
            Math.max(0, Math.min(times.length - 1, index + (event.key === "ArrowLeft" ? -1 : 1)));
          setCursor(times[next]);
        }}>
        <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
          {ticks.map(tick => <line key={tick} className="orb-observability-gridline" x2={width}
            y1={height * tick / 4} y2={height * tick / 4} />)}
          {threshold !== undefined && <line className="orb-observability-threshold" x2={width} y1={y(threshold)} y2={y(threshold)} />}
          {traces.map(({ segments }, index) => <g key={index} style={{ color: colors[index % colors.length] }}>
            {segments.map((points, segment) => {
              const path = points.map(([time, value]) => `${position(time) * width},${y(value)}`).join(" L");
              const first = position(points[0][0]) * width;
              const last = position(points[points.length - 1][0]) * width;
              return <g key={segment}>
                {fill && points.length > 1 && <path className="orb-observability-fill" d={`M${path} L${last},${height} L${first},${height} Z`} />}
                <path className="orb-observability-trace" d={`M${path}${points.length === 1 ? "h0" : ""}`} />
              </g>;
            })}
          </g>)}
          {offset !== undefined && <line className="orb-observability-cursor" x1={offset * width} x2={offset * width} y2={height} />}
        </svg>
        {threshold !== undefined && <span className="orb-observability-threshold-label"
          style={{ top: `${y(threshold) / height * 100}%` }}>Alert: {display(threshold)}</span>}
        {offset !== undefined && sample && cursor !== undefined && <>
          {sample.map(({ value, color }, index) => <span key={index} className="orb-observability-dot" aria-hidden="true"
            style={{ left: `${offset * 100}%`, top: `${y(value) / height * 100}%`, background: color }} />)}
          <div className="orb-observability-tooltip" aria-hidden="true"
            style={{ left: `${offset * 100}%`, translate: offset > .55 ? "-100%" : undefined }}>
            <strong>{day.format(cursor)}, {clock.format(cursor)}</strong>
            {sample.map(({ label, value, color }, index) => <div key={index}>
              <i style={{ background: color }} />{label}<b>{display(value)}</b>
            </div>)}
          </div>
        </>}
      </div>
      <div className="orb-observability-x-axis" aria-hidden="true">{ticks.map(tick => {
        const time = start + (end - start) * tick / 4;
        const previous = time - (end - start) / 4;
        return <span key={tick}>{tick > 0 && day.format(time) !== day.format(previous) ? day.format(time) : clock.format(time)}</span>;
      })}</div>
    </div>
    <span className="sr-only" role="status">{sample && cursor !== undefined &&
      `${day.format(cursor)}, ${clock.format(cursor)}. ${sample.map(({ label, value }) => `${label}: ${display(value)}`).join(", ")}`}</span>
    <ul className="orb-observability-legend" aria-label="Series">
      {traces.map(({ label, latest }, index) => <li key={index}>
        <i style={{ background: colors[index % colors.length] }} />{label}
        <span className="sr-only">, latest {display(latest)}</span>
      </li>)}
    </ul>
  </>;
}
