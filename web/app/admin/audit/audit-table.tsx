// Renders project and cluster audit rows with owner-supplied selection and cursors.
"use client";

import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { EmptyState } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import { Select, SelectItem } from "../../../components/ui/select";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { AuditEvent, Page } from "../../../data/contract";
import "./audit-log.css";

// Both audit list operations return AuditEventList. The owner supplies display overrides.
export type AuditRow = AuditEvent & { projectName?: string; label?: string; canSelect?: boolean };
export type AuditPage = Page & { items: readonly AuditRow[] };
export const optionalColumns = { who: "Who", action: "Action", project: "Project", details: "Details" } as const;
export type OptionalColumn = keyof typeof optionalColumns;

export type AuditPagination = {
  number: number;
  offset: number;
  pageSize: number;
  pageSizes: readonly number[];
  previous?: { token?: string };
};

type Props = {
  page: AuditPage;
  headingId: string;
  filtered: boolean;
  timeZone: string;
  order: "ascending" | "descending";
  pagination: AuditPagination;
  selectedId?: AuditEvent["id"];
  hiddenColumns: readonly OptionalColumn[];
  showProject?: boolean;
  deleteLabel?: string;
  onSelect?: (id: AuditEvent["id"]) => void;
  onPageChange?: (token?: string) => void;
  onPageSizeChange?: (size: number) => void;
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
// because audit timestamps belong to the owner's clock, not the browser's.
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

export function AuditTable({
  page, headingId, filtered, timeZone, order, pagination, selectedId, hiddenColumns,
  showProject = false, deleteLabel = actions.delete.label, onSelect, onPageChange, onPageSizeChange,
}: Props) {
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
    column === "when" || column === "resource" ||
      (!hiddenColumns.includes(column) && (column !== "project" || showProject)));
  const SortIcon = order === "descending" ? ArrowDown : ArrowUp;

  return <>
    {page.items.length ? <table role="table" aria-labelledby={headingId}>
      <thead role="rowgroup"><tr role="row">{columns.map(column =>
        <th role="columnheader" scope="col" key={column} data-column={column}
          aria-sort={column === "when" ? order : undefined}>
          {columnLabels[column]} {column === "when" && <SortIcon size={12} aria-hidden="true" />}
        </th>)}</tr></thead>
      <tbody role="rowgroup">{page.items.map(event => {
        const action = actions[event.action];
        const stamp = Date.parse(event.at);
        const type = event.resource_type.replaceAll("_", " ");
        const resource = event.label ?? `${type.charAt(0).toUpperCase()}${type.slice(1)} ${event.resource_name || event.resource_id}`;
        const values: Record<typeof columns[number], ReactNode> = {
          when: Number.isFinite(stamp) ? <time dateTime={event.at}>
            {whenLabel(event.at, now, timeZone, time)}
          </time> : "Unavailable",
          who: event.actor.name,
          action: <StatusBadge variant={action.tone}>{event.action === "delete" ? deleteLabel : action.label}</StatusBadge>,
          resource: onSelect && event.canSelect !== false ? <Button className="audit-text-button"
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
          onClick={() => onPageChange?.(pagination.previous?.token)}><ChevronLeft size={16} aria-hidden="true" /></Button>
        <span className="audit-page-number" aria-current="page" aria-label={`Page ${pagination.number}`}>{pagination.number}</span>
        <Button className="audit-icon" aria-label="Next page" disabled={!page.next_page_token || !onPageChange}
          onClick={() => onPageChange?.(page.next_page_token ?? undefined)}><ChevronRight size={16} aria-hidden="true" /></Button>
      </div>
    </footer>
  </>;
}
