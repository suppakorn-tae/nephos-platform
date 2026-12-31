// Renders the C30 controls and last-known information inside Orb details.
"use client";

import { ChevronDown, RotateCw, Square, TriangleAlert } from "lucide-react";
import { useId } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import type { Problem, Ref } from "../../../data/contract";
import type { GetOrbDetails } from "./orb-details";
import { OrbMoreMenu } from "./orb-more-menu";
import "./orb-unknown.css";

// Display projection of getOrb's backup_policy.
export type OrbUnknownBackupPolicy =
  | { mode: "interval"; every_n: number; unit: "day" | "week" | "month" }
  | { mode: "cron"; cron_expr: string };

// Display projection of listBackups. The owner supplies the latest runs for the Orb.
type BackupRun = {
  project_id: string;
  workload?: Ref | null;
  state: "queued" | "running" | "succeeded" | "failed";
  finished_at?: string | null;
};

export type OrbUnknownRead = {
  backups?: { items: readonly BackupRun[] } | { problem: Problem };
  // Pass confirmed observations when available. getOrb timestamps do not establish these events.
  lastSeenRunningAt?: string;
  nodeUnreachableAt?: string;
  markedUnknownAt?: string;
  onOpenNodeStatus?: (target: { project: string; nodeId: string }) => void;
};

const dateTime = new Intl.DateTimeFormat(undefined, {
  month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function knownTime(value?: string | null) {
  return value && Number.isFinite(Date.parse(value)) ? value : undefined;
}

function Time({ value }: { value: string }) {
  return <time dateTime={value}>{dateTime.format(new Date(value))}</time>;
}

function scheduleLabel(policy?: OrbUnknownBackupPolicy | null) {
  if (policy === null) return "Off";
  if (!policy) return "Schedule unavailable";
  if (policy.mode === "cron") return `Cron: ${policy.cron_expr} (UTC)`;
  return `Every ${policy.every_n} ${policy.unit}${policy.every_n === 1 ? "" : "s"}`;
}

export function OrbUnknownActions({ orb, onCopyId }: { orb: Ref; onCopyId?: () => void }) {
  return <div className="orb-details-actions orb-unknown-actions">
    <Button disabled>Connect <ChevronDown size={14} aria-hidden="true" /></Button>
    <Button disabled><Square size={14} aria-hidden="true" />Stop</Button>
    <Button disabled><RotateCw size={14} aria-hidden="true" />Restart</Button>
    <OrbMoreMenu orb={orb} allowedActions={onCopyId ? ["copy-id"] : []}
      onAction={action => { if (action === "copy-id") onCopyId?.(); }} />
  </div>;
}

export function OrbUnknownOverview({ orb, read }: { orb: GetOrbDetails; read: OrbUnknownRead }) {
  const id = useId();
  const node = orb.home_node;
  const openNodeStatus = read.onOpenNodeStatus;
  const lastSeen = knownTime(read.lastSeenRunningAt);
  const runs = read.backups && "items" in read.backups ? read.backups.items : [];
  const problem = read.backups && "problem" in read.backups ? read.backups.problem : undefined;
  let lastBackup: string | undefined;
  for (const run of runs) {
    if (run.project_id !== orb.project_id || run.workload?.id !== orb.id || run.state !== "succeeded") continue;
    const finished = knownTime(run.finished_at);
    if (finished && (!lastBackup || Date.parse(finished) > Date.parse(lastBackup))) lastBackup = finished;
  }
  const events = [
    { at: knownTime(read.nodeUnreachableAt), description: `${node.name} stopped answering` },
    { at: knownTime(read.markedUnknownAt), description: `${orb.name} marked Unknown` },
    { at: lastBackup, description: `Backup of ${orb.name} finished` },
  ].filter((event): event is { at: string; description: string } => event.at !== undefined)
    .sort((first, second) => Date.parse(second.at) - Date.parse(first.at));

  return <>
    <Alert tone="warning" className="feedback-alert orb-unknown-notice" action={openNodeStatus &&
      <Button className="orb-details-link" onClick={() => openNodeStatus({ project: orb.project_id, nodeId: node.id })}>
        Node status
      </Button>}>
      <TriangleAlert size={14} aria-hidden="true" />
      <p><strong>Nephos can’t reach {node.name}.</strong>{" "}
        {orb.name} may still be running. Actions return when {node.name} answers.</p>
    </Alert>
    <div className="orb-unknown-panels">
      <section className="orb-details-panel" aria-labelledby={`${id}-last-known`}>
        <h2 id={`${id}-last-known`}>Last known</h2>
        <dl>
          <dt>Last seen running</dt><dd>{lastSeen ? <Time value={lastSeen} /> : "Unavailable"}</dd>
          <dt>Node</dt><dd>{node.name} · not answering</dd>
          <dt>Private IP</dt><dd>{orb.interface?.private_ip ? <code>{orb.interface.private_ip}</code> : "Unavailable"}</dd>
          <dt>Backups</dt><dd>{scheduleLabel(orb.backup_policy)}
            {lastBackup && <> · last <Time value={lastBackup} /></>}
            {problem && <> · Backup history unavailable{problem.request_id && <> · Request ID <code>{problem.request_id}</code></>}</>}
          </dd>
        </dl>
      </section>
      <section className="orb-details-panel" aria-labelledby={`${id}-activity`}>
        <h2 id={`${id}-activity`}>Activity</h2>
        {events.length ? <ul role="list">{events.map(({ at, description }) =>
          <li key={description}><span>{description}</span><Time value={at} /></li>)}</ul>
          : <p className="orb-details-note">No activity timestamps available.</p>}
      </section>
    </div>
  </>;
}
