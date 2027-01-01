// Renders A22 from the owner's authorized cluster audit page and emits view actions.
"use client";

import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, Download, History, Search, X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { ErrorState, EmptyState, Skeleton } from "../../../components/feedback/read-state";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import { Input } from "../../../components/ui/input";
import { Select, SelectItem } from "../../../components/ui/select";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { AuditEvent, Page, Problem, Ref } from "../../../data/contract";
import "./audit-log.css";

// listClusterAuditEvents returns AuditEventList. Project names are resolved by the owner.
type AuditRow = AuditEvent & { projectName?: string };
type AuditPage = Page & { items: AuditRow[] };
type Range = { label: string; since?: string; until?: string };
type Filters = { q: string; actor: string; project: string; range?: Range };
type Read =
  | { kind: "ready"; page: AuditPage }
  | { kind: "loading" }
  | { kind: "denied" | "error"; requestId?: Problem["request_id"] };

const optionalColumns = { who: "Who", action: "Action", project: "Project", details: "Details" } as const;
type OptionalColumn = keyof typeof optionalColumns;

export type AuditLogProps = {
  read: Read;
  filters: Filters;
  actors: readonly Ref[];
  projects: readonly Ref[];
  timeZone: string;
  order: "ascending" | "descending";
  pagination: {
    number: number;
    offset: number;
    pageSize: number;
    pageSizes: readonly number[];
    previous?: { token?: string };
  };
  selectedId?: AuditEvent["id"];
  hiddenColumns: readonly OptionalColumn[];
  onFiltersChange?: (filters: Filters) => void;
  onPageSizeChange?: (size: number) => void;
  onPageChange?: (token?: string) => void;
  onSelect?: (id: AuditEvent["id"]) => void;
  onColumnsChange?: (hidden: OptionalColumn[]) => void;
  onRetry?: () => void;
  onExport?: () => void;
};

const actions = {
  create: { label: "Created", tone: "success" },
  update: { label: "Changed", tone: "info" },
  delete: { label: "Removed", tone: "error" },
} as const;

// The calendar day a timestamp falls on in the given timeZone, keyed "YYYY-MM-DD".
function dayInZone(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

// Mirrors the design copy: "Today, 14:13", "Yesterday, 22:10", "16 Dec, 11:30". The
// same-day and previous-day comparison follows A11's lastSignInLabel — the same
// calendar day, then the day before — evaluated in the timeZone this column displays,
// because cluster audit timestamps belong to the owner's clock, not the browser's.
function whenLabel(at: string, now: Date, timeZone: string, absolute: Intl.DateTimeFormat) {
  const date = new Date(at);
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false });
  const today = dayInZone(now, timeZone);
  if (dayInZone(date, timeZone) === today) return "Today, " + clock.format(date);
  const [year, month, day] = today.split("-").map(Number);
  const yesterday = new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
  if (dayInZone(date, timeZone) === yesterday) return "Yesterday, " + clock.format(date);
  return absolute.format(date);
}

export function AuditLog({
  read, filters, actors, projects, timeZone, order, pagination, selectedId, hiddenColumns,
  onFiltersChange, onPageSizeChange, onPageChange, onSelect, onColumnsChange, onRetry, onExport,
}: AuditLogProps) {
  const eventsId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);

  const page = read.kind === "ready" ? read.page : undefined;
  const filtered = !!(filters.q || filters.actor || filters.project || filters.range);
  const filterEnabled = !!onFiltersChange && read.kind !== "denied";
  const now = new Date();
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });
  const zone = /^[+-]/.test(timeZone)
    ? new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "shortOffset" })
      .formatToParts(0).find(part => part.type === "timeZoneName")?.value.replace("GMT", "UTC")
    : timeZone;
  const columnLabels = { when: `When (${zone ?? timeZone})`, ...optionalColumns, resource: "Resource" };
  const orderOfColumns = ["when", "who", "action", "resource", "project", "details"] as const;
  const columns = orderOfColumns.filter(column =>
    column === "when" || column === "resource" || !hiddenColumns.includes(column));
  const SortIcon = order === "descending" ? ArrowDown : ArrowUp;

  function move(token?: string) {
    heading.current?.focus();
    onPageChange?.(token);
  }

  return <RouteShell scope="public" className="audit-log">
    <nav aria-label="Breadcrumb">
      <a href="/admin/overview/">Cluster</a> <span aria-hidden="true">›</span> <span aria-current="page">Audit log</span>
    </nav>
    <h1 ref={heading} tabIndex={-1}><History aria-hidden="true" size={20} /> Audit log</h1>
    <p>Who created, changed or deleted what across the cluster, and when.</p>

    <section className="audit-panel" aria-labelledby={eventsId}>
      <header className="audit-panel-header">
        <h2 id={eventsId}>Events {page && <span>({page.total_size})</span>}</h2>
        <Button className="audit-icon" aria-label="Export audit events" title={onExport ? "Export audit events" : "Export unavailable"}
          disabled={!page?.items.length || !onExport} onClick={onExport}>
          <Download size={16} aria-hidden="true" />
        </Button>
      </header>
      {read.kind !== "denied" && <div className="audit-filters">
        <div className="audit-search">
          <Search size={15} aria-hidden="true" />
          <Input ref={search} className="form-field-control" aria-label="Filter by resource or detail" placeholder="Filter by resource or detail"
            value={filters.q} readOnly={!filterEnabled}
            onChange={event => onFiltersChange?.({ ...filters, q: event.target.value })} />
        </div>
        <Select aria-label="Who" value={filters.actor} disabled={!filterEnabled}
          onValueChange={actor => onFiltersChange?.({ ...filters, actor })}>
          <SelectItem value="">Who</SelectItem>
          {actors.map(actor => <SelectItem key={actor.id} value={actor.id}>{actor.name}</SelectItem>)}
        </Select>
        <Select aria-label="Project" value={filters.project} disabled={!filterEnabled}
          onValueChange={project => onFiltersChange?.({ ...filters, project })}>
          <SelectItem value="">Project</SelectItem>
          {projects.map(project => <SelectItem key={project.id} value={project.id}>{project.name}</SelectItem>)}
        </Select>
        {filters.range && <Button className="audit-range" disabled={!filterEnabled}
          aria-label={`Remove time filter: ${filters.range.label}`} onClick={() => {
            search.current?.focus();
            onFiltersChange?.({ ...filters, range: undefined });
          }}>
          {filters.range.label} <X size={12} aria-hidden="true" />
        </Button>}
        {filtered && <Button className="audit-text-button" disabled={!filterEnabled} onClick={() => {
          heading.current?.focus();
          onFiltersChange?.({ q: "", actor: "", project: "" });
        }}>Clear filters</Button>}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="audit-icon audit-columns" aria-label="Choose columns" disabled={!onColumnsChange}>
              <Columns3 size={16} aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {(Object.keys(optionalColumns) as OptionalColumn[]).map(column =>
              <DropdownMenuCheckboxItem key={column} checked={!hiddenColumns.includes(column)}
                onCheckedChange={visible => onColumnsChange?.(visible
                  ? hiddenColumns.filter(item => item !== column) : [...hiddenColumns, column])}>
                {optionalColumns[column]}
              </DropdownMenuCheckboxItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>}

      {read.kind === "loading" && <Skeleton label="Loading audit events…" />}
      {(read.kind === "denied" || read.kind === "error") && <ErrorState
        title="Could not load audit events"
        instruction={read.kind === "denied" ? "You need cluster administrator access to view the audit log."
          : "Try loading the audit events again."}
        requestId={read.requestId}
        action={read.kind === "error" && onRetry && <Button onClick={() => {
          heading.current?.focus();
          onRetry();
        }}>Retry</Button>} />}

      {page && <>
        {page.items.length ? <table role="table" aria-labelledby={eventsId}>
          <thead role="rowgroup"><tr role="row">{columns.map(column =>
            <th role="columnheader" scope="col" key={column} data-column={column}
              aria-sort={column === "when" ? order : undefined}>
              {columnLabels[column]} {column === "when" && <SortIcon size={12} aria-hidden="true" />}
            </th>)}</tr></thead>
          <tbody role="rowgroup">{page.items.map(event => {
            const action = actions[event.action];
            const stamp = Date.parse(event.at);
            const type = event.resource_type.replaceAll("_", " ");
            const resource = `${type.charAt(0).toUpperCase()}${type.slice(1)} ${event.resource_name || event.resource_id}`;
            const values: Record<typeof columns[number], ReactNode> = {
              when: Number.isFinite(stamp) ? <time dateTime={event.at}>
                {whenLabel(event.at, now, timeZone, time)}
              </time> : "Unavailable",
              who: event.actor.name,
              action: <StatusBadge variant={action.tone}>{action.label}</StatusBadge>,
              resource: onSelect ? <Button className="audit-text-button"
                aria-current={event.id === selectedId ? "true" : undefined}
                onClick={() => onSelect(event.id)}>{resource}</Button> : resource,
              project: event.projectName || event.project_id || "—",
              details: event.summary || "—",
            };
            return <tr role="row" key={event.id} data-selected={event.id === selectedId || undefined}>
              {columns.map(column => <td role="cell" key={column}>
                <span className="audit-cell-label" aria-hidden="true">{columnLabels[column]}</span>
                <div>{values[column]}</div>
              </td>)}
            </tr>;
          })}</tbody>
        </table> : <EmptyState message={filtered ? "No audit events match these filters." : "No audit events on this page."} />}
        <footer className="audit-pagination">
          <div>
            <span>Rows per page</span>
            <Select aria-label="Rows per page" value={pagination.pageSize} disabled={!onPageSizeChange}
              onValueChange={size => onPageSizeChange?.(Number(size))}>
              {pagination.pageSizes.map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
            </Select>
          </div>
          <div>
            <span role="status">{page.items.length
              ? `${pagination.offset + 1}–${pagination.offset + page.items.length} of ${page.total_size}`
              : `0 of ${page.total_size}`}</span>
            <Button className="audit-icon" aria-label="Previous page" disabled={!pagination.previous || !onPageChange}
              onClick={() => move(pagination.previous?.token)}><ChevronLeft size={16} aria-hidden="true" /></Button>
            <span className="audit-page-number" aria-current="page" aria-label={`Page ${pagination.number}`}>{pagination.number}</span>
            <Button className="audit-icon" aria-label="Next page" disabled={!page.next_page_token || !onPageChange}
              onClick={() => move(page.next_page_token ?? undefined)}><ChevronRight size={16} aria-hidden="true" /></Button>
          </div>
        </footer>
      </>}
    </section>
  </RouteShell>;
}
