// S1 renders the owner's listVolumes state and hands actions back to the owner.
"use client";

import "./volumes.css";
import { useId, useRef, type Ref as ReactRef } from "react";
import {
  ArrowDown, ArrowUp, Camera, ChevronLeft, ChevronRight, Columns3, Eye, Link2, Maximize2, MoreVertical,
  Pencil, Plus, RefreshCw, Search, Trash2,
} from "lucide-react";
import { RouteShell } from "../../../components/route-shell";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { NoPermission } from "../../../components/feedback/no-permission";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { Select, SelectItem } from "../../../components/ui/select";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { Page, Ref } from "../../../data/contract";

// Replace this local projection shared by getVolume and listVolumes when the web bindings include Volume.
export type VolumeListRow = {
  id: string;
  name: string;
  /** Older list inputs can omit kind. Use the supplied Volume kind for S36 eligibility. */
  kind?: "root" | "data";
  attachment: "in_use" | "detached";
  state: "creating" | "ready" | "lost" | "deleting" | "unknown";
  size_gib: number;
  used_bytes?: number | null;
  attached_to?: Ref | null;
  node: Ref;
  pool: Ref;
  snapshot_count?: number;
  etag?: string;
};

type VolumeList = Page & { items: readonly VolumeListRow[] };
type Scope = { projectId: string };
type RowAction = "details" | "edit" | "grow" | "attach";
// The owner checks access and the current Volume before opening the write flows.
type VolumeMenuAction = "grow" | "takeSnapshot" | "reviewDetach" | "reviewDelete";
type AllowedAction = Exclude<RowAction, "details"> | "deleteVolume" | "takeSnapshot" | "reviewDetach";
type VolumeAction = Scope & (
  | { kind: "create" | "exit" | "refresh" }
  | { kind: RowAction; volumeId: string }
  | { kind: "takeSnapshot" | "reviewDetach"; volumeId: string }
  | { kind: "openOrb"; orbId: string }
  | { kind: "reviewDelete"; volumeId: string; ifMatch: string }
);
type Query = {
  q: string;
  attachment: "" | VolumeListRow["attachment"];
  node: string;
  order_by: "name" | "name desc";
  page_size: number;
};
type Ready = {
  kind: "ready";
  result: VolumeList;
  query: Query;
  nodes: readonly Ref[];
  pageNumber: number;
  offset: number;
  previousPageToken?: string;
  selectedIds: readonly string[];
  hiddenColumns: readonly Column[];
  canCreate: boolean;
  allowedActions: (row: VolumeListRow) => readonly AllowedAction[];
  onQueryChange: (query: Query) => void;
  onPage: (token: string) => void;
  onSelectionChange: (ids: string[]) => void;
  onColumnChange: (column: Column, visible: boolean) => void;
};
type State = Ready | { kind: "loading" } | { kind: "denied"; instruction: string }
  | { kind: "error"; instruction: string; requestId?: string };
type Props = Scope & {
  projectName: string;
  state: State;
  onAction: (action: VolumeAction) => void;
  headingRef?: ReactRef<HTMLHeadingElement>;
};

const columns = {
  status: "Status", size: "Size", used: "Used", attached: "Attached to",
  node: "Node", pool: "Pool", snapshots: "Snapshots",
} as const;
type Column = keyof typeof columns;
const columnKeys = Object.keys(columns) as Column[];
const pageSizes = [10, 25, 50, 100];

function VolumeStatus({ row }: { row: VolumeListRow }) {
  switch (row.state) {
    case "ready":
      return <StatusBadge variant="success">{row.attachment === "in_use" ? "In use" : "Available"}</StatusBadge>;
    case "unknown": return <StatusBadge variant="warning">Unknown</StatusBadge>;
    case "lost": return <StatusBadge variant="error">Lost</StatusBadge>;
    case "creating": return <StatusBadge>Creating</StatusBadge>;
    case "deleting": return <StatusBadge>Deleting</StatusBadge>;
  }
}

function VolumeUsage({ row }: { row: VolumeListRow }) {
  if (row.used_bytes == null || row.size_gib <= 0) return <>—</>;
  const percent = Math.round(100 * row.used_bytes / (row.size_gib * 1024 ** 3));
  return <span className="s1-usage">
    <span className="s1-usage-track" aria-hidden="true"><span style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} /></span>
    {percent}%
  </span>;
}

function VolumeRowMenu({ row, projectId, allowed, onAction }: {
  row: VolumeListRow; projectId: string; allowed: readonly AllowedAction[]; onAction: Props["onAction"];
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = useRef<VolumeMenuAction | null>(null);
  const attachedData = row.kind === "data" && row.attachment === "in_use";
  const detached = row.attachment === "detached";
  const detachedReady = detached && row.state === "ready";
  const canGrow = detachedReady && allowed.includes("grow");
  const canSnapshot = (detachedReady || attachedData) && allowed.includes("takeSnapshot");
  const canDetach = attachedData && allowed.includes("reviewDetach");
  const ifMatch = detachedReady && allowed.includes("deleteVolume") ? row.etag : undefined;
  const scope = { projectId, volumeId: row.id };
  const label = `More actions for ${row.name}`;

  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button ref={trigger} className="s1-plain s1-icon" aria-label={label}>
        <MoreVertical size={15} aria-hidden="true" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" aria-label={label}
      className={detached ? "s35-volume-menu" : attachedData ? "s36-volume-menu" : undefined} collisionPadding={8}
      onCloseAutoFocus={event => {
        const kind = selected.current;
        selected.current = null;
        const opener = trigger.current;
        if (!kind || !opener?.isConnected) return;
        // Restore focus before the owner opens a draft or confirmation.
        event.preventDefault();
        opener.focus();
        if (kind === "reviewDelete" && ifMatch) onAction({ kind, ...scope, ifMatch });
        if ((kind === "grow" && canGrow) || (kind === "takeSnapshot" && canSnapshot) ||
            (kind === "reviewDetach" && canDetach)) {
          onAction({ kind, ...scope });
        }
      }}>
      {detached && <DropdownMenuItem disabled={!canGrow} onSelect={() => { selected.current = "grow"; }}>
        <Maximize2 size={14} aria-hidden="true" /> Grow
      </DropdownMenuItem>}
      {(detached || attachedData) && <DropdownMenuItem disabled={!canSnapshot}
        onSelect={() => { selected.current = "takeSnapshot"; }}>
        <Camera size={14} aria-hidden="true" /> Take snapshot
      </DropdownMenuItem>}
      {attachedData
        ? <DropdownMenuItem variant="destructive" disabled={!canDetach}
          onSelect={() => { selected.current = "reviewDetach"; }}>
          <Link2 size={14} aria-hidden="true" /> Detach
        </DropdownMenuItem>
        : <DropdownMenuItem variant={detached ? "destructive" : "default"} disabled={!ifMatch}
          onSelect={() => { selected.current = "reviewDelete"; }}>
          {detached && <Trash2 size={14} aria-hidden="true" />} Delete volume
        </DropdownMenuItem>}
    </DropdownMenuContent>
  </DropdownMenu>;
}

function VolumeTable({ state, visible, headingId, projectId, onAction }: {
  state: Ready; visible: readonly Column[]; headingId: string; projectId: string; onAction: Props["onAction"];
}) {
  const { result, selectedIds, query, onQueryChange, onSelectionChange } = state;
  const pageIds = result.items.map(row => row.id);
  const selectedOnPage = pageIds.filter(id => selectedIds.includes(id));
  const allSelected = selectedOnPage.length === pageIds.length;
  const ascending = query.order_by === "name";

  return <table role="table" aria-labelledby={headingId}>
    <thead role="rowgroup"><tr role="row">
      <th role="columnheader" scope="col" className="s1-selection">
        <Checkbox aria-label="Select all volumes on this page" checked={allSelected || (selectedOnPage.length ? "indeterminate" : false)}
          onCheckedChange={checked => onSelectionChange(checked
            ? [...new Set([...selectedIds, ...pageIds])]
            : selectedIds.filter(id => !pageIds.includes(id)))} />
      </th>
      <th role="columnheader" scope="col" aria-sort={ascending ? "ascending" : "descending"}>
        <Button className="s1-plain" onClick={() => onQueryChange({ ...query, order_by: ascending ? "name desc" : "name" })}>
          Name {ascending ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" />}
        </Button>
      </th>
      {visible.map(column => <th role="columnheader" key={column} scope="col" data-column={column}>{columns[column]}</th>)}
      <th role="columnheader" scope="col" aria-label="Actions" />
    </tr></thead>
    <tbody role="rowgroup">{result.items.map(row => {
      const invoke = (kind: RowAction) => onAction({ kind, projectId, volumeId: row.id });
      const allowed = state.allowedActions(row);
      const attach = row.attachment === "detached";
      const orb = row.attached_to;
      const cells = {
        status: <VolumeStatus row={row} />,
        size: `${row.size_gib} GiB`,
        used: <VolumeUsage row={row} />,
        attached: orb ? <Button className="s1-plain s1-link" onClick={() => onAction({ kind: "openOrb", projectId, orbId: orb.id })}>
          {orb.name}
        </Button> : "—",
        node: row.node.name,
        pool: row.pool.name,
        snapshots: row.snapshot_count ?? "—",
      };

      return <tr role="row" key={row.id}>
        <td role="cell" className="s1-selection">
          <Checkbox aria-label={`Select ${row.name}`} checked={selectedIds.includes(row.id)}
            onCheckedChange={checked => onSelectionChange(checked
              ? [...selectedIds, row.id] : selectedIds.filter(id => id !== row.id))} />
        </td>
        <th role="rowheader" scope="row">
          <Button className="s1-plain s1-link s1-name" onClick={() => invoke("details")}>{row.name}</Button>
        </th>
        {visible.map(column => <td role="cell" key={column} data-column={column} data-label={columns[column]}>{cells[column]}</td>)}
        <td role="cell" className="s1-row-actions"><div>
          <Button className="s1-plain" aria-label={`Details for ${row.name}`} onClick={() => invoke("details")}>
            <Eye size={14} aria-hidden="true" /> Details
          </Button>
          <Button className="s1-plain" aria-label={`Edit ${row.name}`} disabled={!allowed.includes("edit")} onClick={() => invoke("edit")}>
            <Pencil size={14} aria-hidden="true" /> Edit
          </Button>
          <Button className="s1-plain" aria-label={`${attach ? "Attach" : "Grow"} ${row.name}`}
            disabled={!allowed.includes(attach ? "attach" : "grow")} onClick={() => invoke(attach ? "attach" : "grow")}>
            {attach ? <Link2 size={14} aria-hidden="true" /> : <Maximize2 size={14} aria-hidden="true" />}
            {attach ? "Attach" : "Grow"}
          </Button>
          <VolumeRowMenu key={projectId} row={row} projectId={projectId} allowed={allowed} onAction={onAction} />
        </div></td>
      </tr>;
    })}</tbody>
  </table>;
}

export function VolumesView({ projectId, projectName, state, onAction, headingRef }: Props) {
  const headingId = useId();
  const pageSizeId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const exit = () => onAction({ kind: "exit", projectId });
  const refresh = () => onAction({ kind: "refresh", projectId });
  const access = state.kind === "denied"
    ? { ...state, exit: { label: "Back to project", onExit: exit } }
    : { kind: "allowed" } as const;

  return <RouteShell scope="public" className="s1">
    <nav aria-label="Breadcrumb">
      <Button className="s1-plain s1-link" onClick={exit}>{projectName}</Button>
      <span aria-hidden="true">›</span><span>Volume</span>
      <span aria-hidden="true">›</span><span aria-current="page">Volumes</span>
    </nav>
    <h1 ref={headingRef} tabIndex={-1}><span className="services-menu-icon" data-service="volumes" aria-hidden="true" />Volumes</h1>
    <NoPermission access={access}>
      <p className="s1-intro">Block disks for Orbs. A volume stays on its node’s pool.</p>
      <section className="s1-panel" aria-labelledby={headingId} aria-busy={state.kind === "loading"}>
        <header>
          <h2 id={headingId}>Volumes {state.kind === "ready" && <span>({state.result.total_size})</span>}</h2>
          {state.kind === "ready" && <div className="s1-header-actions">
            <Button className="s1-icon" aria-label="Refresh volumes" onClick={refresh}><RefreshCw size={16} aria-hidden="true" /></Button>
            <Button variant="primary" disabled={!state.canCreate} onClick={() => onAction({ kind: "create", projectId })}>
              <Plus size={16} aria-hidden="true" /> Create volume
            </Button>
          </div>}
        </header>
        {state.kind === "loading" && <Skeleton label="Loading volumes…" />}
        {state.kind === "error" && <ErrorState title="Couldn’t load volumes" instruction={state.instruction} requestId={state.requestId}
          action={<Button autoFocus onClick={refresh}>Retry</Button>} />}
        {state.kind === "ready" && <>
          <div className="s1-tools">
            <div className="s1-search">
              <Search size={16} aria-hidden="true" />
              <Input ref={searchRef} className="form-field-control" type="search" aria-label="Filter by name or Orb"
                placeholder="Filter by name or Orb" maxLength={128} value={state.query.q}
                onChange={event => state.onQueryChange({ ...state.query, q: event.target.value })} />
            </div>
            <Select aria-label="Status" value={state.query.attachment} onValueChange={value => {
              if (value === "" || value === "in_use" || value === "detached") state.onQueryChange({ ...state.query, attachment: value });
            }}>
              <SelectItem value="">Status</SelectItem><SelectItem value="in_use">In use</SelectItem><SelectItem value="detached">Detached</SelectItem>
            </Select>
            <Select aria-label="Node" value={state.query.node} onValueChange={node => state.onQueryChange({ ...state.query, node })}>
              <SelectItem value="">Node</SelectItem>
              {state.nodes.map(node => <SelectItem key={node.id} value={node.id}>{node.name}</SelectItem>)}
            </Select>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button className="s1-plain s1-icon s1-columns" aria-label="Choose columns"><Columns3 size={16} aria-hidden="true" /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {columnKeys.map(column => <DropdownMenuCheckboxItem key={column} checked={!state.hiddenColumns.includes(column)}
                  onSelect={event => event.preventDefault()} onCheckedChange={checked => state.onColumnChange(column, checked)}>
                  {columns[column]}
                </DropdownMenuCheckboxItem>)}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {state.result.items.length > 0
            ? <VolumeTable state={state} visible={columnKeys.filter(column => !state.hiddenColumns.includes(column))}
                headingId={headingId} projectId={projectId} onAction={onAction} />
            : <EmptyState message={state.query.q || state.query.attachment || state.query.node
                ? "No volumes match your filters." : "No volumes yet."}
                action={(state.query.q || state.query.attachment || state.query.node) && <Button onClick={() => {
                  state.onQueryChange({ ...state.query, q: "", attachment: "", node: "" });
                  searchRef.current?.focus();
                }}>Clear filters</Button>} />}
          <footer>
            <div className="s1-page-size">
              <Label htmlFor={pageSizeId}>Rows per page</Label>
              <Select id={pageSizeId} value={state.query.page_size}
                onValueChange={value => state.onQueryChange({ ...state.query, page_size: Number(value) })}>
                {[...new Set([...pageSizes, state.query.page_size])].sort((a, b) => a - b)
                  .map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
              </Select>
            </div>
            <div className="s1-pages" role="group" aria-label="Volume pages">
              <span>{state.result.items.length ? `${state.offset + 1}–${state.offset + state.result.items.length}` : "0"} of {state.result.total_size}</span>
              <Button className="s1-plain s1-icon" aria-label="Previous page" aria-disabled={state.previousPageToken === undefined}
                onClick={() => { if (state.previousPageToken !== undefined) state.onPage(state.previousPageToken); }}>
                <ChevronLeft size={16} aria-hidden="true" />
              </Button>
              <span className="s1-page" aria-current="page" aria-label={`Page ${state.pageNumber}`}>{state.pageNumber}</span>
              <Button className="s1-plain s1-icon" aria-label="Next page" aria-disabled={!state.result.next_page_token}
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
