// S3 renders the owner's getVolume state and hands tab, action and exit intents back to the owner.
"use client";

import "./volume-details.css";
import { useId, type ReactNode } from "react";
import { Camera, ChevronDown, Info, Pencil } from "lucide-react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { Problem, Ref } from "../../../data/contract";

export type VolumeScope = { project: string; volume: string };

// Replace this local projection shared by getVolume and listVolumes when the web bindings include Volume.
export type VolumeRead = Ref & {
  project_id: string;
  kind: "root" | "data";
  state: "creating" | "ready" | "lost" | "deleting" | "unknown";
  attachment: "in_use" | "detached";
  size_gib: number;
  used_bytes?: number | null;
  attached_to?: Ref | null;
  device_name?: string | null;
  node: Ref;
  pool: Ref;
  delete_with_workload?: boolean;
  created_by?: Ref | null;
  created_at: string;
  etag?: string;
};

// The owner supplies the backup summary of the attached Orb; S3 has no policy read of its own.
export type VolumeBackupPolicy = { workload: Ref; enabled: boolean };

// Replace this local projection of queryMetrics when the web bindings include MetricResult.
// The read is deferred to v0.6.0, so the panel stays explicit until the owner supplies one.
export type VolumeThroughputRead = {
  start: string;
  end: string;
  result: {
    metric: { unit: string };
    alignment_period_s: number;
    series: readonly {
      labels: Readonly<Record<string, string>>;
      points: readonly (readonly number[])[];
    }[];
  };
};

export type VolumeTab = "Details" | "Snapshots" | "Observability" | "Activity";
const volumeTabs: readonly VolumeTab[] = ["Details", "Snapshots", "Observability", "Activity"];
type OtherVolumeTab = Exclude<VolumeTab, "Details">;

// Action intents. The owner owns the calls and the access checks per action: detach opens the
// S13 review (detachVolume), grow the S5 draft (growVolume), takeSnapshot the S14 draft
// (createSnapshot, deferred to v0.5.0) and edit the S11 editor (updateVolume).
export type VolumeDetailsActions = {
  tabs?: Partial<Record<VolumeTab, (target: VolumeScope) => void>>;
  detach?: (target: VolumeScope) => void;
  grow?: (target: VolumeScope) => void;
  takeSnapshot?: (target: VolumeScope) => void;
  edit?: (target: VolumeScope) => void;
  openOrb?: (target: VolumeScope, orb: Ref) => void;
};

export type VolumeDetailsProps = {
  target: VolumeScope;
  projectName: string;
  /** The selected tab comes from the owner's route state; Back restores the previous tab. */
  tab: VolumeTab;
  state: {
    volume: VolumeRead;
    backupPolicy?: VolumeBackupPolicy | null;
    throughput?: VolumeThroughputRead;
  } | { problem: Problem };
  /** Supply only actions authorized for the current role and lifecycle. */
  actions?: VolumeDetailsActions;
  /** The owner supplies the scoped view of another screen while its tab is selected. */
  views?: Partial<Record<OtherVolumeTab, ReactNode>>;
  onBackToVolumes: (target: VolumeScope) => void;
};

const gib = 1024 ** 3;
const dayMs = 86_400_000;
const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const tickDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const tickClock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });

function statusBadge(volume: VolumeRead) {
  switch (volume.state) {
    case "ready":
      return <StatusBadge variant="success">{volume.attachment === "in_use" ? "In use" : "Available"}</StatusBadge>;
    case "unknown": return <StatusBadge variant="warning">Unknown</StatusBadge>;
    case "lost": return <StatusBadge variant="error">Lost</StatusBadge>;
    case "creating": return <StatusBadge>Creating</StatusBadge>;
    case "deleting": return <StatusBadge>Deleting</StatusBadge>;
  }
}

function usedBytes(volume: VolumeRead) {
  if (volume.used_bytes == null) return "—";
  const percent = Math.round(volume.used_bytes / (volume.size_gib * gib) * 100);
  return `${Math.round(volume.used_bytes / gib)} GiB (${percent}%)`;
}

function backups(volume: VolumeRead, policy?: VolumeBackupPolicy | null) {
  if (volume.attachment !== "in_use") return "—";
  if (!policy) return "Unavailable";
  return `Through ${policy.workload.name} · ${policy.enabled ? "on" : "off"}`;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>;
}

function ThroughputPanel({ read }: { read?: VolumeThroughputRead }) {
  const id = useId();
  const start = read ? Date.parse(read.start) : Number.NaN;
  const end = read ? Date.parse(read.end) : Number.NaN;
  const unit = read?.result.metric.unit;
  const period = (read?.result.alignment_period_s ?? 0) * 1000;
  const series = (read?.result.series ?? [])
    .map(series => ({
      name: Object.values(series.labels).join(" · ") || "volume",
      points: series.points
        .filter(([time, value]) => time >= start && time <= end && Number.isFinite(value))
        .sort(([a], [b]) => a - b),
    }))
    .filter(series => series.points.length);
  const range = end - start;
  const days = range / dayMs;
  const rangeLabel = days === 1 ? "Last 1 day" : days > 1
    ? `Last ${Number(days.toFixed(1))} days`
    : `Last ${Number((range / 3_600_000).toFixed(1))} hours`;
  const max = Math.max(1, ...series.flatMap(({ points }) => points.map(([, value]) => value)));
  const stepSize = 10 ** Math.floor(Math.log10(max / 4));
  const ceiling = Math.ceil(max / (4 * stepSize)) * 4 * stepSize;
  const ticks = [1, .75, .5, .25, 0];

  return <section className="volume-details-panel" aria-labelledby={id}>
    <h2 id={id}>Disk throughput</h2>
    {!read || !(range > 0)
      ? <p className="volume-details-note">{read ? "No samples in this range." : "Metrics unavailable."}</p>
      : <>
      <p className="volume-details-note">{rangeLabel} · {unit}</p>
      <div className="volume-details-chart" role="img"
        aria-label={series.map(({ name, points }) => `${name}, latest sample ${points.at(-1)?.[1]} ${unit}`).join("; ")}>
        <div className="volume-details-scale" aria-hidden="true">{ticks.map(tick =>
          <span key={tick}>{Number((tick * ceiling).toFixed(2))}</span>)}</div>
        <div className="volume-details-graph">
          <svg viewBox="0 0 400 128" preserveAspectRatio="none" aria-hidden="true">
            {ticks.map(tick => <line key={tick} x1="0" x2="400" y1={128 * (1 - tick)} y2={128 * (1 - tick)} />)}
            {series.map(({ points }, index) => {
              const path = points.map(([time, value], i) => {
                const gap = i === 0 || time - points[i - 1][0] > period;
                return `${gap ? "M" : "L"}${(time - start) / range * 400},${128 * (1 - value / ceiling)}`;
              }).join(" ");
              return <g key={index} style={{ color: `var(--series-${index % 6 + 1})` }}>
                <path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
                {points.map(([time, value], i) => {
                  if ((i > 0 && time - points[i - 1][0] <= period) ||
                      (i + 1 < points.length && points[i + 1][0] - time <= period)) return null;
                  return <circle key={i} cx={(time - start) / range * 400} cy={128 * (1 - value / ceiling)} r="2" fill="currentColor" />;
                })}
              </g>;
            })}
          </svg>
          <div className="volume-details-times" aria-hidden="true">
            {[0, .25, .5, .75, 1].map(offset => {
              const time = start + range * offset;
              const formatter = days > 1 || time % dayMs === 0 ? tickDate : tickClock;
              return <span key={offset}>{formatter.format(time)}</span>;
            })}
          </div>
        </div>
      </div>
      <ul className="volume-details-legend" role="list">{series.map(({ name }, index) =>
        <li key={index}><span style={{ background: `var(--series-${index % 6 + 1})` }} aria-hidden="true" />{name}</li>)}</ul>
    </>}
  </section>;
}

export function VolumeDetails({ target, projectName, tab, state, actions, views, onBackToVolumes }: VolumeDetailsProps) {
  const id = useId();
  const ready = "volume" in state ? state : undefined;
  const problem = "problem" in state ? state.problem : undefined;
  const volume = ready?.volume;
  const attached = volume?.attachment === "in_use" ? volume.attached_to : undefined;
  const detachable = volume?.kind === "data" && volume.attachment === "in_use";
  const growable = volume?.state === "ready";
  const device = volume?.device_name ? ` · ${volume.device_name}` : "";

  return <section className="volume-details" aria-labelledby={`${id}-title`}>
    <nav className="volume-details-path" aria-label="Breadcrumb">
      <span>{projectName}</span><span aria-hidden="true">›</span>
      <span>Volume</span><span aria-hidden="true">›</span>
      <Button className="volume-details-link" onClick={() => onBackToVolumes(target)}>Volumes</Button>
      {volume && <><span aria-hidden="true">›</span><span aria-current="page">{volume.name}</span></>}
    </nav>
    {problem ? <Alert tone="error">
      <p>{problem.status === 403 ? "You no longer have access to this volume." : "Volume details could not be loaded."}</p>
      {problem.request_id && <p>Request ID <code>{problem.request_id}</code></p>}
    </Alert> : volume && ready ? <>
      <header className="volume-details-header">
        <div className="volume-details-identity">
          <h1 id={`${id}-title`}>{volume.name}</h1>
          {statusBadge(volume)}
        </div>
        <div className="volume-details-actions">
          {detachable && <Button aria-disabled={!actions?.detach} onClick={() => actions?.detach?.(target)}>Detach</Button>}
          {growable && <Button aria-disabled={!actions?.grow} onClick={() => actions?.grow?.(target)}>Grow</Button>}
          <Button aria-disabled={!actions?.takeSnapshot} onClick={() => actions?.takeSnapshot?.(target)}>
            <Camera size={14} aria-hidden="true" />Take snapshot
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button aria-label={`More actions for ${volume.name}`}>More <ChevronDown size={14} aria-hidden="true" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem disabled={!actions?.edit} onSelect={() => actions?.edit?.(target)}>
                <Pencil aria-hidden="true" />Edit volume
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <nav className="volume-details-tabs" aria-label="Volume views">
        {volumeTabs.map(name => name === tab
          ? <span key={name} aria-current="page">{name}</span>
          : <Button key={name} className="volume-details-link" disabled={!actions?.tabs?.[name]}
              onClick={() => actions?.tabs?.[name]?.(target)}>{name}</Button>)}
      </nav>
      {tab === "Details" ? <>
        <div className="volume-details-panels">
          <section className="volume-details-panel" aria-labelledby={`${id}-details`}>
            <h2 id={`${id}-details`}>Details</h2>
            <dl>
              <Field label="Size">{volume.size_gib} GiB</Field>
              <Field label="Used">{usedBytes(volume)}</Field>
              <Field label="Attached to">{attached
                ? <Button className="volume-details-link" aria-disabled={!actions?.openOrb}
                    onClick={() => actions?.openOrb?.(target, attached)}>{attached.name}{device}</Button>
                : "—"}</Field>
              <Field label="Node">{volume.node.name}</Field>
              <Field label="Pool">{volume.pool.name}</Field>
              <Field label="Created"><time dateTime={volume.created_at}>{date.format(new Date(volume.created_at))}</time>
                {volume.created_by && ` by ${volume.created_by.name}`}</Field>
              <Field label="Delete with Orb">{volume.delete_with_workload ? "Yes" : "No"}</Field>
              <Field label="Backups">{backups(volume, ready.backupPolicy)}</Field>
              <Field label="ID"><code>{volume.id}</code></Field>
            </dl>
          </section>
          <ThroughputPanel read={ready.throughput} />
        </div>
        <p className="volume-details-banner">
          <Info size={14} aria-hidden="true" />
          <span>
            <strong>{volume.name} lives on {volume.node.name}.</strong> It can only attach to Orbs on {volume.node.name}.
            {attached && ` Moving ${attached.name} moves this volume with it.`}
          </span>
        </p>
      </> : views?.[tab]}
    </> : null}
  </section>;
}
