// Renders the selected Orb's audit page and emits read and view intents to its owner.
"use client";

import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, Download, Search, X } from "lucide-react";
import { useId, useRef, type ReactNode } from "react";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import { Input } from "../../../components/ui/input";
import { Select, SelectItem } from "../../../components/ui/select";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { AuditEvent, Page, Problem } from "../../../data/contract";
import "./orb-activity.css";

type Target = { project: string; orb: string };
type Range = { label: string; since?: string; until?: string };
type Filters = { q: string; range?: Range };

// The generated bindings expose Page and AuditEvent. Render only the display fields
// from AuditEventList. The owner may provide a safe action label, e.g. Snapshot.
type ActivityPage = Page & { items: readonly (Pick<AuditEvent, "id" | "at" | "actor" | "action" | "summary">
  & { actionLabel?: string })[] };
type Read = { kind: "ready"; page: ActivityPage }
  | { kind: "loading" }
  | { kind: "error" | "denied"; requestId?: Problem["request_id"] };

const columnLabels = { who: "Who", action: "Action", details: "Details" } as const;
type OptionalColumn = keyof typeof columnLabels;
const optionalColumns = ["who", "action", "details"] as const;
const actionDisplay = {
  create: { label: "Created", tone: "success" },
  update: { label: "Changed", tone: "info" },
  delete: { label: "Deleted", tone: "error" },
} as const;

export type OrbActivityProps = {
  target: Target;
  /** The listAuditEvents read for this project and exact Orb resource. */
  read: Read;
  filters: Filters;
  timeZone: string;
  order: "ascending" | "descending";
  pagination: {
    number: number;
    offset: number;
    size: number;
    sizes: readonly number[];
    previous?: { token?: string };
  };
  hiddenColumns?: readonly OptionalColumn[];
  onFiltersChange?: (target: Target, filters: Filters) => void;
  onPageChange?: (target: Target, token?: string) => void;
  onPageSizeChange?: (target: Target, size: number) => void;
  onColumnsChange?: (hidden: OptionalColumn[]) => void;
  onExport?: (target: Target) => void;
  onRetry?: (target: Target) => void;
};

export function OrbActivity({
  target, read, filters, timeZone, order, pagination, hiddenColumns = [],
  onFiltersChange, onPageChange, onPageSizeChange, onColumnsChange, onExport, onRetry,
}: OrbActivityProps) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const page = read.kind === "ready" ? read.page : undefined;
  const filtered = !!(filters.q || filters.range);
  const formatTime = new Intl.DateTimeFormat("en-GB", {
    timeZone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const offsetLabel = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "shortOffset" })
    .formatToParts(0).find(part => part.type === "timeZoneName")?.value.replace("GMT", "UTC");
  const labels = { when: `When (${/^[+-]/.test(timeZone) ? offsetLabel : timeZone})`, ...columnLabels };
  const columns = ["when" as const, ...optionalColumns.filter(column => !hiddenColumns.includes(column))];
  const SortIcon = order === "descending" ? ArrowDown : ArrowUp;

  function changeFilters(next: Filters) {
    search.current?.focus();
    onFiltersChange?.(target, next);
  }

  return <section className="orb-activity" aria-labelledby={id}>
    <header>
      <h2 id={id} ref={heading} tabIndex={-1}>Activity {page && <span>({page.total_size})</span>}</h2>
      {read.kind !== "denied" && <Button className="orb-activity-icon" aria-label="Export activity"
        disabled={!page?.items.length || !onExport} onClick={() => onExport?.(target)}>
        <Download size={14} aria-hidden="true" />
      </Button>}
    </header>
    {read.kind !== "denied" && <div className="orb-activity-filters">
      <div className="orb-activity-search">
        <Search size={14} aria-hidden="true" />
        <Input ref={search} className="form-field-control" aria-label="Filter activity" placeholder="Filter activity"
          value={filters.q} readOnly={!onFiltersChange}
          onChange={event => onFiltersChange?.(target, { ...filters, q: event.target.value })} />
      </div>
      {filters.range && <Button className="orb-activity-range" disabled={!onFiltersChange}
        aria-label={`Remove time filter: ${filters.range.label}`}
        onClick={() => changeFilters({ q: filters.q })}>
        {filters.range.label} <X size={12} aria-hidden="true" />
      </Button>}
      {filtered && <Button className="orb-details-link" disabled={!onFiltersChange}
        onClick={() => changeFilters({ q: "" })}>Clear filters</Button>}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button className="orb-activity-columns orb-activity-icon" aria-label="Choose columns"
            disabled={!onColumnsChange || !page?.items.length}>
            <Columns3 size={15} aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {optionalColumns.map(column => <DropdownMenuCheckboxItem key={column}
            checked={!hiddenColumns.includes(column)} onCheckedChange={visible => onColumnsChange?.(
              visible ? hiddenColumns.filter(item => item !== column) : [...hiddenColumns, column])}>
            {labels[column]}
          </DropdownMenuCheckboxItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>}
    {read.kind === "loading" && <Skeleton label="Loading activity…" />}
    {(read.kind === "denied" || read.kind === "error") && <ErrorState
      title="Could not load Orb activity"
      instruction={read.kind === "denied" ? "You don’t have permission to view this Orb’s activity."
        : onRetry ? "Try loading the activity again." : "Return to Details."}
      requestId={read.requestId}
      action={read.kind === "error" && onRetry && <Button onClick={() => {
        heading.current?.focus();
        onRetry(target);
      }}>Retry</Button>} />}
    {page && <>
      {page.items.length ? <table role="table" aria-labelledby={id}>
        <thead role="rowgroup"><tr role="row">{columns.map(column =>
          <th key={column} role="columnheader" scope="col" data-column={column}
            aria-sort={column === "when" ? order : undefined}>
            {labels[column]} {column === "when" && <SortIcon size={12} aria-hidden="true" />}
          </th>)}</tr></thead>
        <tbody role="rowgroup">{page.items.map(event => {
          const action = actionDisplay[event.action];
          const values: Record<typeof columns[number], ReactNode> = {
            when: Number.isFinite(Date.parse(event.at))
              ? <time dateTime={event.at}>{formatTime.format(new Date(event.at))}</time> : "Unavailable",
            who: event.actor.name,
            action: <StatusBadge variant={action.tone}>{event.actionLabel ?? action.label}</StatusBadge>,
            details: event.summary,
          };
          return <tr key={event.id} role="row">{columns.map(column => <td key={column} role="cell">
            <span className="orb-activity-cell-label" aria-hidden="true">{labels[column]}</span>
            <span>{values[column]}</span>
          </td>)}</tr>;
        })}</tbody>
      </table> : <EmptyState message={filtered ? "No activity matches these filters." : "No activity on this page."} />}
      <footer>
        <div>
          <span>Rows per page</span>
          <Select aria-label="Rows per page" value={pagination.size} disabled={!onPageSizeChange}
            onValueChange={size => onPageSizeChange?.(target, Number(size))}>
            {pagination.sizes.map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
          </Select>
        </div>
        <div role="group" aria-label="Activity pages">
          <span role="status">{page.items.length
            ? `${pagination.offset + 1}–${pagination.offset + page.items.length} of ${page.total_size}`
            : `0 of ${page.total_size}`}</span>
          <Button className="orb-activity-icon" aria-label="Previous page"
            aria-disabled={!pagination.previous || !onPageChange}
            onClick={() => onPageChange?.(target, pagination.previous?.token)}>
            <ChevronLeft size={14} aria-hidden="true" />
          </Button>
          <span className="orb-activity-page" aria-current="page" aria-label={`Page ${pagination.number}`}>{pagination.number}</span>
          <Button className="orb-activity-icon" aria-label="Next page"
            aria-disabled={!page.next_page_token || !onPageChange}
            onClick={() => onPageChange?.(target, page.next_page_token ?? undefined)}>
            <ChevronRight size={14} aria-hidden="true" />
          </Button>
        </div>
      </footer>
    </>}
  </section>;
}
