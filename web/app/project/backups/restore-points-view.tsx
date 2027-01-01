// S10 renders the owner's restore points and hands restore and delete intents back to the owner.
"use client";

import "./restore.css";
import { useId, type Ref as ReactRef } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, RotateCw, Search, Trash2, X } from "lucide-react";
import { RouteShell } from "../../../components/route-shell";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { NoPermission } from "../../../components/feedback/no-permission";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { Select, SelectItem } from "../../../components/ui/select";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { Page, Ref } from "../../../data/contract";

// The generated bindings do not yet include the backups family (listBackups, getBackup,
// deleteBackup and restoreBackup in api/nephos-api.yaml). These are the S10 projections
// of the Backup, BackupFile and BackupList schemas; the owner handles reads and writes.
export type RestorePointFile = {
  kind: "root" | "data";
  source_volume_id: string;
  source_size_bytes: number;
  size_bytes: number;
  volume?: Ref | null;
};
export type RestorePoint = {
  id: string;
  state: "queued" | "running" | "succeeded" | "failed";
  workload?: Ref | null;
  started_at?: string | null;
  finished_at?: string | null;
  error?: string | null;
  files: readonly RestorePointFile[];
  manifest_verified: boolean;
  size_bytes: number;
};
export type RestorePointList = Page & { items: readonly RestorePoint[] };
export type RestoreNode = Ref & { note?: string };

type Scope = { projectId: string };
type RestoreAction = Scope & (
  | { kind: "exit" | "refresh" }
  | { kind: "openBackups" }
  | { kind: "openOrb"; orbId: string }
  | { kind: "restore"; backupId: string }
  | { kind: "reviewDelete"; backupId: string }
);
type Query = {
  q: string;
  orb: string;
  since: "" | "30d";
  order_by: "orb" | "orb desc";
  page_size: number;
};
type Ready = {
  kind: "ready";
  result: RestorePointList;
  query: Query;
  orbs: readonly Ref[];
  /** Owner reference for the "Today" label in the Taken column. */
  now: string;
  pageNumber: number;
  offset: number;
  previousPageToken?: string;
  allowedActions: (row: RestorePoint) => readonly ("restore" | "deleteBackup")[];
  onQueryChange: (query: Query) => void;
  onPage: (token: string) => void;
};
type State = Ready | { kind: "loading" } | { kind: "denied"; instruction: string }
  | { kind: "error"; instruction: string; requestId?: string };
type Props = Scope & {
  projectName: string;
  state: State;
  onAction: (action: RestoreAction) => void;
  headingRef?: ReactRef<HTMLHeadingElement>;
};

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Formats a Backup timestamp like the design: "Today, 03:12" or "17 Dec, 03:10" in UTC. */
export function restoreTakenLabel(value: string | null | undefined, now: string) {
  if (!value) return "—";
  const taken = new Date(value);
  if (Number.isNaN(taken.getTime())) return "—";
  const time = value.slice(11, 16);
  if (value.slice(0, 10) === now.slice(0, 10)) return `Today, ${time}`;
  return `${taken.getUTCDate()} ${months[taken.getUTCMonth()]}, ${time}`;
}

function formatGiB(bytes: number) {
  return `${Math.round((bytes / 1024 ** 3) * 10) / 10} GiB`;
}

function PointStatus({ row }: { row: RestorePoint }) {
  switch (row.state) {
    case "succeeded": return <StatusBadge variant="success">Finished</StatusBadge>;
    case "failed": return <StatusBadge variant="error">Failed</StatusBadge>;
    case "running": return <StatusBadge variant="info">Running</StatusBadge>;
    case "queued": return <StatusBadge>Queued</StatusBadge>;
  }
}

export function RestorePointsView({ projectId, projectName, state, onAction, headingRef }: Props) {
  const headingId = useId();
  const pageSizeId = useId();
  const exit = () => onAction({ kind: "exit", projectId });
  const refresh = () => onAction({ kind: "refresh", projectId });
  const access = state.kind === "denied"
    ? { ...state, exit: { label: "Back to project", onExit: exit } }
    : { kind: "allowed" } as const;

  return <RouteShell scope="public" className="s10">
    <nav aria-label="Breadcrumb">
      <Button className="s10-plain s10-link" onClick={exit}>{projectName}</Button>
      <span aria-hidden="true">›</span>
      <Button className="s10-plain s10-link" onClick={() => onAction({ kind: "openBackups", projectId })}>Backup</Button>
      <span aria-hidden="true">›</span><span aria-current="page">Restore points</span>
    </nav>
    <h1 ref={headingRef} tabIndex={-1}>
      <span className="services-menu-icon" data-service="backups" aria-hidden="true" />Restore points
    </h1>
    <NoPermission access={access}>
      <p className="s10-intro">Every finished backup. Restore to a new Orb or over the old disks.</p>
      <section className="s10-panel" aria-labelledby={headingId} aria-busy={state.kind === "loading"}>
        <header>
          <h2 id={headingId}>Restore points {state.kind === "ready" && <span>({state.result.total_size})</span>}</h2>
        </header>
        {state.kind === "loading" && <Skeleton label="Loading restore points…" />}
        {state.kind === "error" && <ErrorState title="Couldn’t load restore points" instruction={state.instruction}
          requestId={state.requestId} action={<Button autoFocus onClick={refresh}>Retry</Button>} />}
        {state.kind === "ready" && <>
          <div className="s10-tools">
            <div className="s10-search">
              <Search size={16} aria-hidden="true" />
              <Input className="form-field-control" type="search" aria-label="Filter by Orb"
                placeholder="Filter by Orb" maxLength={128} value={state.query.q}
                onChange={event => state.onQueryChange({ ...state.query, q: event.target.value })} />
            </div>
            <Select aria-label="Orb" value={state.query.orb}
              onValueChange={orb => state.onQueryChange({ ...state.query, orb })}>
              <SelectItem value="">Orb</SelectItem>
              {state.orbs.map(orb => <SelectItem key={orb.id} value={orb.id}>{orb.name}</SelectItem>)}
            </Select>
            {state.query.since === "30d" && <Button className="s10-plain s10-chip"
              aria-label="Remove filter Last 30 days"
              onClick={() => state.onQueryChange({ ...state.query, since: "" })}>
              Last 30 days <X size={14} aria-hidden="true" />
            </Button>}
            {(state.query.q || state.query.orb || state.query.since) && <Button className="s10-plain s10-link"
              onClick={() => state.onQueryChange({ ...state.query, q: "", orb: "", since: "" })}>Clear filters</Button>}
          </div>
          {state.result.items.length > 0
            ? <RestorePointTable state={state} projectId={projectId} onAction={onAction} headingId={headingId} />
            : <EmptyState message={state.query.q || state.query.orb || state.query.since
                ? "No restore points match your filters." : "No restore points yet."}
              action={(state.query.q || state.query.orb || state.query.since) && <Button onClick={() => {
                state.onQueryChange({ ...state.query, q: "", orb: "", since: "" });
              }}>Clear filters</Button>} />}
          <footer>
            <div className="s10-page-size">
              <Label htmlFor={pageSizeId}>Rows per page</Label>
              <Select id={pageSizeId} value={state.query.page_size}
                onValueChange={value => state.onQueryChange({ ...state.query, page_size: Number(value) })}>
                {[10, 25, 50, 100].map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
              </Select>
            </div>
            <div className="s10-pages" role="group" aria-label="Restore point pages">
              <span>{state.result.items.length ? `${state.offset + 1}–${state.offset + state.result.items.length}` : "0"} of {state.result.total_size}</span>
              <Button className="s10-plain s10-icon" aria-label="Previous page" aria-disabled={state.previousPageToken === undefined}
                onClick={() => { if (state.previousPageToken !== undefined) state.onPage(state.previousPageToken); }}>
                <ChevronLeft size={16} aria-hidden="true" />
              </Button>
              <span className="s10-page" aria-current="page" aria-label={`Page ${state.pageNumber}`}>{state.pageNumber}</span>
              <Button className="s10-plain s10-icon" aria-label="Next page" aria-disabled={!state.result.next_page_token}
                onClick={() => { if (state.result.next_page_token) state.onPage(state.result.next_page_token); }}>
                <ChevronRight size={16} aria-hidden="true" />
              </Button>
            </div>
          </footer>
        </>}
      </section>
    </NoPermission>
  </RouteShell>;
}

function RestorePointTable({ state, projectId, onAction, headingId }: {
  state: Ready; projectId: string; onAction: Props["onAction"]; headingId: string;
}) {
  const { query, onQueryChange } = state;
  const descending = query.order_by === "orb desc";

  return <table role="table" aria-labelledby={headingId}>
    <thead role="rowgroup"><tr role="row">
      <th role="columnheader" scope="col" aria-sort={descending ? "descending" : "ascending"}>
        <Button className="s10-plain" onClick={() => onQueryChange({ ...query, order_by: descending ? "orb" : "orb desc" })}>
          Orb {descending ? <ArrowDown size={12} aria-hidden="true" /> : <ArrowUp size={12} aria-hidden="true" />}
        </Button>
      </th>
      <th role="columnheader" scope="col">Taken</th>
      <th role="columnheader" scope="col">Disks</th>
      <th role="columnheader" scope="col">Size</th>
      <th role="columnheader" scope="col">Status</th>
      <th role="columnheader" scope="col" aria-label="Actions" />
    </tr></thead>
    <tbody role="rowgroup">{state.result.items.map(row => {
      const allowed = state.allowedActions(row);
      const taken = restoreTakenLabel(row.finished_at ?? row.started_at, state.now);
      const disks = row.files.map(file => file.volume?.name).filter(Boolean).join(", ");
      return <tr role="row" key={row.id}>
        <th role="rowheader" scope="row" className="s10-name">
          {row.workload
            ? <Button className="s10-plain s10-link" onClick={() => onAction({ kind: "openOrb", projectId, orbId: row.workload!.id })}>
              {row.workload.name}
            </Button>
            : "—"}
        </th>
        <td role="cell" data-column="taken" data-label="Taken">{taken}</td>
        <td role="cell" data-column="disks" data-label="Disks">{disks || "—"}</td>
        <td role="cell" data-column="size" data-label="Size">{formatGiB(row.size_bytes)}</td>
        <td role="cell" data-column="status" data-label="Status"><PointStatus row={row} /></td>
        <td role="cell" className="s10-row-actions"><div>
          <Button className="s10-plain" aria-label={`Restore ${row.workload?.name ?? row.id} from ${taken}`}
            disabled={!allowed.includes("restore")}
            onClick={() => onAction({ kind: "restore", projectId, backupId: row.id })}>
            <RotateCw size={14} aria-hidden="true" /> Restore
          </Button>
          <Button className="s10-plain s10-delete" aria-label={`Delete restore point ${row.id}`}
            disabled={!allowed.includes("deleteBackup")}
            onClick={() => onAction({ kind: "reviewDelete", projectId, backupId: row.id })}>
            <Trash2 size={14} aria-hidden="true" /> Delete
          </Button>
        </div></td>
      </tr>;
    })}</tbody>
  </table>;
}
