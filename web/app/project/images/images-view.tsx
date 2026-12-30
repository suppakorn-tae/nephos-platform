// Renders C32 from owner-supplied image reads and emits scoped read and navigation actions.
"use client";

import { useId, useRef, type ReactNode, type Ref } from "react";
import { NoPermission } from "../../../components/feedback/no-permission";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { Select, SelectItem } from "../../../components/ui/select";
import type { Image } from "../../../data/contract";
import "../../account/services-menu.css";
import "./images.css";

const columnLabels = {
  version: "Versions", defaultUser: "Default user", cachedOn: "Cached on", orbCount: "Orbs",
} as const;
type Column = keyof typeof columnLabels;
const columns = Object.keys(columnLabels) as Column[];

export type ProjectImageRow = Pick<Image, "id" | "name" | "family" | "version" | "default_user" | "cached_on"> & {
  /** Project-scoped usage supplied by the owner when available. */
  orbCount?: number;
  icon?: ReactNode;
};

type Scope = { projectId: string; tab: "images" };
type Sort = "ascending" | "descending";
type Ready = {
  kind: "ready";
  rows: readonly ProjectImageRow[];
  total: number;
  filter: string;
  sort: Sort;
  visibleColumns: readonly Column[];
  page: { number: number; first: number; last: number; size: number; sizes: readonly number[] };
  onRefresh?: (scope: Scope) => void;
  onSelectImage?: (scope: Scope, id: Image["id"]) => void;
  onFilter: (value: string) => void;
  onSort: (direction: Sort) => void;
  onColumnChange: (column: Column, visible: boolean) => void;
  onPageSize: (size: number) => void;
  onPreviousPage?: () => void;
  onNextPage?: () => void;
};

type ImagesState = Ready
  | { kind: "loading" }
  | { kind: "error"; instruction: string; requestId?: string; onRetry?: (scope: Scope) => void }
  | { kind: "denied"; instruction: string; requestId?: string };

type Props = {
  scope: Scope;
  projectName: string;
  state: ImagesState;
  /** Identity returned by the owner's getImage read. */
  selectedImageId?: Image["id"];
  onBackToOrbs: (scope: Scope) => void;
  headingRef?: Ref<HTMLHeadingElement>;
};

function ImageGlyph() {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor">
    <path d="m8 2 6 3.5L8 9 2 5.5 8 2ZM2 8.5 8 12l6-3.5M2 11.5 8 15l6-3.5" />
  </svg>;
}

function ImagesTable({ state, scope, projectName, selectedImageId, headingId }: {
  state: Ready; scope: Scope; projectName: string; selectedImageId?: Image["id"]; headingId: string;
}) {
  const header = (column: Column) => column === "orbCount" ? `Orbs in ${projectName}` : columnLabels[column];
  const visible = columns.filter(column => state.visibleColumns.includes(column));
  return <table role="table" aria-labelledby={headingId}>
    <colgroup><col className="c32-col-image" />{visible.map(column => <col key={column} className={`c32-col-${column}`} />)}</colgroup>
    <thead role="rowgroup"><tr role="row">
      <th role="columnheader" scope="col" aria-sort={state.sort}>
        <Button className="c32-text-button" aria-label="Sort by image name"
          onClick={() => state.onSort(state.sort === "ascending" ? "descending" : "ascending")}>
          Image <span aria-hidden="true">{state.sort === "ascending" ? "↑" : "↓"}</span>
        </Button>
      </th>
      {visible.map(column => <th role="columnheader" scope="col" key={column}>{header(column)}</th>)}
    </tr></thead>
    <tbody role="rowgroup">{state.rows.map(row => {
      const selected = row.id === selectedImageId;
      const name = <><span className="c32-image-icon" aria-hidden="true">{row.icon ?? <ImageGlyph />}</span>{row.family || row.name}</>;
      const cells: Record<Column, ReactNode> = {
        version: row.version || "—",
        defaultUser: row.default_user ? <code>{row.default_user}</code> : "—",
        cachedOn: row.cached_on?.map(node => node.name).join(", ") || "—",
        orbCount: <span className="c32-count">{row.orbCount ?? "—"}</span>,
      };
      return <tr role="row" key={row.id} data-selected={selected || undefined}>
        <th role="rowheader" scope="row">
          {state.onSelectImage
            ? <Button className="c32-text-button c32-image-name" aria-current={selected ? "true" : undefined}
                aria-description={row.version} onClick={() => state.onSelectImage?.(scope, row.id)}>{name}</Button>
            : <span className="c32-image-name">{name}</span>}
        </th>
        {visible.map(column => <td role="cell" data-label={header(column)} key={column}>{cells[column]}</td>)}
      </tr>;
    })}</tbody>
  </table>;
}

export function ProjectImagesView({ scope, projectName, state, selectedImageId, onBackToOrbs, headingRef }: Props) {
  const headingId = useId();
  const pageSizeId = useId();
  const filterInput = useRef<HTMLInputElement>(null);
  const exit = () => onBackToOrbs(scope);
  const access = state.kind === "denied"
    ? { ...state, exit: { label: "Back to Orbs", onExit: exit } }
    : { kind: "allowed" } as const;

  return <RouteShell scope="public" className="c32">
    <nav aria-label="Breadcrumb">
      <span>{projectName}</span><span aria-hidden="true">›</span>
      <Button className="c32-text-button" onClick={exit}>Orb</Button>
      <span aria-hidden="true">›</span><span aria-current="page">Images</span>
    </nav>
    <h1 ref={headingRef} tabIndex={-1}><span aria-hidden="true" className="services-menu-icon" data-service="orbs" />Images</h1>
    <NoPermission access={access}>
      <p className="c32-intro">Images you can start an Orb from. An admin manages the catalog.</p>
      <section className="c32-panel" aria-labelledby={headingId} aria-busy={state.kind === "loading"}>
        <header>
          <h2 id={headingId}>Images {state.kind === "ready" && <span>({state.total})</span>}</h2>
          {state.kind === "ready" && <Button className="c32-icon-button" aria-label="Refresh images" title="Refresh images"
            aria-disabled={!state.onRefresh} onClick={() => state.onRefresh?.(scope)}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 5v5h-5M4 19v-5h5M20 10A8 8 0 0 0 6 6m-2 8a8 8 0 0 0 14 4" />
            </svg>
          </Button>}
        </header>
        {state.kind === "loading" && <Skeleton label="Loading images…" />}
        {state.kind === "error" && <ErrorState title="Couldn’t load images" instruction={state.instruction}
          requestId={state.requestId} action={state.onRetry && <Button autoFocus onClick={() => state.onRetry?.(scope)}>Retry</Button>} />}
        {state.kind === "ready" && <>
          <div className="c32-tools">
            <div className="c32-filter">
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <circle cx="10" cy="10" r="6" /><path d="m15 15 5 5" />
              </svg>
              <Input ref={filterInput} className="form-field-control" type="search" aria-label="Filter images" placeholder="Filter images"
                value={state.filter} onChange={event => state.onFilter(event.target.value)} />
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button className="c32-text-button c32-icon-button" aria-label="Choose columns" title="Choose columns">
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor">
                    <rect x="2.5" y="3" width="11" height="10" rx="1" /><path d="M6 3v10m4-10v10" />
                  </svg>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="c32-columns-menu">
                {columns.map(column => <DropdownMenuCheckboxItem key={column}
                  checked={state.visibleColumns.includes(column)}
                  onSelect={event => event.preventDefault()}
                  onCheckedChange={checked => state.onColumnChange(column, checked)}>
                  {column === "orbCount" ? `Orbs in ${projectName}` : columnLabels[column]}
                </DropdownMenuCheckboxItem>)}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {state.rows.length
            ? <ImagesTable state={state} scope={scope} projectName={projectName} selectedImageId={selectedImageId} headingId={headingId} />
            : <EmptyState message={state.filter ? "No images match your filter." : "No images available."}
                action={state.filter && <Button onClick={() => {
                  state.onFilter("");
                  filterInput.current?.focus();
                }}>Clear filter</Button>} />}
          <footer>
            <div className="c32-page-size">
              <Label htmlFor={pageSizeId}>Rows per page</Label>
              <Select id={pageSizeId} value={state.page.size} onValueChange={value => state.onPageSize(Number(value))}>
                {state.page.sizes.map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
              </Select>
            </div>
            <div className="c32-pagination" role="group" aria-label="Image pages">
              <span>{state.rows.length ? `${state.page.first}–${state.page.last}` : "0"} of {state.total}</span>
              <Button className="c32-text-button c32-icon-button" aria-label="Previous page"
                aria-disabled={!state.onPreviousPage} onClick={state.onPreviousPage}><span aria-hidden="true">‹</span></Button>
              <span className="c32-page" aria-current="page" aria-label={`Page ${state.page.number}`}>{state.page.number}</span>
              <Button className="c32-text-button c32-icon-button" aria-label="Next page"
                aria-disabled={!state.onNextPage} onClick={state.onNextPage}><span aria-hidden="true">›</span></Button>
            </div>
          </footer>
        </>}
      </section>
      {state.kind === "ready" && <p className="c32-note">
        The first Orb from an image on a node copies it from the NAS; later ones use the node’s cache.
      </p>}
    </NoPermission>
  </RouteShell>;
}
