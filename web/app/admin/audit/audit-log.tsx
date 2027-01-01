// Renders A22 from the owner's authorized cluster audit page and emits view actions.
"use client";

import { Columns3, Download, History, Search, X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import { Input } from "../../../components/ui/input";
import { Select, SelectItem } from "../../../components/ui/select";
import type { AuditEvent, Problem, Ref } from "../../../data/contract";
import { AuditTable, optionalColumns, type AuditPage, type AuditPagination, type OptionalColumn } from "./audit-table";

type Range = { label: string; since?: string; until?: string };
type Filters = { q: string; actor: string; project: string; range?: Range };
type Read =
  | { kind: "ready"; page: AuditPage }
  | { kind: "loading" }
  | { kind: "denied" | "error"; requestId?: Problem["request_id"] };

export type AuditLogProps = {
  read: Read;
  filters: Filters;
  actors: readonly Ref[];
  projects: readonly Ref[];
  timeZone: string;
  order: "ascending" | "descending";
  pagination: AuditPagination;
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

      {page && <AuditTable page={page} headingId={eventsId} filtered={filtered} timeZone={timeZone}
        order={order} pagination={pagination} selectedId={selectedId} hiddenColumns={hiddenColumns}
        showProject onSelect={onSelect} onPageChange={onPageChange && move} onPageSizeChange={onPageSizeChange} />}
    </section>
  </RouteShell>;
}
