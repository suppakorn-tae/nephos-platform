// O5 renders the owner's Alerts page: the incidents tab of listIncidents hands row, filter and paging intents back.
"use client";

import { useId, useRef, type ReactNode, type Ref as ReactRef } from "react";
import {
  ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, Columns3, Eye, Info, Plus, RefreshCw, Search, TriangleAlert, X,
} from "lucide-react";
import { RouteShell } from "../../../components/route-shell.tsx";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state.tsx";
import { NoPermission } from "../../../components/feedback/no-permission.tsx";
import { Button } from "../../../components/ui/button.tsx";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { StatusBadge } from "../../../components/ui/status-badge.tsx";
import type { Page, Ref } from "../../../data/contract";
import "../../account/services-menu.css";
import "./alerts-incidents.css";

// Local projection of the API's Incident and IncidentList. Replace with the generated types when the web bindings include them.
export type IncidentListRow = {
  id: string;
  kind: string;
  severity: "info" | "warning" | "critical";
  policy?: Ref | null;
  resource?: Ref | null;
  message: string;
  status: "open" | "acknowledged" | "resolved";
  raised_at: string;
  resolved_at?: string | null;
};
export type IncidentListPage = Page & { items: readonly IncidentListRow[] };

export type AlertsTab = "incidents" | "policies";

// The owner's scoped query for listIncidents: q, status[], order_by, page_size and page_token.
export type IncidentsQuery = {
  q: string;
  status: "" | IncidentListRow["status"];
  order_by: "message" | "message desc";
  page_size: number;
};

// The applied since/until window. The owner keeps removable chips for applied criteria only.
export type TimeWindow = { label: string; since: string; until?: string };

export type AlertsAction = { project: string } & (
  | { kind: "exit" }
  | { kind: "openMonitoring" }
  | { kind: "createPolicy" }
  | { kind: "refresh" }
  | { kind: "openIncident"; incidentId: string }
  | { kind: "acknowledgeIncident"; incidentId: string }
  | { kind: "openResource"; incidentId: string; resourceId: string }
);

type Ready = {
  kind: "ready";
  result: IncidentListPage;
  query: IncidentsQuery;
  timeWindow: TimeWindow | null;
  pageNumber: number;
  offset: number;
  previousPageToken?: string;
  hiddenColumns: readonly IncidentColumn[];
  /** The Incidents tab badge: the owner's count of open incidents. */
  openIncidents: number;
  /** The owner checks createAlertPolicy and acknowledgeIncident (member) before mounting the action. */
  canCreatePolicy: boolean;
  canAcknowledge: boolean;
};
type State = Ready | { kind: "loading" } | { kind: "denied"; instruction: string }
  | { kind: "error"; instruction: string; requestId?: string };

type Props = {
  project: string;
  projectName: string;
  state: State;
  tab: AlertsTab;
  /** The owner renders the O6 policies table when that screen lands; O5 owns the tab strip. */
  policiesPanel?: ReactNode;
  /** The owner's clock for relative labels; defaults to now. */
  now?: Date;
  headingRef?: ReactRef<HTMLHeadingElement>;
  onAction: (action: AlertsAction) => void;
  onTabChange: (tab: AlertsTab) => void;
  onQueryChange: (query: IncidentsQuery) => void;
  onClearFilters: () => void;
  onRemoveTimeWindow: () => void;
  onColumnChange: (column: IncidentColumn, visible: boolean) => void;
  onPage: (token: string) => void;
};

const columns = {
  policy: "Policy", resource: "Resource", started: "Started", duration: "Duration", status: "Status",
} as const;
export type IncidentColumn = keyof typeof columns;
const columnKeys = Object.keys(columns) as IncidentColumn[];
const pageSizes = [10, 25, 50, 100];

const statusVariant = { open: "warning", acknowledged: "info", resolved: "success" } as const;
const statusLabel = { open: "Open", acknowledged: "Acknowledged", resolved: "Resolved" } as const;

function sameLocalDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayMonth = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });

// Mirrors the design copy "Today, 14:08"; older rows keep their date beside the time.
function startedLabel(value: string, now: Date) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Unknown";
  const time = clock.format(date);
  return sameLocalDay(date, now) ? `Today, ${time}` : `${dayMonth.format(date)}, ${time}`;
}

// The design counts a continuous breach in whole hours and minutes. A resolved row stops at resolution.
function durationLabel(row: IncidentListRow, now: Date) {
  const start = Date.parse(row.raised_at);
  const end = row.resolved_at ? Date.parse(row.resolved_at) : now.getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end)) return "Unknown";
  const minutes = Math.max(0, Math.floor((end - start) / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} h ${String(minutes % 60).padStart(2, "0")} min` : `${minutes} min`;
}

function SeverityIcon({ severity }: { severity: IncidentListRow["severity"] }) {
  if (severity === "info") return <Info size={14} aria-hidden="true" className="o5-severity-info" />;
  return <TriangleAlert size={14} aria-hidden="true"
    className={severity === "critical" ? "o5-severity-critical" : "o5-severity-warning"} />;
}

export function AlertsIncidentsView({
  project, projectName, state, tab, policiesPanel, now, headingRef,
  onAction, onTabChange, onQueryChange, onClearFilters, onRemoveTimeWindow, onColumnChange, onPage,
}: Props) {
  const headingId = useId();
  const pageSizeId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const clockNow = now ?? new Date();
  const exit = () => onAction({ kind: "exit", project });
  const refresh = () => onAction({ kind: "refresh", project });
  const access = state.kind === "denied"
    ? { ...state, exit: { label: "Back to project", onExit: exit } }
    : { kind: "allowed" } as const;
  const filtered = state.kind === "ready"
    && Boolean(state.query.q || state.query.status || state.timeWindow);
  const ascending = state.kind === "ready" && state.query.order_by === "message";

  return <RouteShell scope="public" className="o5">
    <nav aria-label="Breadcrumb">
      <Button className="o5-plain o5-link" onClick={exit}>{projectName}</Button>
      <span aria-hidden="true">›</span>
      <Button className="o5-plain o5-link" onClick={() => onAction({ kind: "openMonitoring", project })}>Monitoring</Button>
      <span aria-hidden="true">›</span>
      <span aria-current="page">Alerts</span>
    </nav>
    <div className="o5-heading">
      <h1 ref={headingRef} tabIndex={-1}>
        <span className="services-menu-icon" data-service="monitoring" aria-hidden="true" />
        Alerts
      </h1>
      {state.kind === "ready" && <Button variant="primary" aria-disabled={!state.canCreatePolicy}
        onClick={() => onAction({ kind: "createPolicy", project })}>
        <Plus size={16} aria-hidden="true" /> Create policy
      </Button>}
    </div>
    <p className="o5-intro">Problems in {projectName}. They ring the bell; other channels come later.</p>
    <nav className="o5-tabs" aria-label="Alerts views">
      <Button aria-current={tab === "incidents" ? "page" : undefined} onClick={() => onTabChange("incidents")}>
        Incidents{state.kind === "ready" && <span className="o5-tab-count"> {state.openIncidents}</span>}
      </Button>
      <Button aria-current={tab === "policies" ? "page" : undefined} onClick={() => onTabChange("policies")}>
        Policies
      </Button>
    </nav>
    {tab === "policies" ? <div className="o5-policies">{policiesPanel}</div> : (
      <NoPermission access={access}>
        <section className="o5-panel" aria-labelledby={headingId} aria-busy={state.kind === "loading"}>
          <header>
            <h2 id={headingId}>
              Incidents{state.kind === "ready" && <span> ({state.result.total_size})</span>}
            </h2>
            {state.kind === "ready" && <Button className="o5-plain o5-icon" aria-label="Refresh incidents" onClick={refresh}>
              <RefreshCw size={16} aria-hidden="true" />
            </Button>}
          </header>
          {state.kind === "loading" && <Skeleton label={`Loading incidents in ${projectName}…`} />}
          {state.kind === "error" && <ErrorState title="Alerts failed to load." instruction={state.instruction}
            requestId={state.requestId} action={<Button onClick={refresh}>Retry</Button>} />}
          {state.kind === "ready" && <>
            <div className="o5-tools">
              <div className="o5-search">
                <Search size={16} aria-hidden="true" />
                <Input ref={searchRef} className="form-field-control" type="search" aria-label="Filter incidents"
                  placeholder="Filter incidents" maxLength={128} value={state.query.q}
                  onChange={event => onQueryChange({ ...state.query, q: event.target.value })} />
              </div>
              <Select aria-label="Status" value={state.query.status} onValueChange={value => {
                if (value === "" || value === "open" || value === "acknowledged" || value === "resolved")
                  onQueryChange({ ...state.query, status: value });
              }}>
                <SelectItem value="">Status</SelectItem>
                <SelectItem value="open">Open</SelectItem>
                <SelectItem value="acknowledged">Acknowledged</SelectItem>
                <SelectItem value="resolved">Resolved</SelectItem>
              </Select>
              {state.timeWindow && <span className="o5-chip">
                {state.timeWindow.label}
                <Button className="o5-plain o5-chip-remove" aria-label={`Remove ${state.timeWindow.label} filter`}
                  onClick={onRemoveTimeWindow}>
                  <X size={12} aria-hidden="true" />
                </Button>
              </span>}
              {filtered && <Button className="o5-plain o5-link" onClick={() => {
                onClearFilters();
                searchRef.current?.focus();
              }}>Clear filters</Button>}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button className="o5-plain o5-icon o5-columns" aria-label="Choose columns">
                    <Columns3 size={16} aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" collisionPadding={8} className="o5-columns-menu">
                  {columnKeys.map(column =>
                    <DropdownMenuCheckboxItem key={column} checked={!state.hiddenColumns.includes(column)}
                      onSelect={event => event.preventDefault()}
                      onCheckedChange={checked => onColumnChange(column, checked)}>
                      {columns[column]}
                    </DropdownMenuCheckboxItem>)}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            {state.result.items.length > 0 ? <table role="table" aria-labelledby={headingId}>
              <thead role="rowgroup"><tr role="row">
                <th scope="col" role="columnheader" data-column="alert" aria-sort={ascending ? "ascending" : "descending"}>
                  <Button className="o5-plain o5-sort" onClick={() => onQueryChange({
                    ...state.query, order_by: ascending ? "message desc" : "message",
                  })}>
                    Alert{ascending ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" />}
                  </Button>
                </th>
                {columnKeys.filter(column => !state.hiddenColumns.includes(column))
                  .map(column => <th scope="col" role="columnheader" key={column} data-column={column}>
                    {columns[column]}
                  </th>)}
                <th scope="col" role="columnheader" aria-label="Actions" />
              </tr></thead>
              <tbody role="rowgroup">{state.result.items.map(row => {
                const resource = row.resource;
                const cells: Record<IncidentColumn, ReactNode> = {
                  policy: row.policy?.name ?? "—",
                  resource: resource
                    ? <Button className="o5-plain o5-link"
                      aria-label={`Open ${resource.name} for ${row.message}`}
                      onClick={() => onAction({
                        kind: "openResource", project, incidentId: row.id, resourceId: resource.id,
                      })}>{resource.name}</Button>
                    : "—",
                  started: <time dateTime={row.raised_at}>{startedLabel(row.raised_at, clockNow)}</time>,
                  duration: durationLabel(row, clockNow),
                  status: <StatusBadge variant={statusVariant[row.status]}>{statusLabel[row.status]}</StatusBadge>,
                };
                return <tr role="row" key={row.id} data-incident={row.id}>
                  <th scope="row" role="rowheader">
                    <SeverityIcon severity={row.severity} /> {row.message}
                  </th>
                  {columnKeys.filter(column => !state.hiddenColumns.includes(column))
                    .map(column => <td role="cell" key={column} data-column={column}
                      data-label={columns[column]}>{cells[column]}</td>)}
                  <td role="cell" className="o5-row-actions">
                    <div>
                      <Button className="o5-plain" aria-label={`Details for ${row.message}`}
                        onClick={() => onAction({ kind: "openIncident", project, incidentId: row.id })}>
                        <Eye size={14} aria-hidden="true" /> Details
                      </Button>
                      {row.status === "open" && state.canAcknowledge &&
                        <Button className="o5-plain" aria-label={`Acknowledge ${row.message}`}
                          onClick={() => onAction({ kind: "acknowledgeIncident", project, incidentId: row.id })}>
                          <Check size={14} aria-hidden="true" /> Acknowledge
                        </Button>}
                    </div>
                  </td>
                </tr>;
              })}</tbody>
            </table> : <EmptyState title="No incidents"
              message={filtered ? `No incidents in ${projectName} match your filters.` : `No incidents in ${projectName}.`}
              action={filtered ? <Button className="o5-plain o5-link" onClick={() => {
                onClearFilters();
                searchRef.current?.focus();
              }}>Clear filters</Button> : undefined} />}
            <footer>
              <div className="o5-page-size">
                <Label htmlFor={pageSizeId}>Rows per page</Label>
                <Select id={pageSizeId} value={state.query.page_size} onValueChange={value => onQueryChange({
                  ...state.query, page_size: Number(value),
                })}>
                  {[...new Set([...pageSizes, state.query.page_size])].sort((a, b) => a - b)
                    .map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
                </Select>
              </div>
              <div className="o5-pages" role="group" aria-label="Incident pages">
                <span>{state.result.items.length > 0
                  ? `${state.offset + 1}–${state.offset + state.result.items.length}` : "0"} of {state.result.total_size}</span>
                <Button className="o5-plain o5-icon" aria-label="Previous page"
                  aria-disabled={state.previousPageToken === undefined}
                  onClick={() => { if (state.previousPageToken !== undefined) onPage(state.previousPageToken); }}>
                  <ChevronLeft size={16} aria-hidden="true" />
                </Button>
                <span className="o5-page" aria-current="page" aria-label={`Page ${state.pageNumber}`}>{state.pageNumber}</span>
                <Button className="o5-plain o5-icon" aria-label="Next page"
                  aria-disabled={!state.result.next_page_token}
                  onClick={() => { if (state.result.next_page_token) onPage(state.result.next_page_token); }}>
                  <ChevronRight size={16} aria-hidden="true" />
                </Button>
              </div>
            </footer>
          </>}
        </section>
      </NoPermission>
    )}
  </RouteShell>;
}
