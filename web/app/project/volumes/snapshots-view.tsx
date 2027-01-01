// Renders the S6 snapshot list and opens the owner's action reviews.
"use client";

import {
  ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, HardDrive, RefreshCw, RotateCw, Search, Trash2,
} from "lucide-react";
import { useId } from "react";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { Select, SelectItem } from "../../../components/ui/select";
import type { Page, Ref } from "../../../data/contract";
import type { VolumeSnapshotOperations } from "./volume-snapshot";
import "./snapshots-view.css";

type Snapshot = VolumeSnapshotOperations["getSnapshot"]["output"];

export type SnapshotRow = Snapshot & {
  workload?: Ref | null;
  created_at: string;
  created_by?: Ref | null;
  space_used_bytes?: number | null;
  takenLabel: string;
  etag?: string;
  volumeHref?: string;
  workloadHref?: string;
};

const rowActions = [
  { id: "rollback", label: "Roll back", icon: RotateCw },
  { id: "create-volume", label: "Create volume", icon: HardDrive },
  { id: "delete", label: "Delete", icon: Trash2 },
] as const;
const columns = { volume: "Volume", orb: "Orb", taken: "Taken", by: "By", space: "Space used" } as const;
type Column = keyof typeof columns;
export type SnapshotActions = Partial<Record<typeof rowActions[number]["id"],
  (row: SnapshotRow, opener: HTMLButtonElement) => void>>;

type SnapshotPage = Page & { items: readonly SnapshotRow[] };
type NameOrder = "ascending" | "descending";

export type SnapshotsViewProps = {
  projectName: string;
  page: SnapshotPage;
  pagination: {
    size: number;
    number: number;
    offset: number;
    sizes?: readonly number[];
    previousToken?: string;
    onPage?: (token: string) => void;
    onSize?: (size: number) => void;
  };
  /** Resolve permissions for this row in the active scope. Callbacks open review only. */
  actionsForRow: (row: SnapshotRow) => SnapshotActions;
  query?: { value: string; onChange: (value: string) => void };
  volumeFilter?: { id: string; options: readonly Ref[]; onChange: (id: string) => void };
  sort?: { order: NameOrder; onChange: (order: NameOrder) => void };
  columnVisibility?: { hidden: readonly Column[]; onToggle: (column: Column) => void };
  selection?: { ids: ReadonlySet<string>; onChange: (ids: readonly string[], selected: boolean) => void };
  onRefresh?: () => void;
  loading?: boolean;
  error?: { instruction: string; requestId?: string };
};

const capacity = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const columnKeys = Object.keys(columns) as Column[];

export function SnapshotsView({
  projectName, page, pagination, actionsForRow, query, volumeFilter, sort, columnVisibility,
  selection, onRefresh, loading, error,
}: SnapshotsViewProps) {
  const heading = useId();
  const pageSize = useId();
  const visibleColumns = columnKeys.filter(key => !columnVisibility?.hidden.includes(key));
  const rowIds = page.items.map(row => row.id);
  const selectedCount = rowIds.filter(id => selection?.ids.has(id)).length;
  const NameArrow = sort?.order === "ascending" ? ArrowDown : ArrowUp;

  return <div className="s6-view">
    <nav aria-label="Breadcrumb"><span>{projectName}</span> › <span>Volume</span> › <span aria-current="page">Snapshots</span></nav>
    <header>
      <h1><span className="services-menu-icon" data-service="volumes" aria-hidden="true" />Snapshots</h1>
      <p>Point-in-time copies kept on the same pool. Fast, but lost if the node’s disks are lost.</p>
    </header>
    <section className="s6-panel" aria-labelledby={heading}>
      <header>
        <h2 id={heading}>Snapshots <span>({page.total_size})</span></h2>
        <Button aria-label="Refresh snapshots" aria-disabled={!onRefresh} pending={loading} onClick={onRefresh}>
          <RefreshCw size={14} aria-hidden="true" />
        </Button>
      </header>
      <div className="s6-filters">
        <div className="s6-search">
          <Search size={14} aria-hidden="true" />
          <Input className="form-field-control" aria-label="Filter snapshots" placeholder="Filter snapshots"
            value={query?.value ?? ""} readOnly={!query} onChange={event => query?.onChange(event.currentTarget.value)} />
        </div>
        <Select aria-label="Filter by volume" value={volumeFilter?.id ?? ""} disabled={!volumeFilter}
          onValueChange={id => volumeFilter?.onChange(id)}>
          <SelectItem value="">Volume</SelectItem>
          {volumeFilter?.options.map(volume => <SelectItem key={volume.id} value={volume.id}>{volume.name}</SelectItem>)}
        </Select>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="s6-plain s6-columns" aria-label="Columns" disabled={!columnVisibility}>
              <Columns3 size={14} aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {columnKeys.map(key => <DropdownMenuCheckboxItem key={key} checked={visibleColumns.includes(key)}
              onCheckedChange={() => columnVisibility?.onToggle(key)}>{columns[key]}</DropdownMenuCheckboxItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {error ? <ErrorState title="Could not load snapshots" {...error} />
        : loading ? <Skeleton label="Loading snapshots" />
        : !page.items.length ? <EmptyState message="No snapshots found." />
        : <div className="s6-scroll" role="region" aria-label="Snapshot results" tabIndex={0}>
          <table aria-labelledby={heading}>
            <thead><tr>
              <th scope="col" className="s6-check">
                <Checkbox aria-label="Select all snapshots" disabled={!selection}
                  checked={selectedCount === rowIds.length || (selectedCount > 0 ? "indeterminate" : false)}
                  onCheckedChange={checked => selection?.onChange(rowIds, checked === true)} />
              </th>
              <th scope="col" className="s6-name" aria-sort={sort?.order}>
                {sort ? <Button className="s6-plain" aria-label="Sort by name"
                  onClick={() => sort.onChange(sort.order === "ascending" ? "descending" : "ascending")}>
                  Name <NameArrow size={12} aria-hidden="true" />
                </Button> : "Name"}
              </th>
              {visibleColumns.map(key => <th scope="col" className={`s6-${key}`} key={key}>{columns[key]}</th>)}
              <th scope="col"><span className="sr-only">Actions</span></th>
            </tr></thead>
            <tbody>{page.items.map(row => {
              const actions = actionsForRow(row);
              const values = {
                volume: row.volumeHref ? <a href={row.volumeHref}>{row.volume.name}</a> : row.volume.name,
                orb: row.workloadHref && row.workload
                  ? <a href={row.workloadHref}>{row.workload.name}</a> : row.workload?.name ?? "—",
                taken: <time dateTime={row.created_at}>{row.takenLabel}</time>,
                by: row.created_by?.name ?? "—",
                space: row.space_used_bytes == null ? "—" : `${capacity.format(row.space_used_bytes / 2 ** 30)} GiB`,
              };
              return <tr key={row.id}>
                <td><Checkbox aria-label={`Select ${row.name} on ${row.volume.name}`} disabled={!selection}
                  checked={selection?.ids.has(row.id) ?? false}
                  onCheckedChange={checked => selection?.onChange([row.id], checked === true)} /></td>
                <th scope="row">{row.name}</th>
                {visibleColumns.map(key => <td className={`s6-${key}`} key={key}>{values[key]}</td>)}
                <td><div className="s6-actions">{rowActions.map(({ id, label, icon: Icon }) =>
                  <Button key={id} className="s6-plain" data-action={id} aria-haspopup="dialog"
                    aria-disabled={!actions[id]} aria-label={`${label} ${row.name}`}
                    aria-description={row.volume.name} title={id === "rollback" ? "Roll back volume" : undefined}
                    onClick={event => actions[id]?.(row, event.currentTarget)}>
                    <Icon size={14} aria-hidden="true" />{label}
                  </Button>)}</div></td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
      <footer className="s6-pagination">
        <div><Label htmlFor={pageSize}>Rows per page</Label>
          <Select id={pageSize} value={pagination.size} disabled={!pagination.onSize}
            onValueChange={value => pagination.onSize?.(Number(value))}>
            {(pagination.sizes ?? [pagination.size]).map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
          </Select>
        </div>
        <div role="group" aria-label="Snapshot pages">
          <span>{page.items.length ? `${pagination.offset + 1}–${pagination.offset + page.items.length}` : "0"} of {page.total_size}</span>
          <Button className="s6-plain" aria-label="Previous page" aria-disabled={!pagination.previousToken || !pagination.onPage}
            onClick={() => pagination.previousToken && pagination.onPage?.(pagination.previousToken)}>
            <ChevronLeft size={14} aria-hidden="true" />
          </Button>
          <span aria-current="page" aria-label={`Page ${pagination.number}`}>{pagination.number}</span>
          <Button className="s6-plain" aria-label="Next page" aria-disabled={!page.next_page_token || !pagination.onPage}
            onClick={() => page.next_page_token && pagination.onPage?.(page.next_page_token)}>
            <ChevronRight size={14} aria-hidden="true" />
          </Button>
        </div>
      </footer>
    </section>
  </div>;
}
