// S8 renders the project owner's scoped backup policy list and emits navigation intents.
"use client";

import { useId, useRef, type Ref } from "react";
import {
  ArchiveRestore, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, MoreVertical,
  Pencil, Play, Power, RefreshCw, Search,
} from "lucide-react";
import { ErrorState, EmptyState, Skeleton } from "../../../components/feedback/read-state";
import { NoPermission } from "../../../components/feedback/no-permission";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { Select, SelectItem } from "../../../components/ui/select";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { Page } from "../../../data/contract";
import type { BackupPolicyEnabled, BackupPolicyState, BackupSchedule } from "../orbs/turn-off-backups";
import "./backup-policies.css";

// The list API returns enabled policies. The owner can also supply off rows from
// getBackupPolicy, and retained restore-point access independently of scheduling.
type EnabledPolicy = BackupSchedule & Pick<BackupPolicyEnabled,
  "workload" | "enabled" | "etag" | "enabled_at" | "next_run_at" | "keep_last"> & {
  last_backup?: (Omit<NonNullable<BackupPolicyEnabled["last_backup"]>, "finished_at" | "error"> & {
    finished_at?: string | null;
    error?: string | null;
  }) | null;
  size_bytes?: number;
};
export type BackupPolicyRow = (EnabledPolicy | Extract<BackupPolicyState, { enabled: false }>) & {
  lastRunMinutes?: number;
};

const columns = { policy: "Policy", last: "Last backup", next: "Next", kept: "Kept", size: "Size on NAS" } as const;
type Column = keyof typeof columns;
const columnKeys = Object.keys(columns) as Column[];
const pageSizes = [10, 25, 50, 100];

type RowAction = "openOrb" | "editSchedule" | "turnOn" | "runNow" | "restorePoints" | "reviewDisable";
type Action = { projectId: string } & (
  | { kind: "exit" | "refresh" }
  | { kind: RowAction; orbId: string }
  | { kind: "openBackup"; orbId: string; backupId: string }
);
type Query = {
  q: string;
  policy: "" | "enabled" | "disabled";
  order_by: "orb" | "orb desc";
  page_size: number;
};
type Ready = {
  kind: "ready";
  result: Page & { items: readonly BackupPolicyRow[] };
  query: Query;
  now: string;
  pageNumber: number;
  offset: number;
  previousPageToken?: string;
  selectedOrbId?: string;
  hiddenColumns: readonly Column[];
  allowedActions: (row: BackupPolicyRow) => readonly (RowAction | "openBackup")[];
  onQueryChange: (query: Query) => void;
  onPage: (token: string) => void;
  onColumnChange: (column: Column, visible: boolean) => void;
};
type State = Ready | { kind: "loading" } | { kind: "denied"; instruction: string }
  | { kind: "error"; instruction: string; requestId?: string };

export type BackupPoliciesViewProps = {
  projectId: string;
  projectName: string;
  state: State;
  onAction: (action: Action) => void;
  headingRef?: Ref<HTMLHeadingElement>;
};

const calendar = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
function backupTime(value: string, now: string) {
  const date = new Date(value);
  const today = new Date(now);
  if (Number.isNaN(date.getTime())) return "—";
  const day = date.toISOString().slice(0, 10);
  if (Number.isNaN(today.getTime())) return `${calendar.format(date)}, ${clock.format(date)}`;
  const tomorrow = new Date(today.getTime() + 86_400_000);
  const label = day === today.toISOString().slice(0, 10) ? "Today"
    : day === tomorrow.toISOString().slice(0, 10) ? "Tomorrow" : calendar.format(date);
  return `${label}, ${clock.format(date)}`;
}

function policyLabel(row: BackupPolicyRow) {
  if (!row.enabled) return "Off";
  if (row.mode === "cron") return `Cron ${row.cron_expr}`;
  return `Every ${row.every_n} ${row.unit}${row.every_n === 1 ? "" : "s"}`;
}

function LastBackup({ row, now, open }: { row: BackupPolicyRow; now: string; open?: (backupId: string) => void }) {
  const backup = row.enabled ? row.last_backup : undefined;
  if (!backup) return <>—</>;
  const label = backup.finished_at ? backupTime(backup.finished_at, now) : undefined;
  const status = backup.state === "failed" ? (backup.error ? `Failed: ${backup.error}` : "Failed")
    : backup.state === "succeeded" ? (row.lastRunMinutes == null ? "Finished" : `Finished in ${row.lastRunMinutes} min`)
    : backup.state === "running" ? "Running" : backup.state === "queued" ? "Queued" : "Unknown";
  return <div className="s8-last">
    {open ? <Button className="s8-plain s8-link" onClick={() => open(backup.id)}>
      {label ?? "View last backup"}
    </Button> : label}
    <span>{status}</span>
  </div>;
}

function DisableMenu({ name, onReview }: { name: string; onReview: () => void }) {
  const opener = useRef<HTMLButtonElement>(null);
  const review = useRef(false);
  const label = `Actions for ${name}`;
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button ref={opener} className="s8-plain s8-icon" aria-label={label}>
        <MoreVertical size={15} aria-hidden="true" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" aria-label={label} collisionPadding={8}
      onCloseAutoFocus={event => {
        if (!review.current) return;
        review.current = false;
        event.preventDefault();
        opener.current?.focus();
        // The owner reviews a fresh getBackupPolicy ETag in S18 before issuing disableBackups.
        onReview();
      }}>
      <DropdownMenuItem variant="destructive" onSelect={() => { review.current = true; }}>
        Turn off backups
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}

function PolicyRow({ row, state, projectId, onAction }: {
  row: BackupPolicyRow; state: Ready; projectId: string; onAction: BackupPoliciesViewProps["onAction"];
}) {
  const orb = row.workload;
  const scope = { projectId, orbId: orb.id };
  const allowed = state.allowedActions(row);
  const visible = (column: Column) => !state.hiddenColumns.includes(column);
  const kept = row.enabled && row.mode === "interval" && row.every_n === 1
    ? `${row.keep_last} ${{ day: "daily", week: "weekly", month: "monthly" }[row.unit]}`
    : row.enabled ? `${row.keep_last} runs` : "—";
  return <tr role="row">
    <th role="rowheader" scope="row">
      {allowed.includes("openOrb")
        ? <Button className="s8-plain s8-link" aria-current={state.selectedOrbId === orb.id || undefined}
          onClick={() => onAction({ kind: "openOrb", ...scope })}>{orb.name}</Button>
        : <span aria-current={state.selectedOrbId === orb.id || undefined}>{orb.name}</span>}
    </th>
    {visible("policy") && <td role="cell" data-label={columns.policy}>
      <StatusBadge variant={row.enabled ? "info" : "neutral"}>{policyLabel(row)}</StatusBadge>
    </td>}
    {visible("last") && <td role="cell" data-label={columns.last}>
      <LastBackup row={row} now={state.now} open={allowed.includes("openBackup")
        ? backupId => onAction({ kind: "openBackup", ...scope, backupId }) : undefined} />
    </td>}
    {visible("next") && <td role="cell" data-label={columns.next}>
      {row.enabled ? backupTime(row.next_run_at, state.now) : "—"}
    </td>}
    {visible("kept") && <td role="cell" data-label={columns.kept}>{kept}</td>}
    {visible("size") && <td role="cell" data-label={columns.size} className="s8-size">
      {row.enabled && row.size_bytes != null ? `${Math.round(row.size_bytes / 1024 ** 3 * 10) / 10} GiB` : "—"}
    </td>}
    <td role="cell" className="s8-actions"><div>
      {!row.enabled && allowed.includes("turnOn") && <Button className="s8-plain" onClick={() => onAction({ kind: "turnOn", ...scope })}>
        <Power size={14} aria-hidden="true" /> Turn on backups
      </Button>}
      {row.enabled && allowed.includes("editSchedule") && <Button className="s8-plain" onClick={() => onAction({ kind: "editSchedule", ...scope })}>
        <Pencil size={14} aria-hidden="true" /> Edit schedule
      </Button>}
      {row.enabled && allowed.includes("runNow") && <Button className="s8-plain" onClick={() => onAction({ kind: "runNow", ...scope })}>
        <Play size={14} aria-hidden="true" /> Back up now
      </Button>}
      {allowed.includes("restorePoints") && <Button className="s8-plain" onClick={() => onAction({ kind: "restorePoints", ...scope })}>
        <ArchiveRestore size={14} aria-hidden="true" /> Restore points
      </Button>}
      {row.enabled && allowed.includes("reviewDisable") && <DisableMenu name={orb.name}
        onReview={() => onAction({ kind: "reviewDisable", ...scope })} />}
    </div></td>
  </tr>;
}

function Policies({ state, projectId, onAction, headingId }: {
  state: Ready; projectId: string; onAction: BackupPoliciesViewProps["onAction"]; headingId: string;
}) {
  const pageSizeId = useId();
  const { query, result, onQueryChange, onPage } = state;
  const filtered = !!(query.q || query.policy);
  const descending = query.order_by === "orb desc";
  const clear = () => onQueryChange({ ...query, q: "", policy: "" });
  const next = result.next_page_token;
  const previous = state.previousPageToken;
  const sizes = [...new Set([...pageSizes, query.page_size])].sort((a, b) => a - b);

  return <>
    <div className="s8-tools">
      <div className="s8-search">
        <Search size={16} aria-hidden="true" />
        <Input className="form-field-control" type="search" aria-label="Filter by Orb" placeholder="Filter by Orb"
          maxLength={128} value={query.q} onChange={event => onQueryChange({ ...query, q: event.target.value })} />
      </div>
      <Select aria-label="Policy" value={query.policy}
        onValueChange={policy => onQueryChange({ ...query, policy: policy as Query["policy"] })}>
        <SelectItem value="">Policy</SelectItem>
        <SelectItem value="enabled">On</SelectItem>
        <SelectItem value="disabled">Off</SelectItem>
      </Select>
      {filtered && <Button className="s8-plain s8-link" onClick={clear}>Clear filters</Button>}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button className="s8-plain s8-icon s8-columns" aria-label="Columns"><Columns3 size={14} aria-hidden="true" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" aria-label="Columns">
          {columnKeys.map(column => <DropdownMenuCheckboxItem key={column} checked={!state.hiddenColumns.includes(column)}
            onCheckedChange={checked => state.onColumnChange(column, checked)}>{columns[column]}</DropdownMenuCheckboxItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
    {result.items.length ? <table role="table" aria-labelledby={headingId}>
      <thead role="rowgroup"><tr role="row">
        <th role="columnheader" scope="col" aria-sort={descending ? "descending" : "ascending"}>
          <Button className="s8-plain" onClick={() => onQueryChange({ ...query, order_by: descending ? "orb" : "orb desc" })}>
            Orb {descending ? <ArrowDown size={12} aria-hidden="true" /> : <ArrowUp size={12} aria-hidden="true" />}
          </Button>
        </th>
        {columnKeys.filter(column => !state.hiddenColumns.includes(column)).map(column =>
          <th key={column} role="columnheader" scope="col" className={column === "size" ? "s8-size" : undefined}>{columns[column]}</th>)}
        <th role="columnheader" scope="col" aria-label="Actions" />
      </tr></thead>
      <tbody role="rowgroup">{result.items.map(row => <PolicyRow key={row.workload.id} {...{ row, state, projectId, onAction }} />)}</tbody>
    </table> : <EmptyState message={filtered ? "No Orbs match your filters." : "No backup policies to display."} />}
    <footer>
      <div className="s8-page-size">
        <Label htmlFor={pageSizeId}>Rows per page</Label>
        <Select id={pageSizeId} value={query.page_size}
          onValueChange={value => onQueryChange({ ...query, page_size: Number(value) })}>
          {sizes.map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
        </Select>
      </div>
      <div className="s8-pages" role="group" aria-label="Backup policy pages">
        <span>{result.items.length ? `${state.offset + 1}–${state.offset + result.items.length}` : "0"} of {result.total_size}</span>
        <Button className="s8-plain s8-icon" aria-label="Previous page" aria-disabled={!previous}
          onClick={() => { if (previous) onPage(previous); }}><ChevronLeft size={16} aria-hidden="true" /></Button>
        <span className="s8-page" aria-current="page" aria-label={`Page ${state.pageNumber}`}>{state.pageNumber}</span>
        <Button className="s8-plain s8-icon" aria-label="Next page" aria-disabled={!next}
          onClick={() => { if (next) onPage(next); }}><ChevronRight size={16} aria-hidden="true" /></Button>
      </div>
    </footer>
  </>;
}

export function BackupPoliciesView({ projectId, projectName, state, onAction, headingRef }: BackupPoliciesViewProps) {
  const headingId = useId();
  const exit = () => onAction({ kind: "exit", projectId });
  const refresh = () => onAction({ kind: "refresh", projectId });
  const access = state.kind === "denied"
    ? { ...state, exit: { label: "Back to project", onExit: exit } }
    : { kind: "allowed" } as const;

  return <RouteShell scope="public" className="s8">
    <nav aria-label="Breadcrumb">
      <Button className="s8-plain s8-link" onClick={exit}>{projectName}</Button>
      <span aria-hidden="true">›</span><span>Backup</span><span aria-hidden="true">›</span>
      <span aria-current="page">Backups</span>
    </nav>
    <h1 ref={headingRef} tabIndex={-1}>
      <span className="services-menu-icon" data-service="backups" aria-hidden="true" />Backups
    </h1>
    <NoPermission access={access}>
      <p className="s8-intro">Copies of Orb disks on the NAS. They survive a lost node.</p>
      <section className="s8-panel" aria-labelledby={headingId} aria-busy={state.kind === "loading"}>
        <header>
          <h2 id={headingId}>Orbs {state.kind === "ready" && <span>({state.result.total_size})</span>}</h2>
          {state.kind === "ready" && <Button className="s8-icon" aria-label="Refresh backups" onClick={refresh}>
            <RefreshCw size={14} aria-hidden="true" />
          </Button>}
        </header>
        {state.kind === "loading" && <Skeleton label="Loading backup policies…" />}
        {state.kind === "error" && <ErrorState title="Couldn’t load backup policies" instruction={state.instruction}
          requestId={state.requestId} action={<Button onClick={refresh}>Retry</Button>} />}
        {state.kind === "ready" && <Policies {...{ state, projectId, onAction, headingId }} />}
      </section>
    </NoPermission>
  </RouteShell>;
}
