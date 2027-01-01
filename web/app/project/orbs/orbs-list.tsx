// The Orbs list frame renders the listOrbs state supplied by its owner.
"use client";

import {
  ArrowDown, ArrowUp, ArrowUpRight, Camera, ChevronDown, ChevronLeft, ChevronRight, Columns3,
  EllipsisVertical, Play, Plus, RefreshCw, RotateCw, Search, Square, Terminal, Trash2, X,
} from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref as ReactRef } from "react";
import { EmptyState, Skeleton } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import { Input } from "../../../components/ui/input";
import { Select, SelectItem } from "../../../components/ui/select";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { Page, Ref, StreamEventsOutput } from "../../../data/contract";
import { DeleteOrb, type DeleteOrbState } from "./delete-orb";
import { FailedOrbActions, type FailedOrbActionsConfig } from "./failed-orb-actions";
import { OrbBulkMenu, OrbBulkToolbar, type OrbBulkActionsState } from "./orb-bulk-actions";
import { StoppedOrbActions, type StoppedOrbActionsConfig } from "./stopped-orb-actions";
import { UnknownOrbActions, type UnknownOrbActionsConfig } from "./unknown-orb-actions";
import "../../account/services-menu.css";
import "./orbs-list.css";

type WorkloadState = "pending" | "creating" | "running" | "stopped" | "unknown" | "failed" | "deleting";

export type ListOrbsInput = {
  project: string;
  page_size?: number;
  page_token?: string;
  order_by?: string;
  q?: string;
  state?: readonly WorkloadState[];
  node?: string;
  label?: readonly string[];
};

// The table projection of OpenAPI's Orb. The owner retains the full response.
type OrbListItem = {
  id: string;
  name: string;
  state: WorkloadState;
  image?: Ref | null;
  size?: Ref | null;
  millivcpu: number;
  ram_mib: number;
  interface?: { private_ip: string; public_ip?: { address: string } | null } | null;
  home_node: Ref;
  created_at: string;
};

export type ListOrbsOutput = Page & { items: readonly OrbListItem[] };

const powerActions = [
  { operation: "startOrb", label: "Start", Icon: Play },
  { operation: "stopOrb", label: "Stop", Icon: Square },
  { operation: "restartOrb", label: "Restart", Icon: RotateCw },
] as const;

const menuActions = [
  { operation: "takeOrbSnapshot", label: "Take snapshot", Icon: Camera },
  { operation: "console", label: "Console", Icon: Terminal },
  { operation: "details", label: "View details", Icon: ArrowUpRight },
  { operation: "delete", label: "Delete", Icon: Trash2 },
] as const;

export type OrbRowAction = {
  operation: (typeof powerActions | typeof menuActions)[number]["operation"];
  project: string;
  orb: string;
};

type RowActions = {
  /** Commands the owner permits for each Orb in its current state. */
  allowedByOrb: Readonly<Partial<Record<string, readonly OrbRowAction["operation"][]>>>;
  /** Hand off the intent to the owner for review or dispatch. */
  onAction: (action: OrbRowAction) => void;
  /** The owner's reviewed deletion state, scoped to one Orb. */
  deleteOrb?: DeleteOrbState;
  failedActions?: FailedOrbActionsConfig;
  stoppedActions?: StoppedOrbActionsConfig;
  unknownActions?: UnknownOrbActionsConfig;
};

function failedActionsFor(orb: OrbListItem, rowActions?: RowActions) {
  return orb.state === "failed" ? rowActions?.failedActions?.allowedByOrb[orb.id] : undefined;
}

function genericActionsFor(orb: OrbListItem, rowActions?: RowActions) {
  const allowed = rowActions?.allowedByOrb[orb.id] ?? [];
  return orb.state === "unknown" ? allowed.filter(operation => operation === "details") : allowed;
}

function hasRowActions(page: ListOrbsOutput, project: string, rowActions?: RowActions) {
  const review = rowActions?.deleteOrb;
  return page.items.some(orb => {
    if (review?.projectId === project && review.orb.id === orb.id) return true;
    if (orb.state === "unknown" && rowActions?.unknownActions) {
      return Boolean(rowActions.unknownActions.allowedByOrb[orb.id]?.length);
    }
    return (failedActionsFor(orb, rowActions)?.length ?? genericActionsFor(orb, rowActions).length)
      || (orb.state === "stopped" && rowActions?.stoppedActions?.allowedByOrb[orb.id]?.length);
  });
}

function OrbRowActions({ orb, project, rowActions }: {
  orb: OrbListItem;
  project: string;
  rowActions: RowActions;
}) {
  const deleteSelected = useRef(false);
  const unknown = rowActions.unknownActions;
  if (orb.state === "unknown" && unknown) {
    return <UnknownOrbActions orb={orb} project={project} allowedActions={unknown.allowedByOrb[orb.id] ?? []}
      onAction={unknown.onAction} />;
  }
  const failedAllowed = failedActionsFor(orb, rowActions);
  if (failedAllowed && rowActions.failedActions) {
    return <FailedOrbActions orb={orb} project={project} allowedActions={failedAllowed}
      onAction={rowActions.failedActions.onAction} />;
  }
  const stopped = orb.state === "stopped" ? rowActions.stoppedActions : undefined;
  const stoppedAllowed = stopped?.allowedByOrb[orb.id];
  const allowed = genericActionsFor(orb, rowActions);
  if (!allowed.length && !stoppedAllowed?.length) return null;

  const power = powerActions.filter(({ operation }) => allowed.includes(operation));
  const menu = menuActions.filter(({ operation }) => allowed.includes(operation));
  if (stoppedAllowed && !stoppedAllowed.length && !allowed.includes("startOrb")) return null;
  const choose = (operation: OrbRowAction["operation"]) => rowActions.onAction({ operation, project, orb: orb.id });
  const menuLabel = `Actions for ${orb.name}`;

  return <div className="orbs-row-actions">
    {power.map(({ operation, label, Icon }) =>
      <Button key={operation} data-operation={operation} className="orbs-row-power"
        aria-label={`${label} ${orb.name}`} data-hint={label} onClick={() => choose(operation)}>
        <Icon size={16} aria-hidden="true" />
      </Button>)}
    {stopped && stoppedAllowed ? <StoppedOrbActions orb={orb} project={project} config={stopped}
      allowedActions={stoppedAllowed} onStart={allowed.includes("startOrb") ? () => choose("startOrb") : undefined} /> : (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button className="orbs-row-menu-trigger" data-narrow-only={!menu.length || undefined}
          aria-label={menuLabel} data-hint="Actions">
          <EllipsisVertical size={16} aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="orbs-row-menu" aria-label={menuLabel} align="end" collisionPadding={12}
        onCloseAutoFocus={() => {
          if (!deleteSelected.current) return;
          deleteSelected.current = false;
          choose("delete");
        }}>
        {power.map(({ operation, label, Icon }) =>
          <DropdownMenuItem key={operation} data-narrow-only onSelect={() => choose(operation)}>
            <Icon size={16} aria-hidden="true" />{label}
          </DropdownMenuItem>)}
        {menu.map(({ operation, label, Icon }) =>
          <DropdownMenuItem key={operation} variant={operation === "delete" ? "destructive" : undefined}
            onSelect={() => {
              // Let the menu restore focus before the confirmation dialog captures its opener.
              if (operation === "delete") deleteSelected.current = true;
              else choose(operation);
            }}>
            <Icon size={16} aria-hidden="true" />{label}
          </DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
    )}
  </div>;
}

function OrbRowActionCell({ orb, project, rowActions }: {
  orb: OrbListItem;
  project: string;
  rowActions: RowActions;
}) {
  const review = rowActions.deleteOrb;
  return <td role="cell" className="orbs-row-action-cell">
    <OrbRowActions orb={orb} project={project} rowActions={rowActions} />
    {review?.projectId === project && review.orb.id === orb.id && <DeleteOrb state={review} />}
  </td>;
}

const columns = {
  name: "Name",
  status: "Status",
  image: "Image",
  size: "Size",
  privateIp: "Private IP",
  publicIp: "Pseudo public IP",
  node: "Node",
  created: "Created",
} as const;

type Column = keyof typeof columns;
const columnOrder = Object.keys(columns) as Column[];

type Props = {
  c1?: undefined;
  rowActions?: RowActions;
  request: ListOrbsInput;
  projectName: string;
  state: { kind: "loading" } | {
    kind: "ready";
    page: ListOrbsOutput;
    renderCells: (orb: OrbListItem) => Record<Column, ReactNode>;
  };
  /** Stable capacity for the displayed page, including during the read. */
  rowSlots: number;
  headingRef?: ReactRef<HTMLHeadingElement>;
  onBackToProject: (project: string) => void;
  onFilter: (request: ListOrbsInput) => void;
  /** Supply when the current account may open Create Orb. */
  onCreateOrb?: (project: string) => void;
  onReadGuide?: () => void;
};

type ExtraColumn = Exclude<Column, "name">;
type OrbTarget = { project: string; orbId: string };

type C1Props = Pick<Props, "request" | "projectName" | "headingRef" | "onBackToProject" | "onFilter" | "onCreateOrb" | "rowActions"> & {
  c1: {
    page: ListOrbsOutput;
    pageNumber: number;
    offset: number;
    previousToken?: string;
    pageSizes: readonly number[];
    nodes: readonly Ref[];
    /** Most recent stream event still relevant to this snapshot. The owner clears it after reconciliation. */
    event?: StreamEventsOutput;
    selectedIds: readonly string[];
    hiddenColumns: readonly ExtraColumn[];
    onColumnsChange: (columns: readonly ExtraColumn[]) => void;
    onOpenOrb: (target: OrbTarget) => void;
    selection?: {
      onChange: (target: { project: string; orbIds: readonly string[] }) => void;
      onOpenActions: (target: { project: string; orbIds: readonly string[] }) => void;
    };
    c3?: OrbBulkActionsState;
    statusFilter?: {
      control: ReactNode;
      clear: ReactNode;
      empty: ReactNode;
    };
  };
};

export function OrbsListFrame(props: Props | C1Props) {
  if (props.c1) return <PopulatedOrbsList {...props} />;
  return <OrbsListReadState {...props} />;
}

function OrbsListReadState({
  request, projectName, state, rowSlots, headingRef, onBackToProject, onFilter, onCreateOrb, onReadGuide, rowActions,
}: Props) {
  const loading = state.kind === "loading";
  const showRowActions = state.kind === "ready" && hasRowActions(state.page, request.project, rowActions);
  const firstOrb = state.kind === "ready" && state.page.total_size === 0 &&
    state.page.items.length === 0 && !state.page.next_page_token &&
    !request.page_token && !request.q && !request.state?.length && !request.node && !request.label?.length;
  const noResults = state.kind === "ready" && state.page.items.length === 0 &&
    Boolean(request.q || request.state?.length || request.node || request.label?.length || request.page_token);
  const search = useRef<HTMLInputElement>(null);
  const [announceLoading, setAnnounceLoading] = useState(false);

  // Populate the existing live region after it mounts. Re-rendering a pending read
  // leaves its text alone, including when the owner updates the filter draft.
  useEffect(() => setAnnounceLoading(loading), [loading]);

  const status = request.state?.map(value => value[0].toUpperCase() + value.slice(1)).join(", ");
  const chips = [
    { key: "state", caption: status && `Status: ${status}` },
    { key: "node", caption: request.node && `Node: ${request.node}` },
    { key: "label", caption: request.label?.length ? `Labels: ${request.label.join(", ")}` : undefined },
  ] as const;

  function changeFilters(input: ListOrbsInput) {
    search.current?.focus();
    onFilter(input);
  }

  function clearFilters() {
    const { project, page_size, order_by } = request;
    changeFilters({ project, page_size, order_by });
  }

  return <main className="orbs-list" data-first-orb={firstOrb || undefined} data-no-results={noResults || undefined}>
    <nav aria-label="Breadcrumb">
      <Button className="orbs-list-project" onClick={() => onBackToProject(request.project)}>{projectName}</Button>
      <span aria-hidden="true">›</span><span aria-current="page">Orbs</span>
    </nav>
    <header>
      <h1 ref={headingRef} tabIndex={-1}>
        <span className="services-menu-icon" data-service="orbs" aria-hidden="true" />Orbs
        {noResults && <span className="orbs-list-count">({state.page.total_size})</span>}
      </h1>
      {!firstOrb && !noResults && <Button className="orbs-list-create" aria-disabled={!onCreateOrb}
        aria-description={onCreateOrb ? undefined : "Requires a project member or owner."}
        onClick={() => onCreateOrb?.(request.project)}><span aria-hidden="true">+</span> Create Orb</Button>}
    </header>
    <p className="orbs-list-intro">Virtual machines in this project. Each Orb runs on one node.</p>
    {firstOrb ? <section className="orbs-list-panel orbs-list-empty" aria-label="Orb results">
      <EmptyState
        icon={<span className="services-menu-icon" data-service="orbs" />}
        title={`No Orbs in ${projectName} yet`}
        message="An Orb is a virtual machine. Pick an image and a size to create one."
        action={(onReadGuide || onCreateOrb) && <div className="orbs-list-empty-actions">
          {onReadGuide && <Button onClick={onReadGuide}>Read the guide</Button>}
          {onCreateOrb && <Button variant="primary" onClick={() => onCreateOrb(request.project)}>
            <span aria-hidden="true">+</span> Create Orb
          </Button>}
        </div>} />
    </section> : <section className="orbs-list-panel" aria-label="Orb results">
      {noResults && <div className="orbs-list-miss-actions">
        <Button aria-label="Refresh Orbs" title="Refresh Orbs" onClick={() => changeFilters(request)}>
          <RefreshCw size={16} aria-hidden="true" />
        </Button>
        <Button variant="primary" aria-disabled={!onCreateOrb}
          aria-description={onCreateOrb ? undefined : "Requires a project member or owner."}
          onClick={() => onCreateOrb?.(request.project)}><span aria-hidden="true">+</span> Create Orb</Button>
      </div>}
      <div className="orbs-list-tools">
        {!noResults && <div className="orbs-list-progress" data-loading={loading || undefined}>
          <Skeleton layout="status" label={loading && announceLoading ? "Loading Orbs…" : ""} />
        </div>}
        {noResults && <Search className="orbs-list-search-icon" size={16} aria-hidden="true" />}
        <Input ref={search} type="search" aria-label="Filter by name, IP or label" className="form-field-control"
          maxLength={128} value={request.q ?? ""} onChange={event => {
            onFilter({ ...request, q: event.target.value || undefined, page_token: undefined });
          }} />
        {noResults && <>
          {chips.map(({ key, caption }) => caption && <Button className="orbs-list-filter-chip" key={key}
            aria-label={`Remove filter: ${caption}`}
            onClick={() => changeFilters({ ...request, [key]: undefined, page_token: undefined })}>
            {caption} <X size={12} aria-hidden="true" />
          </Button>)}
          <Button className="orbs-list-clear-toolbar" onClick={clearFilters}>Clear filters</Button>
        </>}
      </div>
      <div className="orbs-list-rows" style={{ "--orb-row-slots": rowSlots } as CSSProperties}>
        <table role="table" aria-label="Orbs" aria-busy={loading}>
          <thead role="rowgroup"><tr role="row">
            {columnOrder.map(column => <th className={`orbs-column-${column}`} key={column}
              role="columnheader" scope="col">{columns[column]}</th>)}
            {showRowActions && <th className="orbs-column-actions" role="columnheader" scope="col" aria-label="Actions" />}
          </tr></thead>
          {state.kind === "loading"
            ? <tbody aria-hidden="true">{Array.from({ length: rowSlots }, (_, index) =>
                <tr key={index}>{columnOrder.map(column => <td key={column}>
                  <span className="orbs-list-cell-label">{columns[column]}</span>
                  <Skeleton layout="shape" className="orbs-list-placeholder" />
                </td>)}</tr>)}</tbody>
            : <tbody role="rowgroup">{state.page.items.map(orb => {
                const cells = state.renderCells(orb);
                return <tr role="row" key={orb.id}>{columnOrder.map(column => <td role="cell" key={column}>
                  <span className="orbs-list-cell-label" aria-hidden="true">{columns[column]}</span>
                  {cells[column]}
                </td>)}
                  {showRowActions && rowActions && <OrbRowActionCell orb={orb} project={request.project} rowActions={rowActions} />}
                </tr>;
              })}</tbody>}
        </table>
        {noResults && <EmptyState icon={<Search size={28} strokeWidth={1.6} />}
          title="No Orbs match these filters"
          message={request.q && status && !request.node && !request.label?.length && !request.page_token
            ? `Nothing named “${request.q}” has ${request.state?.length === 1 ? "the status" : "any of these statuses:"} ${status}.`
            : "Clear the applied filters to see the Orbs in this project."}
          action={<Button onClick={clearFilters}>Clear filters</Button>} />}
      </div>
    </section>}
  </main>;
}

export const orbStatuses = {
  pending: ["Pending", "info"],
  creating: ["Creating", "info"],
  running: ["Running", "success"],
  stopped: ["Stopped", "neutral"],
  unknown: ["Unknown", "warning"],
  failed: ["Failed", "error"],
  deleting: ["Deleting", "warning"],
} as const satisfies Record<WorkloadState, readonly [string, string]>;

const createdDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});
const capacity = new Intl.NumberFormat("en");

function PopulatedOrbsList({
  c1, request, projectName, headingRef, onBackToProject, onFilter, onCreateOrb, rowActions,
}: C1Props) {
  const { project, state = [], node = "", page_size = 50, order_by = "created_at desc" } = request;
  const { page, selection, selectedIds, hiddenColumns, event } = c1;
  const visible = columnOrder.filter(column => column === "name" || !hiddenColumns.includes(column));
  const ids = page.items.map(orb => orb.id);
  const selected = new Set(selectedIds);
  const selectedOnPage = ids.filter(id => selected.has(id)).length;
  const bulk = c1.c3 && selection && { state: c1.c3, target: { project, orbIds: selectedIds } };
  const showRowActions = hasRowActions(page, project, rowActions);
  const createdSort = order_by === "created_at desc" ? "descending"
    : ["created_at", "created_at asc"].includes(order_by) ? "ascending" : "none";
  const pageSizes = [...new Set([...c1.pageSizes, page_size])].sort((a, b) => a - b);
  const stale = event?.type === "resync" && (!event.project_id || event.project_id === project)
    || event?.project_id === project && event.type === "resource.changed"
      && "resource_type" in event.data && event.data.resource_type === "orb";

  function filter(patch: Partial<ListOrbsInput>) {
    onFilter({ ...request, ...patch, page_token: undefined });
  }

  function select(orbIds: readonly string[], checked: boolean) {
    const next = new Set(selectedIds);
    for (const id of orbIds) {
      if (checked) next.add(id);
      else next.delete(id);
    }
    selection?.onChange({ project, orbIds: [...next] });
  }

  return <main className="orbs-list orbs-populated">
    <nav aria-label="Breadcrumb">
      <Button className="orbs-list-project" onClick={() => onBackToProject(project)}>{projectName}</Button>
      <span aria-hidden="true">›</span><span aria-current="page">Orbs</span>
    </nav>
    <h1 ref={headingRef} tabIndex={-1}>
      <span className="services-menu-icon" data-service="orbs" aria-hidden="true" />Orbs
      <span className="orbs-list-count">({page.total_size})</span>
    </h1>
    <p className="orbs-list-intro">Virtual machines in this project. Each Orb runs on one node.</p>
    <section className="orbs-list-panel" aria-label="Orb results">
      <div className="orbs-populated-actions">
        <Button className="orbs-icon-button" aria-label="Refresh Orbs" title="Refresh Orbs" onClick={() => onFilter(request)}>
          <RefreshCw size={16} aria-hidden="true" />
        </Button>
        {bulk && selection ? <OrbBulkMenu key={project} {...bulk} onOpen={selection.onOpenActions} /> :
        <Button aria-disabled={!selection || !selectedIds.length}
          aria-description={!selection ? "Requires a project member or owner."
            : !selectedIds.length ? "Select one or more Orbs." : undefined}
          onClick={() => selection?.onOpenActions({ project, orbIds: selectedIds })}>
          Actions <ChevronDown size={14} aria-hidden="true" />
        </Button>}
        <Button variant="primary" aria-disabled={!onCreateOrb}
          aria-description={onCreateOrb ? undefined : "Requires a project member or owner."}
          onClick={() => onCreateOrb?.(project)}><Plus size={16} aria-hidden="true" /> Create Orb</Button>
      </div>
      {stale && <p className="orbs-populated-notice" role="status">Refresh Orbs to check for changes.</p>}
      <div className="orbs-populated-filters">
        <div className="orbs-populated-search">
          <Search size={16} aria-hidden="true" />
          <Input type="search" aria-label="Filter by name, IP or label" placeholder="Filter by name, IP or label"
            className="form-field-control" maxLength={128} value={request.q ?? ""}
            onChange={event => filter({ q: event.target.value || undefined })} />
        </div>
        {c1.statusFilter?.control ?? <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button aria-label="Filter by status">
              {state.length ? `Status (${state.length})` : "Status"} <ChevronDown size={14} aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {(Object.keys(orbStatuses) as WorkloadState[]).map(value =>
              <DropdownMenuCheckboxItem key={value} checked={state.includes(value)}
                onCheckedChange={checked => {
                  const next = checked ? [...state, value] : state.filter(item => item !== value);
                  filter({ state: next.length ? next : undefined });
                }}>{orbStatuses[value][0]}</DropdownMenuCheckboxItem>)}
          </DropdownMenuContent>
        </DropdownMenu>}
        <Select aria-label="Filter by node" value={node} onValueChange={value => filter({ node: value || undefined })}>
          <SelectItem value="">Node</SelectItem>
          {node && !c1.nodes.some(item => item.id === node) && <SelectItem value={node}>Unavailable node</SelectItem>}
          {c1.nodes.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
        </Select>
        {c1.statusFilter?.clear}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="orbs-icon-button orbs-columns" aria-label="Columns" title="Columns">
              <Columns3 size={16} aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {columnOrder.filter(column => column !== "name").map(column =>
              <DropdownMenuCheckboxItem key={column} checked={!hiddenColumns.includes(column)}
                onCheckedChange={checked => c1.onColumnsChange(checked
                  ? hiddenColumns.filter(item => item !== column) : [...hiddenColumns, column])}>
                {columns[column]}
              </DropdownMenuCheckboxItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {bulk && selectedIds.length > 0 && <OrbBulkToolbar {...bulk} />}
      <div className="orbs-populated-table">
        <table role="table" aria-label="Orbs">
          <thead role="rowgroup"><tr role="row">
            {selection && <th scope="col" role="columnheader" className="orbs-row-select">
              <Checkbox aria-label="Select Orbs on this page" disabled={!ids.length}
                checked={selectedOnPage === 0 ? false : selectedOnPage === ids.length || "indeterminate"}
                onCheckedChange={checked => select(ids, checked === true)} />
            </th>}
            {visible.map(column => <th key={column} role="columnheader" scope="col" className={`orbs-column-${column}`}
              aria-sort={column === "created" ? createdSort : undefined}>
              {column === "created" ? <Button className="orbs-text-button" aria-label="Sort by creation date"
                onClick={() => filter({ order_by: createdSort === "descending" ? "created_at asc" : "created_at desc" })}>
                Created {createdSort === "descending" && <ArrowDown size={12} aria-hidden="true" />}
                {createdSort === "ascending" && <ArrowUp size={12} aria-hidden="true" />}
              </Button> : columns[column]}
            </th>)}
            {showRowActions && <th className="orbs-column-actions" role="columnheader" scope="col" aria-label="Actions" />}
          </tr></thead>
          <tbody role="rowgroup">{page.items.map(orb => {
            const [status, variant] = orbStatuses[orb.state];
            const target = { project, orbId: orb.id };
            const cells: Record<Column, ReactNode> = {
              name: <Button className="orbs-text-button orbs-name" onClick={() => c1.onOpenOrb(target)}>{orb.name}</Button>,
              status: <StatusBadge variant={variant}>{status}</StatusBadge>,
              image: orb.image?.name ?? "—",
              size: <>{orb.size?.name ?? "Custom"} · {capacity.format(orb.millivcpu / 1000)} vCPU · {
                orb.ram_mib % 1024 ? `${capacity.format(orb.ram_mib)} MiB` : `${capacity.format(orb.ram_mib / 1024)} GiB`}</>,
              privateIp: orb.interface?.private_ip ? <code>{orb.interface.private_ip}</code> : "—",
              publicIp: orb.interface?.public_ip?.address ? <code>{orb.interface.public_ip.address}</code> : "—",
              node: orb.home_node.name,
              created: <time dateTime={orb.created_at}>{createdDate.format(new Date(orb.created_at))}</time>,
            };
            return <tr role="row" key={orb.id}>
              {selection && <td role="cell" className="orbs-row-select">
                <Checkbox aria-label={`Select ${orb.name}`} checked={selected.has(orb.id)}
                  onCheckedChange={checked => select([orb.id], checked === true)} />
              </td>}
              {visible.map(column => <td key={column} role="cell" className={`orbs-column-${column}`}>
                <span className="orbs-list-cell-label" aria-hidden="true">{columns[column]}</span>{cells[column]}
              </td>)}
              {showRowActions && rowActions && <OrbRowActionCell orb={orb} project={project} rowActions={rowActions} />}
            </tr>;
          })}</tbody>
        </table>
      </div>
      {c1.statusFilter?.empty}
      <footer className="orbs-populated-footer">
        <div>
          <span>Rows per page</span>
          <Select aria-label="Rows per page" value={page_size} onValueChange={value => filter({ page_size: Number(value) })}>
            {pageSizes.map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
          </Select>
        </div>
        <div>
          <span>{ids.length ? `${c1.offset + 1}–${c1.offset + ids.length}` : "0"} of {page.total_size}</span>
          <Button className="orbs-icon-button" aria-label="Previous page"
            disabled={!request.page_token || (c1.pageNumber > 2 && !c1.previousToken)}
            onClick={() => onFilter({ ...request, page_token: c1.previousToken })}><ChevronLeft size={16} aria-hidden="true" /></Button>
          <span className="orbs-current-page" aria-current="page" aria-label={`Page ${c1.pageNumber}`}>{c1.pageNumber}</span>
          <Button className="orbs-icon-button" aria-label="Next page" disabled={!page.next_page_token}
            onClick={() => onFilter({ ...request, page_token: page.next_page_token ?? undefined })}>
            <ChevronRight size={16} aria-hidden="true" />
          </Button>
        </div>
      </footer>
    </section>
  </main>;
}
