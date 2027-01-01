// Renders the A21 backup inventory and passes action intents to its owner.
"use client";

import { Archive, ChevronRight, Clock, HardDrive, Link2, Lock, Pencil, Play, Plus, Server, Trash2 } from "lucide-react";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { Settings, UpdateSettingsInput } from "../../../data/contract";
import "./backups.css";

// Local projections for the backup operations absent from the generated binding.
type DestinationInput = {
  name: string;
  kind: "nfs4" | "smb3" | "usb" | "path";
  source: string;
  external: boolean;
  directory?: string;
  executor_id?: string;
  mount_identity?: string;
  username?: string;
  password?: string;
};
export type BackupDestination = Omit<DestinationInput, "username" | "password" | "mount_identity"> & {
  id: string;
  revision: number;
  etag: string;
  mount_identity: string;
  status?: string;
  available_bytes?: number | null;
  // The list response reports free bytes; total capacity is an owner-supplied observation.
  totalBytes?: number;
  sourceLabel?: string;
};
type SystemBackupPolicy = {
  destination_id: string;
  revision: number;
  public_recipient: string;
  cron_expr: string | null;
  keep_last?: number;
};
export type PolicySummary = {
  policy: SystemBackupPolicy;
  ifMatch: string;
  scheduleLabel?: string;
  nextRun?: { at: string; label: string };
  recoveryKeyLabel?: string;
};
export type BackupRun = {
  id: string;
  kind: "workload" | "db_copy" | "system";
  what: string;
  destination_id?: string | null;
  state: string;
  started_at?: string | null;
  size_bytes?: number | null;
  startedLabel?: string;
};
type DestinationTarget = Pick<BackupDestination, "id" | "revision">;
type BandwidthSettings = Pick<NonNullable<UpdateSettingsInput["backups"]>, "bandwidth_bps">;
export type BackupAction =
  | { kind: "addDestination" | "runSystemBackup" | "copyDatabaseNow" }
  | { kind: "testConnection"; target: DestinationTarget; body: Omit<DestinationInput, "username" | "password"> }
  | { kind: "editDestination" | "removeDestination"; target: DestinationTarget; ifMatch: string }
  | { kind: "editSchedule" | "editSystemSettings"; body: SystemBackupPolicy | null; ifMatch?: string }
  | { kind: "editBandwidth"; body: { backups: BandwidthSettings }; ifMatch?: string }
  | { kind: "viewRun"; runId: string };

type Props = {
  destinations: readonly BackupDestination[];
  systemBackup: PolicySummary | null;
  runs: readonly BackupRun[];
  settings: Pick<Settings, "backups" | "etag">;
  canManage: boolean;
  onAction: (action: BackupAction) => void;
};

const kinds = { nfs4: "NFSv4", smb3: "SMB3", usb: "USB", path: "Path" };
const units = ["B", "KiB", "MiB", "GiB", "TiB"];
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const utc = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short",
  year: "numeric", hour: "2-digit", minute: "2-digit" });

function storageUnit(bytes: number) {
  return units.findLastIndex((_, index) => bytes >= 1024 ** index);
}

function bytesLabel(bytes: number, unit = Math.max(0, storageUnit(bytes))) {
  return `${number.format(bytes / 1024 ** unit)} ${units[unit]}`;
}

function bandwidthLabel(bps?: number) {
  if (bps == null) return "Unavailable";
  if (bps >= 1e9) return `${number.format(bps / 1e9)} Gbit/s`;
  if (bps >= 1e6) return `${number.format(bps / 1e6)} Mbit/s`;
  if (bps >= 1e3) return `${number.format(bps / 1e3)} kbit/s`;
  return `${number.format(bps)} bit/s`;
}

function DestinationUsage({ row }: { row: BackupDestination }) {
  const { totalBytes, available_bytes: available } = row;
  if (available == null) return <>—</>;
  if (!totalBytes || totalBytes < available) return <>{bytesLabel(available)} free</>;
  const used = totalBytes - available;
  const unit = Math.max(0, storageUnit(totalBytes));
  return <div className="a21-usage">
    <span>{number.format(used / 1024 ** unit)} of {bytesLabel(totalBytes, unit)}</span>
    <span className="a21-usage-track" aria-hidden="true">
      <span style={{ width: `${100 * used / totalBytes}%` }} data-full={row.status === "full"} />
    </span>
  </div>;
}

function DestinationActions({ row, onAction }: { row: BackupDestination; onAction: Props["onAction"] }) {
  const { id, revision, etag, name, kind, source, external, directory, executor_id, mount_identity } = row;
  const target = { id, revision };
  return <div className="a21-row-actions">
    <Button aria-label={`Test connection for ${name}`} onClick={() => onAction({
      kind: "testConnection", target, body: { name, kind, source, external, directory, executor_id, mount_identity },
    })}><Link2 />Test connection</Button>
    <Button aria-label={`Edit ${name}`} onClick={() => onAction({ kind: "editDestination", target, ifMatch: etag })}>
      <Pencil />Edit
    </Button>
    <Button className="a21-remove" aria-label={`Remove ${name}`}
      onClick={() => onAction({ kind: "removeDestination", target, ifMatch: etag })}><Trash2 />Remove</Button>
  </div>;
}

function Destinations({ destinations, canManage, onAction }: Pick<Props, "destinations" | "canManage" | "onAction">) {
  return <section className="a21-panel" aria-labelledby="a21-destinations">
    <header className="a21-panel-bar">
      <h2 id="a21-destinations">Backup destinations</h2>
      {canManage && <Button variant="primary" onClick={() => onAction({ kind: "addDestination" })}>
        <Plus />Add destination
      </Button>}
    </header>
    {destinations.length ? <table className="a21-table a21-destinations" role="table" aria-labelledby="a21-destinations">
      <thead role="rowgroup"><tr role="row">
        <th role="columnheader" scope="col">Name</th>
        <th role="columnheader" scope="col">Type</th>
        <th role="columnheader" scope="col">Source</th>
        <th role="columnheader" scope="col">Space used</th>
        <th role="columnheader" scope="col">Status</th>
        {canManage && <th role="columnheader" scope="col"><span className="visually-hidden">Actions</span></th>}
      </tr></thead>
      <tbody role="rowgroup">{destinations.map(row => <tr key={row.id} role="row">
        <th role="rowheader" scope="row"><span className="a21-icon-label">
          {row.kind === "usb" ? <HardDrive aria-hidden="true" /> : <Server aria-hidden="true" />}{row.name}
        </span></th>
        <td role="cell" data-label="Type">{kinds[row.kind]}</td>
        <td role="cell" data-label="Source"><code>{row.sourceLabel ?? row.source}</code></td>
        <td role="cell" data-label="Space used"><DestinationUsage row={row} /></td>
        <td role="cell" data-label="Status">
          {row.status === "full" ? <StatusBadge variant="error">Full</StatusBadge>
            : row.status === "available" ? <StatusBadge variant="success">Available</StatusBadge>
              : <StatusBadge variant="neutral">{row.status ?? "Unknown"}</StatusBadge>}
        </td>
        {canManage && <td role="cell" className="a21-action-cell"><DestinationActions row={row} onAction={onAction} /></td>}
      </tr>)}</tbody>
    </table> : <p className="a21-empty">No backup destinations.</p>}
  </section>;
}

function SystemBackup({ summary, destinationName, canManage, onAction }: {
  summary: PolicySummary | null;
  destinationName?: string;
} & Pick<Props, "canManage" | "onAction">) {
  const policy = summary?.policy;
  const nextRun = summary?.nextRun;
  const keepLast = policy?.keep_last;
  return <section className="a21-panel a21-system" aria-labelledby="a21-system">
    <header className="a21-panel-bar">
      <h2 id="a21-system" className="a21-icon-label"><Lock aria-hidden="true" />System backup</h2>
      {canManage && <Button aria-disabled={!policy} onClick={() => onAction({ kind: "runSystemBackup" })}>
        <Play />Run now
      </Button>}
    </header>
    <p>Encrypted cluster state and configuration. Orb disks are separate.</p>
    {policy ? <dl>
      <dt>Destination</dt><dd>{destinationName ?? "Unavailable"}</dd>
      <dt>Schedule</dt><dd><strong>{policy.cron_expr ? summary.scheduleLabel ?? `${policy.cron_expr} (UTC)` : "Manual only"}</strong></dd>
      <dt>Next run</dt><dd>{policy.cron_expr && nextRun ? <time dateTime={nextRun.at}>{nextRun.label}</time> : "—"}</dd>
      <dt>Retention</dt><dd>{keepLast == null ? "—" : `Last ${keepLast} verified ${keepLast === 1 ? "backup" : "backups"}`}</dd>
      <dt>Recovery key</dt><dd>{summary.recoveryKeyLabel ?? "Public key"}</dd>
    </dl> : <div className="a21-empty">No system backup policy configured.</div>}
    {canManage && <footer className="a21-panel-bar">
      <Button aria-disabled={!policy} onClick={() => onAction({
        kind: "editSchedule", body: policy ?? null, ifMatch: summary?.ifMatch,
      })}><Clock />Edit schedule</Button>
      <Button onClick={() => onAction({
        kind: "editSystemSettings", body: policy ?? null, ifMatch: summary?.ifMatch,
      })}><Pencil />Edit settings</Button>
    </footer>}
  </section>;
}

function RecentRuns({ runs, destinations, canManage, onAction }: Omit<Props, "systemBackup" | "settings">) {
  return <section className="a21-panel a21-runs" aria-labelledby="a21-runs">
    <header className="a21-panel-bar">
      <h2 id="a21-runs">Recent runs</h2><span>All times in UTC</span>
    </header>
    {runs.length ? <table className="a21-table" role="table" aria-labelledby="a21-runs">
      <thead role="rowgroup"><tr role="row">
        <th role="columnheader" scope="col">Backup</th>
        <th role="columnheader" scope="col">Destination</th>
        <th role="columnheader" scope="col">Started</th>
        <th role="columnheader" scope="col">Size</th>
        <th role="columnheader" scope="col">Status</th>
      </tr></thead>
      <tbody role="rowgroup">{runs.map(run => <tr role="row" key={run.id}>
        <th role="rowheader" scope="row"><Button className="a21-run-link"
          onClick={() => onAction({ kind: "viewRun", runId: run.id })}>{run.what}</Button></th>
        <td role="cell" data-label="Destination">{destinations.find(row => row.id === run.destination_id)?.name ?? "—"}</td>
        <td role="cell" data-label="Started">{run.started_at
          ? <time dateTime={run.started_at}>{run.startedLabel ?? utc.format(new Date(run.started_at))}</time> : "—"}</td>
        <td role="cell" data-label="Size">{run.size_bytes != null ? bytesLabel(run.size_bytes) : "—"}</td>
        <td role="cell" data-label="Status">{run.state === "failed" ? <StatusBadge variant="error">Failed</StatusBadge>
          : run.state === "succeeded" ? <StatusBadge variant="success">Done</StatusBadge>
            : <StatusBadge variant="neutral">{run.state}</StatusBadge>}</td>
      </tr>)}</tbody>
    </table> : <p className="a21-empty">No recent runs.</p>}
    <footer className="a21-panel-bar">
      <span>{runs.length} recent {runs.length === 1 ? "run" : "runs"}</span>
      {canManage && <Button onClick={() => onAction({ kind: "copyDatabaseNow" })}>Copy database now</Button>}
    </footer>
  </section>;
}

export function BackupsView({ destinations, systemBackup, runs, settings, canManage, onAction }: Props) {
  const bandwidth = settings.backups?.bandwidth_bps;
  const policy = systemBackup?.policy;
  const destination = destinations.find(row => row.id === policy?.destination_id && row.revision === policy.revision);
  return <RouteShell className="a21" scope="public">
    <nav className="a21-breadcrumb" aria-label="Breadcrumb">
      <a href="/admin/overview/">Cluster</a><ChevronRight aria-hidden="true" /><span aria-current="page">Backups</span>
    </nav>
    <h1 className="a21-icon-label"><Archive aria-hidden="true" />Backups</h1>
    <p className="a21-intro">Manage backup destinations, protect cluster settings and review recent runs.</p>
    <Destinations destinations={destinations} canManage={canManage} onAction={onAction} />
    <div className="a21-middle">
      <SystemBackup summary={systemBackup} destinationName={destination?.name} canManage={canManage} onAction={onAction} />
      <RecentRuns runs={runs} destinations={destinations} canManage={canManage} onAction={onAction} />
    </div>
    <section className="a21-panel a21-bandwidth a21-panel-bar" aria-labelledby="a21-bandwidth">
      <div>
        <h2 id="a21-bandwidth">Bandwidth limit</h2>
        <p>Shared across all running backups.</p>
      </div>
      <strong>{bandwidthLabel(bandwidth)}</strong>
      {canManage && <Button aria-label="Edit bandwidth limit" onClick={() => onAction({
        kind: "editBandwidth", body: { backups: { bandwidth_bps: bandwidth } }, ifMatch: settings.etag,
      })}><Pencil />Edit</Button>}
    </section>
  </RouteShell>;
}
