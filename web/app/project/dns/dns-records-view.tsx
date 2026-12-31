// Renders N11 from the owner's scoped read. Row actions open the owning editor or review.
"use client";

import { useEffect, useId, useRef, useState, type Ref } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Columns3, Copy, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { Select, SelectItem } from "../../../components/ui/select";
import { StatusBadge } from "../../../components/ui/status-badge";
import "../../account/services-menu.css";
import "./dns-records.css";

const recordTypes = ["A", "AAAA", "CNAME", "TXT", "SRV", "PTR"] as const;
const sources = { automatic: "Automatic", user: "Manual" } as const;
const columns = { type: "Type", value: "Value", ttl: "TTL", source: "Source" } as const;
type Column = keyof typeof columns;
const columnKeys = Object.keys(columns) as Column[];
type RecordType = typeof recordTypes[number];
type Source = keyof typeof sources;

// Display projection of listDnsRecords. The feature owner resolves capabilities and write preconditions.
export type DnsRecordRow = {
  id: string;
  name: string;
  type: RecordType;
  value: string;
  ttl: number;
  source: Source;
  author?: string;
  canUpdate?: boolean;
  canDelete?: boolean;
};

export type DnsRecordsQuery = {
  projectId: string;
  vpcId: string;
  q: string;
  type: RecordType | "";
  source: Source | "";
  orderBy?: "name asc" | "name desc";
  pageSize: number;
  pageToken?: string;
};

type Ready = {
  kind: "ready";
  rows: readonly DnsRecordRow[];
  total?: number;
  page: { number: number; offset: number; previousToken?: string; nextToken?: string };
};

export type DnsRecordsState = Ready | { kind: "loading" } |
  { kind: "error"; instruction: string; requestId?: string };

type Scope = Pick<DnsRecordsQuery, "projectId" | "vpcId">;
type RowAction = { kind: "edit" | "delete"; recordId: string } |
  { kind: "copy"; recordId: string; value: string };
export type DnsRecordAction = Scope & ({ kind: "add" } | RowAction);

type Props = {
  projectName: string;
  vpcs: readonly { id: string; name: string }[];
  query: DnsRecordsQuery;
  state: DnsRecordsState;
  pageSizes: readonly number[];
  canAdd: boolean;
  onList: (query: DnsRecordsQuery) => void;
  onAction: (action: DnsRecordAction) => void;
  headingRef?: Ref<HTMLHeadingElement>;
  showRecordActionHints?: boolean;
};

function EditRecordHint() {
  const hintRef = useRef<HTMLSpanElement>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const hint = hintRef.current;
    const edit = hint?.parentElement?.querySelector(".dns-edit");
    if (!edit) return;

    function reset() { setDismissed(false); }
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape" && (edit?.matches(":hover, :focus-visible") || hint?.matches(":hover"))) {
        setDismissed(true);
      }
    }

    edit.addEventListener("focus", reset);
    edit.addEventListener("pointerenter", reset);
    document.addEventListener("keydown", dismiss);
    return () => {
      edit.removeEventListener("focus", reset);
      edit.removeEventListener("pointerenter", reset);
      document.removeEventListener("keydown", dismiss);
    };
  }, []);

  // The button already names the action and record for assistive technology.
  return <span ref={hintRef} className="dns-edit-hint" data-dismissed={dismissed} aria-hidden="true">Edit record</span>;
}

function RecordsTable({ rows, visible, sort, onSort, onAction, showRecordActionHints }: {
  rows: Ready["rows"];
  visible: readonly Column[];
  sort: DnsRecordsQuery["orderBy"];
  onSort: () => void;
  onAction: (action: RowAction) => void;
  showRecordActionHints?: Props["showRecordActionHints"];
}) {
  const SortIcon = sort === "name asc" ? ArrowUp : sort === "name desc" ? ArrowDown : ArrowUpDown;
  return <table role="table" aria-label="DNS records">
    <colgroup><col className="dns-col-name" />
      {visible.map(column => <col key={column} className={`dns-col-${column}`} />)}
      <col className="dns-col-actions" />
    </colgroup>
    <thead role="rowgroup"><tr role="row">
      <th role="columnheader" scope="col" aria-sort={sort === "name asc" ? "ascending" : sort ? "descending" : "none"}>
        <Button className="dns-text-button" aria-label="Sort by name" onClick={onSort}>
          Name <SortIcon size={12} aria-hidden="true" />
        </Button>
      </th>
      {visible.map(column => <th role="columnheader" scope="col" className={`dns-cell-${column}`} key={column}>{columns[column]}</th>)}
      <th role="columnheader" scope="col"><span className="sr-only">Actions</span></th>
    </tr></thead>
    <tbody role="rowgroup">{rows.map(row => {
      const automatic = row.source === "automatic";
      const cells = {
        type: row.type,
        value: <code>{row.value}</code>,
        ttl: row.ttl,
        source: <StatusBadge variant={automatic ? "neutral" : "info"}>
          {automatic ? sources.automatic : row.author ?? sources.user}
        </StatusBadge>,
      };
      return <tr role="row" key={row.id}>
        <th role="rowheader" scope="row"><code>{row.name}</code></th>
        {visible.map(column => <td role="cell" className={`dns-cell-${column}`} data-label={columns[column]} key={column}>
          {cells[column]}
        </td>)}
        <td role="cell"><div className="dns-row-actions">
          {!automatic && row.canUpdate && <Button className="dns-text-button dns-edit" aria-label={`Edit ${row.name}`}
            onClick={() => onAction({ kind: "edit", recordId: row.id })}><Pencil size={14} aria-hidden="true" /> Edit</Button>}
          <Button className="dns-text-button dns-copy" aria-label={`Copy ${row.name}`}
            onClick={() => onAction({ kind: "copy", recordId: row.id, value: row.value })}><Copy size={14} aria-hidden="true" /> Copy</Button>
          {!automatic && row.canDelete && <Button className="dns-text-button dns-delete" aria-label={`Delete ${row.name}`}
            onClick={() => onAction({ kind: "delete", recordId: row.id })}><Trash2 size={14} aria-hidden="true" /> Delete</Button>}
          {showRecordActionHints && !automatic && row.canUpdate && <EditRecordHint />}
        </div></td>
      </tr>;
    })}</tbody>
  </table>;
}

export function DnsRecordsView({ projectName, vpcs, query, state, pageSizes, canAdd, onList, onAction, headingRef,
  showRecordActionHints }: Props) {
  const headingId = useId();
  const sizeId = useId();
  const [visible, setVisible] = useState<readonly Column[]>(columnKeys);
  const scope = { projectId: query.projectId, vpcId: query.vpcId };
  const filtersApplied = !!(query.q || query.type || query.source);
  const changeQuery = (patch: Partial<DnsRecordsQuery>) => onList({ ...query, pageToken: undefined, ...patch });

  return <RouteShell scope="public" className="dns-records">
    <nav className="dns-breadcrumb" aria-label="Breadcrumb">
      <span>{projectName}</span><span aria-hidden="true">›</span><span>DNS</span>
      <span aria-hidden="true">›</span><span aria-current="page">Records</span>
    </nav>
    <h1 ref={headingRef} tabIndex={-1}><span className="services-menu-icon" data-service="dns" aria-hidden="true" />Records</h1>
    <p className="dns-intro">Names that resolve inside a VPC. Every Orb gets an A and a PTR record automatically.</p>
    <Select className="form-field-control dns-vpc" aria-label="VPC" value={query.vpcId} disabled={!vpcs.length}
      onValueChange={vpcId => changeQuery({ vpcId })}>
      {!vpcs.length && <SelectItem value={query.vpcId}>No VPCs available</SelectItem>}
      {vpcs.map(vpc => <SelectItem key={vpc.id} value={vpc.id}><span className="dns-vpc-prefix">VPC </span>{vpc.name}</SelectItem>)}
    </Select>
    <section className="dns-panel" aria-labelledby={headingId} aria-busy={state.kind === "loading"}>
      <header>
        <h2 id={headingId}>Records {state.kind === "ready" && state.total !== undefined && <span>({state.total})</span>}</h2>
        {canAdd && vpcs.some(vpc => vpc.id === query.vpcId) && <Button variant="primary"
          onClick={() => onAction({ ...scope, kind: "add" })}><Plus size={16} aria-hidden="true" /> Add record</Button>}
      </header>
      <div className="dns-tools">
        <div className="dns-search">
          <Search size={16} aria-hidden="true" />
          <Input className="form-field-control" type="search" aria-label="Filter records" placeholder="Filter records"
            maxLength={128} value={query.q} onChange={event => changeQuery({ q: event.target.value })} />
        </div>
        <Select aria-label="Type" value={query.type}
          onValueChange={type => changeQuery({ type: recordTypes.find(recordType => recordType === type) ?? "" })}>
          <SelectItem value="">Type</SelectItem>
          {recordTypes.map(type => <SelectItem key={type} value={type}>{type}</SelectItem>)}
        </Select>
        <Select aria-label="Source" value={query.source}
          onValueChange={source => changeQuery({ source: source === "automatic" || source === "user" ? source : "" })}>
          <SelectItem value="">Source</SelectItem>
          <SelectItem value="automatic">{sources.automatic}</SelectItem>
          <SelectItem value="user">{sources.user}</SelectItem>
        </Select>
        {filtersApplied && <Button className="dns-text-button" onClick={() => changeQuery({ q: "", type: "", source: "" })}>Clear filters</Button>}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="dns-text-button dns-columns-button" aria-label="Choose columns" title="Choose columns">
              <Columns3 size={14} aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="dns-columns-menu">
            {columnKeys.map(column => <DropdownMenuCheckboxItem key={column} checked={visible.includes(column)}
              onSelect={event => event.preventDefault()}
              onCheckedChange={checked => setVisible(current => checked ? [...current, column] : current.filter(item => item !== column))}>
              {columns[column]}
            </DropdownMenuCheckboxItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {state.kind === "loading" && <Skeleton label="Loading DNS records…" />}
      {state.kind === "error" && <ErrorState title="Couldn’t load DNS records" instruction={state.instruction}
        requestId={state.requestId} action={<Button onClick={() => onList(query)}>Retry</Button>} />}
      {state.kind === "ready" && <>
        {state.rows.length > 0 ? <RecordsTable rows={state.rows} visible={columnKeys.filter(column => visible.includes(column))}
          showRecordActionHints={showRecordActionHints}
          sort={query.orderBy} onSort={() => changeQuery({ orderBy: query.orderBy === "name asc" ? "name desc" : "name asc" })}
          onAction={action => onAction({ ...scope, ...action })} /> :
          <EmptyState message={filtersApplied ? "No records match your filters." : "No DNS records."} />}
        <footer>
          <div className="dns-page-size">
            <Label htmlFor={sizeId}>Rows per page</Label>
            <Select id={sizeId} value={query.pageSize} onValueChange={size => changeQuery({ pageSize: Number(size) })}>
              {pageSizes.map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
            </Select>
          </div>
          <div className="dns-pagination" role="group" aria-label="DNS record pages">
            <span>{state.rows.length ? `${state.page.offset + 1}–${state.page.offset + state.rows.length}` : "0"}
              {state.total !== undefined && ` of ${state.total}`}</span>
            <Button className="dns-text-button" aria-label="Previous page"
              aria-disabled={state.page.number <= 1} onClick={() => onList({ ...query, pageToken: state.page.previousToken })}>
              <ChevronLeft size={14} aria-hidden="true" />
            </Button>
            <span className="dns-page-number" aria-current="page" aria-label={`Page ${state.page.number}`}>{state.page.number}</span>
            <Button className="dns-text-button" aria-label="Next page" aria-disabled={!state.page.nextToken}
              onClick={() => onList({ ...query, pageToken: state.page.nextToken })}><ChevronRight size={14} aria-hidden="true" /></Button>
          </div>
        </footer>
      </>}
    </section>
  </RouteShell>;
}
