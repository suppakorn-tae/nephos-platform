// O6 is the Policies panel in the owner's Alerts view.
"use client";

import { useId, useRef, type ReactNode, type Ref } from "react";
import { ArrowDown, ArrowUp, Bell, ChevronLeft, ChevronRight, Columns3, Search } from "lucide-react";
import { NoPermission } from "../../../components/feedback/no-permission.tsx";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state.tsx";
import { Button } from "../../../components/ui/button.tsx";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Switch } from "../../../components/ui/switch.tsx";
import type { Page } from "../../../data/contract";
import { BuiltInAlertActions } from "./built-in-alert-actions.tsx";
import { CustomAlertActions, type AlertPolicyRow, type CustomAlertCommand } from "./custom-alert-actions.tsx";
import "./alerts-incidents.css";
import "./alerts-policies.css";

const columns = { condition: "Condition", scope: "Applies to", open: "Open", enabled: "On" } as const;
export type PolicyColumn = keyof typeof columns;
const columnKeys = Object.keys(columns) as PolicyColumn[];
const pageSizes = [10, 25, 50, 100];

export type PolicyQuery = {
  /** A view filter applied by the owner. listAlertPolicies has no q parameter. */
  filter: string;
  order_by: "name" | "name desc";
  page_size: number;
};

type PolicyCommand = CustomAlertCommand | "getAlertPolicy" | "listIncidents";
export type PolicyListRow = AlertPolicyRow & {
  conditionLabel?: string;
  appliesTo?: string;
  openIncidents?: number;
  allowedCommands: readonly PolicyCommand[];
  pending?: boolean;
};

type PolicyTarget = { projectId: string; policyId: string };
export type PolicyAction = PolicyTarget & (
  | { kind: "getAlertPolicy" | "listIncidents" | "previewAlertPolicy" | "edit" | "reviewDeletion" | "refreshPolicy" }
  | { kind: "setEnabled"; enabled: boolean }
);

type State =
  | {
    kind: "ready";
    result: Page & { items: readonly PolicyListRow[] };
    query: PolicyQuery;
    hiddenColumns: readonly PolicyColumn[];
    selectedPolicyId?: string;
    previousPageToken?: string;
    pageNumber: number;
    offset: number;
    /** Keep the affected writes locked until the owner refreshes and reviews the policy. */
    stalePolicy?: { id: string; name: string; requestId?: string; refreshing?: boolean };
  }
  | { kind: "loading" }
  | { kind: "denied" | "error"; instruction: string; requestId?: string };

type Props = {
  projectId: string;
  state: State;
  headingRef?: Ref<HTMLHeadingElement>;
  /** The owner rechecks authorization and supplies If-Match for writes. */
  onAction: (action: PolicyAction) => void;
  onQueryChange: (query: PolicyQuery) => void;
  onColumnChange: (column: PolicyColumn, visible: boolean) => void;
  onPage: (token: string) => void;
  onRetry: () => void;
  onExit: () => void;
};

function PolicyRow({ row, projectId, selected, stale, visibleColumns, onAction }: {
  row: PolicyListRow;
  projectId: string;
  selected: boolean;
  stale: boolean;
  visibleColumns: readonly PolicyColumn[];
  onAction: Props["onAction"];
}) {
  const scope = { projectId, policyId: row.id };
  const locked = stale || row.pending;
  const canToggle = row.allowedCommands.includes("updateAlertPolicy");
  const canViewIncidents = row.allowedCommands.includes("listIncidents");
  const setEnabled = (enabled: boolean) => {
    if (canToggle && !locked) onAction({ ...scope, kind: "setEnabled", enabled });
  };
  const cells: Record<PolicyColumn, ReactNode> = {
    condition: row.conditionLabel ?? "—",
    scope: row.appliesTo ?? "—",
    open: row.openIncidents ?? "—",
    enabled: <Switch checked={row.enabled} aria-label={`Enabled for ${row.name}`}
      disabled={!canToggle} aria-disabled={locked || undefined} onCheckedChange={setEnabled} />,
  };
  const customCommands = row.allowedCommands.filter((command): command is CustomAlertCommand =>
    command === "previewAlertPolicy" || (!locked && (command === "updateAlertPolicy" || command === "deleteAlertPolicy")),
  );

  return <tr role="row" data-policy={row.id} data-selected={selected || undefined}>
    <th scope="row" role="rowheader">
      {row.allowedCommands.includes("getAlertPolicy")
        ? <Button className="o5-plain o5-link" aria-current={selected || undefined}
          onClick={() => onAction({ ...scope, kind: "getAlertPolicy" })}>{row.name}</Button>
        : row.name}
    </th>
    {visibleColumns.map(column => <td role="cell" key={column} data-column={column} data-label={columns[column]}>
      {cells[column]}
    </td>)}
    <td role="cell" className="o5-row-actions">
      {row.built_in !== null
        ? <BuiltInAlertActions projectId={projectId} policy={row} togglePending={Boolean(locked)}
          allowedCommands={row.allowedCommands.filter(command => command === "listIncidents" || command === "updateAlertPolicy")}
          onCommand={intent => {
            if (intent.command === "updateAlertPolicy") setEnabled(intent.enabled);
            else onAction({ ...scope, kind: "listIncidents" });
          }} />
        : <div>
          {canViewIncidents && <Button className="o5-plain" aria-label={`Incidents for ${row.name}`}
            onClick={() => onAction({ ...scope, kind: "listIncidents" })}>
            <Bell size={14} aria-hidden="true" /> Incidents
          </Button>}
          <CustomAlertActions projectId={projectId} policy={row} allowedCommands={customCommands}
            onCommand={({ command }) => onAction({
              ...scope,
              kind: command === "updateAlertPolicy" ? "edit" : command === "deleteAlertPolicy" ? "reviewDeletion" : command,
            })} />
        </div>}
    </td>
  </tr>;
}

export function AlertsPoliciesPanel({
  projectId, state, headingRef, onAction, onQueryChange, onColumnChange, onPage, onRetry, onExit,
}: Props) {
  const headingId = useId();

  if (state.kind === "denied") return <NoPermission access={{
    ...state, kind: "denied", exit: { label: "Back to incidents", onExit },
  }} children={null} />;

  const ready = state.kind === "ready" ? state : undefined;
  return <section className="o5-panel o6-panel" aria-labelledby={headingId} aria-busy={state.kind === "loading"}>
    <header>
      <h2 id={headingId} ref={headingRef} tabIndex={-1}>
        Policies{ready && <span> ({ready.result.total_size})</span>}
      </h2>
    </header>
    {state.kind === "loading" && <Skeleton label="Loading policies…" />}
    {state.kind === "error" && <ErrorState title="Alert policies failed to load." instruction={state.instruction}
      requestId={state.requestId} action={<Button onClick={onRetry}>Retry</Button>} />}
    {ready && <PolicyList projectId={projectId} state={ready} headingId={headingId}
      onAction={onAction} onQueryChange={onQueryChange} onColumnChange={onColumnChange} onPage={onPage} />}
  </section>;
}

function PolicyList({ projectId, state, headingId, onAction, onQueryChange, onColumnChange, onPage }: Pick<Props,
  "projectId" | "onAction" | "onQueryChange" | "onColumnChange" | "onPage"
> & { state: Extract<State, { kind: "ready" }>; headingId: string }) {
  const pageSizeId = useId();
  const filterRef = useRef<HTMLInputElement>(null);
  const { query, result, previousPageToken, offset, pageNumber, hiddenColumns, selectedPolicyId, stalePolicy } = state;
  const visibleColumns = columnKeys.filter(column => !hiddenColumns.includes(column));
  const ascending = query.order_by === "name";
  const clear = () => {
    onQueryChange({ ...query, filter: "" });
    filterRef.current?.focus();
  };
  return <>
    <div className="o5-tools">
      <div className="o5-search">
        <Search size={16} aria-hidden="true" />
        <Input ref={filterRef} className="form-field-control" type="search" aria-label="Filter policies"
          placeholder="Filter policies" value={query.filter}
          onChange={event => onQueryChange({ ...query, filter: event.target.value })} />
      </div>
      {query.filter && <Button className="o5-plain o5-link" onClick={clear}>Clear filters</Button>}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button className="o5-plain o5-icon o5-columns" aria-label="Choose policy columns">
            <Columns3 size={16} aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" collisionPadding={8} className="o5-columns-menu">
          {columnKeys.map(column => <DropdownMenuCheckboxItem key={column}
            checked={!hiddenColumns.includes(column)} onSelect={event => event.preventDefault()}
            onCheckedChange={checked => onColumnChange(column, checked)}>
            {columns[column]}
          </DropdownMenuCheckboxItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
    {stalePolicy && <ErrorState title={`${stalePolicy.name} changed.`}
      instruction="Refresh the policy and review its current settings before trying again."
      requestId={stalePolicy.requestId}
      action={<Button pending={stalePolicy.refreshing} onClick={() => onAction({
        projectId, policyId: stalePolicy.id, kind: "refreshPolicy",
      })}>Refresh policy</Button>} />}
    {result.items.length ? <table role="table" aria-labelledby={headingId}>
      <thead role="rowgroup"><tr role="row">
        <th scope="col" role="columnheader" aria-sort={ascending ? "ascending" : "descending"}>
          <Button className="o5-plain o5-sort" onClick={() => onQueryChange({
            ...query, order_by: ascending ? "name desc" : "name",
          })}>
            Policy{ascending ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" />}
          </Button>
        </th>
        {visibleColumns.map(column => <th key={column} scope="col" role="columnheader" data-column={column}>
          {columns[column]}
        </th>)}
        <th scope="col" role="columnheader" aria-label="Actions" />
      </tr></thead>
      <tbody role="rowgroup">{result.items.map(row => <PolicyRow key={row.id} row={row} projectId={projectId}
        visibleColumns={visibleColumns} selected={row.id === selectedPolicyId}
        stale={row.id === stalePolicy?.id} onAction={onAction} />)}</tbody>
    </table> : <EmptyState title="No alert policies"
      message={query.filter ? "No policies match your filter." : "There are no alert policies in this project."} />}
    <footer>
      <div className="o5-page-size">
        <Label htmlFor={pageSizeId}>Rows per page</Label>
        <Select id={pageSizeId} value={query.page_size} onValueChange={value =>
          onQueryChange({ ...query, page_size: Number(value) })}>
          {[...new Set([...pageSizes, query.page_size])].sort((a, b) => a - b)
            .map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
        </Select>
      </div>
      <div className="o5-pages" role="group" aria-label="Policy pages">
        <span>{result.items.length ? `${offset + 1}–${offset + result.items.length}` : "0"} of {result.total_size}</span>
        <Button className="o5-plain o5-icon" aria-label="Previous page" aria-disabled={!previousPageToken}
          onClick={() => { if (previousPageToken) onPage(previousPageToken); }}>
          <ChevronLeft size={16} aria-hidden="true" />
        </Button>
        <span className="o5-page" aria-current="page" aria-label={`Page ${pageNumber}`}>{pageNumber}</span>
        <Button className="o5-plain o5-icon" aria-label="Next page" aria-disabled={!result.next_page_token}
          onClick={() => { if (result.next_page_token) onPage(result.next_page_token); }}>
          <ChevronRight size={16} aria-hidden="true" />
        </Button>
      </div>
    </footer>
  </>;
}
