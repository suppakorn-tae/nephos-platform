// Renders the VPC collection and its row action and delete states.
"use client";

import { Checkbox } from "../../../components/ui/checkbox.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../../../components/ui/collapsible.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { useId, useRef, useState, type ReactNode, type Ref } from "react";
import { Alert } from "../../../components/feedback/alert";
import { NoPermission } from "../../../components/feedback/no-permission";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { Ref as ResourceRef } from "../../../data/contract";
import { CreateVpc, type CreateVpcEditor } from "./create-vpc";
import { DeleteEmptyVpc, type EmptyVpcDelete } from "./delete-empty-vpc";
import { VpcInUse, type BlockedVpcDelete } from "./vpc-in-use";
import { VpcSubnets, type VpcSubnetsState } from "./vpc-subnets";
import { statuses, type Status } from "./vpc-status";
import "./vpcs.css";

const columns = { range: "Range", subnets: "Subnets", owner: "Owner project", sharing: "Shared with", status: "Status" } as const;
type Column = keyof typeof columns;
const columnOrder = Object.keys(columns) as Column[];

type Filters = { query: string; status: Status | "" };
type Sort = "ascending" | "descending";
type Action = "subnets" | "rename" | "share" | "reviewDelete";
type Exit = { label: string; onExit: () => void };

// The owner projects authorized listVpcs data into rows and supplies actions per row.
export type VpcRow = {
  id: string;
  name: string;
  cidr: string;
  subnetCount?: number;
  owner: ResourceRef;
  sharedWith?: readonly ResourceRef[];
  sharedIntoScope?: boolean;
  status: Status;
  conflictReason?: string;
  onOpen?: (id: string) => void;
  onOpenActions?: (id: string) => void;
  actions?: Partial<Record<Action, (id: string) => void>>;
};

type Ready = {
  kind: "ready";
  rows: readonly VpcRow[];
  total?: number;
  filters: Filters;
  sort: Sort;
  visibleColumns: readonly Column[];
  selectedId?: string;
  cursor: {
    number: number;
    first: number;
    last: number;
    size: number;
    sizes: readonly number[];
    previous?: () => void;
    next?: () => void;
  };
  onRefresh: () => void;
  onCreate?: () => void;
  onFiltersChange: (filters: Filters) => void;
  onSortChange: (sort: Sort) => void;
  onColumnChange: (column: Column, visible: boolean) => void;
  onPageSizeChange: (size: number) => void;
  subnets?: VpcSubnetsState;
  createVpc?: CreateVpcEditor;
  blockedDelete?: BlockedVpcDelete;
  emptyDelete?: EmptyVpcDelete;
  // Review reloads the current representation before the owner can offer another delete.
  staleDelete?: { id: string; name: string; onRefreshAndReview: (id: string) => void };
};

export type VpcsState = Ready
  | { kind: "loading" }
  | { kind: "error"; instruction: string; requestId?: string; onRetry?: () => void }
  | { kind: "denied"; instruction: string; requestId?: string; exit: Exit };

const glyphs = {
  refresh: "M20 5v5h-5M4 19v-5h5M20 10A8 8 0 0 0 6 6m-2 8a8 8 0 0 0 14 4",
  plus: "M12 5v14M5 12h14",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-2 4 6 6",
  columns: "M4 5h16v14H4zM9 5v14m6-14v14",
  subnets: "m3 10 9-5 9 5-9 5-9-5Zm0 5 9 5 9-5",
  rename: "m4 16 12-12 4 4L8 20H4v-4Zm9-9 4 4",
  share: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 8 0 0 1 16 0",
  more: "M12 6h.01M12 12h.01M12 18h.01",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13m-8 3v7m4-7v7",
  warning: "M12 3 2 21h20L12 3Zm0 6v5m0 3v.5",
};

function Icon({ name }: { name: keyof typeof glyphs }) {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d={glyphs[name]} />
  </svg>;
}

function Disclosure({ label, icon, onOpen, children }: {
  label: string;
  icon: "columns" | "more";
  onOpen?: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  return <Collapsible className="n1-disclosure" open={open} onOpenChange={next => {
    setOpen(next);
    if (next) onOpen?.();
  }} onKeyDown={event => {
    if (event.key === "Escape" && open) {
      event.stopPropagation();
      close();
    }
  }} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <CollapsibleTrigger ref={trigger} aria-label={label} title={label}><Icon name={icon} /></CollapsibleTrigger>
    <CollapsibleContent forceMount hidden={!open}>{children(close)}</CollapsibleContent>
  </Collapsible>;
}

const rowTools = [
  ["subnets", "View subnets for"],
  ["rename", "Rename"],
  ["share", "Share"],
] as const;

function VpcActions({ vpc, onReviewDelete }: {
  vpc: Pick<VpcRow, "id" | "name" | "onOpenActions">;
  onReviewDelete: (id: string) => void;
}) {
  return <Disclosure label={`Actions for ${vpc.name}`} icon="more"
    onOpen={vpc.onOpenActions && (() => vpc.onOpenActions?.(vpc.id))}>{close =>
    <Button className="n13-review-delete" onClick={() => {
      close();
      onReviewDelete(vpc.id);
    }}><Icon name="trash" />Delete VPC</Button>
  }</Disclosure>;
}

function VpcTableRow({ row, view, projectName }: { row: VpcRow; view: Ready; projectName: string }) {
  const { label, tone } = statuses[row.status];
  const selected = view.selectedId === row.id;
  const visible = view.visibleColumns;
  const reviewDelete = view.staleDelete?.id === row.id ? undefined : row.actions?.reviewDelete;
  return <tr role="row" data-selected={selected || undefined}>
    <th role="rowheader" scope="row">
      {row.onOpen ? <Button className="n1-link" aria-current={selected || undefined}
        onClick={() => row.onOpen?.(row.id)}>{row.name}</Button> : row.name}
    </th>
    {visible.includes("range") && <td role="cell" data-label={columns.range}><code>{row.cidr}</code></td>}
    {visible.includes("subnets") && <td role="cell" data-label={columns.subnets}>{row.subnetCount ?? "Unavailable"}</td>}
    {visible.includes("owner") && <td role="cell" data-label={columns.owner}>{row.owner.name}</td>}
    {visible.includes("sharing") && <td role="cell" data-label={columns.sharing}>{row.sharedIntoScope
      ? `Shared to ${projectName}`
      : row.sharedWith?.map(project => project.name).join(", ") || (row.sharedWith ? "—" : "Unavailable")}</td>}
    {visible.includes("status") && <td role="cell" data-label={columns.status}><StatusBadge variant={tone}>{label}</StatusBadge></td>}
    <td role="cell" className="n1-row-actions"><div>
      {rowTools.map(([action, text]) => {
        const callback = row.actions?.[action];
        const name = `${text} ${row.name}`;
        return callback && <Button key={action} className="n1-icon" data-action={action} aria-label={name} title={name}
          onClick={() => callback(row.id)}><Icon name={action} /></Button>;
      })}
      {reviewDelete && <VpcActions vpc={row} onReviewDelete={reviewDelete} />}
    </div></td>
  </tr>;
}

function VpcCollection({ view, titleId, projectName }: { view: Ready; titleId: string; projectName: string }) {
  const input = useRef<HTMLInputElement>(null);
  const { filters, cursor } = view;
  const filtered = !!(filters.query || filters.status);
  const range = view.rows.length ? `${cursor.first}–${cursor.last}` : "0";
  return <>
    <div className="n1-tools">
      <Label className="n1-search">
        <Icon name="search" />
        <Input ref={input} className="form-field-control" type="search" aria-label="Filter by name or range"
          placeholder="Filter by name or range" value={filters.query}
          onChange={event => view.onFiltersChange({ ...filters, query: event.target.value })} />
      </Label>
      <Select className="form-field-control" aria-label="Status" value={filters.status}
        onValueChange={next => view.onFiltersChange({ ...filters, status: next as Filters["status"] })}>
        <SelectItem value="">Status</SelectItem>
        {Object.entries(statuses).map(([value, { label }]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
      </Select>
      <Disclosure label="Choose columns" icon="columns">{() => columnOrder.map(column => <Label key={column}>
        <Checkbox checked={view.visibleColumns.includes(column)}
          onCheckedChange={next => view.onColumnChange(column, next === true)} />{columns[column]}
      </Label>)}</Disclosure>
    </div>
    {filtered && <div className="n1-applied">
      <Button className="n1-link" onClick={() => {
        view.onFiltersChange({ query: "", status: "" });
        input.current?.focus();
      }}>Clear filters</Button>
    </div>}
    {view.rows.length ? <table role="table" aria-labelledby={titleId}>
      <thead role="rowgroup"><tr role="row">
        <th role="columnheader" scope="col" aria-sort={view.sort}>
          <Button className="n1-sort" aria-label="Sort by name" onClick={() =>
            view.onSortChange(view.sort === "ascending" ? "descending" : "ascending")}>
            Name <span aria-hidden="true">{view.sort === "ascending" ? "↑" : "↓"}</span>
          </Button>
        </th>
        {columnOrder.filter(column => view.visibleColumns.includes(column)).map(column =>
          <th role="columnheader" scope="col" key={column} data-column={column}>{columns[column]}</th>)}
        <th role="columnheader" scope="col"><span className="visually-hidden">Actions</span></th>
      </tr></thead>
      <tbody role="rowgroup">{view.rows.map(row =>
        <VpcTableRow key={row.id} row={row} view={view} projectName={projectName} />)}</tbody>
    </table> : <EmptyState message={filtered ? "No VPCs match your filters." : "No VPCs in this project."} />}
    <footer>
      <Label>Rows per page <Select className="form-field-control" value={cursor.size}
        onValueChange={next => view.onPageSizeChange(Number(next))}>
        {cursor.sizes.map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
      </Select></Label>
      <div className="n1-pages" role="group" aria-label="VPC pages">
        <span>{range}{view.total !== undefined && ` of ${view.total}`}</span>
        <Button className="n1-icon" aria-label="Previous page" title="Previous page" aria-disabled={!cursor.previous}
          onClick={cursor.previous}>‹</Button>
        <span className="n1-page" aria-current="page" aria-label={`Page ${cursor.number}`}>{cursor.number}</span>
        <Button className="n1-icon" aria-label="Next page" title="Next page" aria-disabled={!cursor.next}
          onClick={cursor.next}>›</Button>
      </div>
    </footer>
  </>;
}

export function VpcsView({ projectName, state, onBackToProject, headingRef }: {
  projectName: string;
  state: VpcsState;
  onBackToProject?: () => void;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  const titleId = useId();
  if (state.kind === "ready" && state.subnets) return <VpcSubnets state={state.subnets} projectName={projectName}
    onBackToProject={onBackToProject} />;

  const stale = state.kind === "ready" ? state.staleDelete : undefined;
  const collection = <RouteShell scope="public" className="n1">
    <nav aria-label="Breadcrumb">
      {onBackToProject ? <Button className="n1-link" onClick={onBackToProject}>{projectName}</Button> : <span>{projectName}</span>}
      <span aria-hidden="true">›</span><span>VPC</span>
      <span aria-hidden="true">›</span><span aria-current="page">VPCs</span>
    </nav>
    <h1 ref={headingRef} tabIndex={-1}>
      <span className="services-menu-icon" data-service="vpc" aria-hidden="true" />VPCs
    </h1>
    <NoPermission access={state.kind === "denied" ? state : { kind: "allowed" }}>
      <p className="n1-intro">Private networks are isolated. Different VPCs can use overlapping ranges.</p>
      <section className="n1-panel" aria-labelledby={titleId} aria-busy={state.kind === "loading"}>
        <header>
          <h2 id={titleId}>VPCs {state.kind === "ready" && state.total !== undefined && <span>({state.total})</span>}</h2>
          {state.kind === "ready" && <div className="n1-header-actions">
            <Button aria-label="Refresh VPCs" title="Refresh VPCs" onClick={state.onRefresh}><Icon name="refresh" /></Button>
            {state.onCreate && <Button variant="primary" onClick={state.onCreate}><Icon name="plus" />Create VPC</Button>}
          </div>}
        </header>
        {stale && <ErrorState title={`${stale.name} changed before it could be deleted`}
          instruction="Refresh and review the current VPC before trying again."
          action={<Button autoFocus onClick={() => stale.onRefreshAndReview(stale.id)}>Refresh and review</Button>} />}
        {state.kind === "loading" && <Skeleton label="Loading VPCs…" />}
        {state.kind === "error" && <ErrorState title="Couldn’t load VPCs" instruction={state.instruction}
          requestId={state.requestId} action={state.onRetry && <Button autoFocus onClick={state.onRetry}>Retry</Button>} />}
        {state.kind === "ready" && <VpcCollection view={state} titleId={titleId} projectName={projectName} />}
      </section>
      {state.kind === "ready" && state.rows.filter(row => row.status === "in_conflict").map(row =>
        <Alert key={row.id} tone="warning" className="feedback-alert n1-conflict"
          action={row.onOpen && <Button className="n1-link" aria-label={`Details for ${row.name}`}
            onClick={() => row.onOpen?.(row.id)}>Details</Button>}>
          <Icon name="warning" />
          <p><strong>{row.name} is in conflict.</strong>{" "}
            {row.conflictReason ?? "Existing workloads can keep running. New Orbs can’t join this VPC."}</p>
        </Alert>)}
    </NoPermission>
  </RouteShell>;

  return <>
    {collection}
    {state.kind === "ready" && state.createVpc && <CreateVpc projectName={projectName} editor={state.createVpc} />}
    {state.kind === "ready" && state.blockedDelete && <VpcInUse {...state.blockedDelete} />}
    {state.kind === "ready" && state.emptyDelete && <DeleteEmptyVpc {...state.emptyDelete} />}
  </>;
}
