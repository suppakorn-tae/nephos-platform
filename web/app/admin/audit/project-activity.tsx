// Renders O9 from the owner's scoped project activity and emits read and view intents.
"use client";

import { Check, ChevronDown, Columns3, Download, History, Search, X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import { Input } from "../../../components/ui/input";
import { Select, SelectItem } from "../../../components/ui/select";
import type { AuditEvent, Problem, Ref } from "../../../data/contract";
import { AuditTable, optionalColumns, type AuditPage, type AuditPagination } from "./audit-table";
import "./project-activity.css";

const presets = {
  "1h": "Last 1 hour",
  "1d": "Last 1 day",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "1y": "Last 1 year",
} as const;

type Preset = keyof typeof presets;
type Range = { preset: Preset; since?: string; until?: string }
  | { preset: "custom"; label: string; since?: string; until?: string };
type Filters = { q: string; actor: string; action: AuditEvent["action"] | ""; range?: Range };
type Read = { kind: "ready"; page: AuditPage } | { kind: "loading" }
  | { kind: "denied" | "error"; requestId?: Problem["request_id"] };

const columns = ["who", "action", "details"] as const;
type OptionalColumn = typeof columns[number];

export type ProjectActivityProps = {
  project: { name: string; href: string };
  auditHref: string;
  read: Read;
  filters: Filters;
  actors: readonly Ref[];
  timeZone: string;
  order: "ascending" | "descending";
  pagination: AuditPagination;
  selectedId?: AuditEvent["id"];
  hiddenColumns?: readonly OptionalColumn[];
  onFiltersChange?: (filters: Filters) => void;
  /** The owner resolves the preset against its clock and supplies the resulting read. */
  onPresetChange?: (preset: Preset) => void;
  /** Opens the owner's custom range editor. */
  onCustomRange?: () => void;
  onPageChange?: (token?: string) => void;
  onPageSizeChange?: (size: number) => void;
  onSelect?: (id: AuditEvent["id"]) => void;
  onColumnsChange?: (hidden: OptionalColumn[]) => void;
  onRetry?: () => void;
  onExport?: () => void;
};

const noFilters: Filters = { q: "", actor: "", action: "" };

export function ProjectActivity({
  project, auditHref, read, filters, actors, timeZone, order, pagination,
  selectedId, hiddenColumns = [], onFiltersChange, onPresetChange, onCustomRange, onPageChange,
  onPageSizeChange, onSelect, onColumnsChange, onRetry, onExport,
}: ProjectActivityProps) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const rangeTrigger = useRef<HTMLButtonElement>(null);
  const denied = read.kind === "denied";
  useEffect(() => { heading.current?.focus(); }, [denied]);

  const page = read.kind === "ready" ? read.page : undefined;
  const range = filters.range;
  const rangeLabel = range?.preset === "custom" ? range.label : range && presets[range.preset];
  const filtered = !!(filters.q || filters.actor || filters.action || range);

  return <RouteShell scope="public" className="audit-log project-activity">
    <nav aria-label="Breadcrumb">
      <a href={project.href}>{project.name}</a> <span aria-hidden="true">›</span>{" "}
      <a href={auditHref}>Audit log</a> <span aria-hidden="true">›</span>{" "}
      <span aria-current="page">Event history</span>
    </nav>
    <h1 ref={heading} tabIndex={-1}><History aria-hidden="true" size={20} /> Event history</h1>
    <p>Who created, changed or deleted what in {project.name}, from the cluster audit log.</p>
    <section className="audit-panel" aria-labelledby={id}>
      <header className="audit-panel-header">
        <h2 id={id}>Activity {page && <span>({page.total_size})</span>}</h2>
        {!denied && <Button className="audit-icon" aria-label="Export audit events"
          disabled={!page?.items.length || !onExport} onClick={onExport}><Download size={16} aria-hidden="true" /></Button>}
      </header>
      {!denied && <div className="audit-filters">
        <div className="audit-search">
          <Search size={15} aria-hidden="true" />
          <Input ref={search} className="form-field-control" aria-label="Filter by resource or detail"
            placeholder="Filter by resource or detail" value={filters.q} readOnly={!onFiltersChange}
            onChange={event => onFiltersChange?.({ ...filters, q: event.target.value })} />
        </div>
        <Select aria-label="Who" value={filters.actor} disabled={!onFiltersChange}
          onValueChange={actor => onFiltersChange?.({ ...filters, actor })}>
          <SelectItem value="">Who</SelectItem>
          {actors.map(actor => <SelectItem key={actor.id} value={actor.id}>{actor.name}</SelectItem>)}
        </Select>
        <Select aria-label="Action" value={filters.action} disabled={!onFiltersChange}
          onValueChange={action => {
            if (action === "" || action === "create" || action === "update" || action === "delete") {
              onFiltersChange?.({ ...filters, action });
            }
          }}>
          <SelectItem value="">Action</SelectItem>
          <SelectItem value="create">Created</SelectItem>
          <SelectItem value="update">Changed</SelectItem>
          <SelectItem value="delete">Deleted</SelectItem>
        </Select>
        <div className="project-activity-range" data-applied={!!range}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button ref={rangeTrigger} aria-label={range ? `Time range: ${rangeLabel}` : "Time range"}
                disabled={!onPresetChange && !onCustomRange}>
                {rangeLabel ?? <>Time <ChevronDown size={14} aria-hidden="true" /></>}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="project-activity-time-menu" align="start"
              aria-label="Time range">
              <DropdownMenuLabel>Time</DropdownMenuLabel>
              {Object.entries(presets).map(([key, label]) => {
                const preset = key as Preset;
                const checked = preset === range?.preset;
                return <DropdownMenuItem key={preset} role="menuitemradio" aria-checked={checked} inset
                  disabled={!onPresetChange} onSelect={() => onPresetChange?.(preset)}>
                  {checked && <Check size={14} className="project-activity-check" aria-hidden="true" />}
                  {label}
                </DropdownMenuItem>;
              })}
              <DropdownMenuItem inset disabled={!onCustomRange} onSelect={onCustomRange}>Custom range…</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {range && <Button aria-label={`Remove time filter: ${rangeLabel}`} disabled={!onFiltersChange} onClick={() => {
            (rangeTrigger.current?.disabled ? search.current : rangeTrigger.current)?.focus();
            onFiltersChange?.({ ...filters, range: undefined });
          }}><X size={12} aria-hidden="true" /></Button>}
        </div>
        {filtered && <Button className="audit-text-button" disabled={!onFiltersChange} onClick={() => {
          search.current?.focus();
          onFiltersChange?.(noFilters);
        }}>Clear filters</Button>}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="audit-columns audit-icon" aria-label="Choose columns"
              disabled={!onColumnsChange || !page?.items.length}><Columns3 size={16} aria-hidden="true" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {columns.map(column => <DropdownMenuCheckboxItem key={column} checked={!hiddenColumns.includes(column)}
              onCheckedChange={visible => onColumnsChange?.(visible
                ? hiddenColumns.filter(item => item !== column) : [...hiddenColumns, column])}>
              {optionalColumns[column]}
            </DropdownMenuCheckboxItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>}
      {read.kind === "loading" && <Skeleton label="Loading audit events…" />}
      {(read.kind === "denied" || read.kind === "error") && <ErrorState title="Could not load audit events"
        instruction={denied ? "You don’t have permission to view audit events in this project."
          : onRetry ? "Try loading the audit events again." : "Return to Audit log."}
        requestId={read.requestId}
        action={!denied && onRetry && <Button onClick={() => {
          heading.current?.focus();
          onRetry();
        }}>Retry</Button>} />}
      {page && <AuditTable page={page} headingId={id} filtered={filtered} timeZone={timeZone}
        order={order} pagination={pagination} hiddenColumns={hiddenColumns} selectedId={selectedId}
        deleteLabel="Deleted" onSelect={onSelect} onPageSizeChange={onPageSizeChange}
        onPageChange={onPageChange && (token => {
          heading.current?.focus();
          onPageChange(token);
        })} />}
    </section>
  </RouteShell>;
}
