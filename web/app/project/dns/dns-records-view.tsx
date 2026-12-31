// Renders N11 and its N33–N35 overlays from the owner's scoped state.
"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type Ref } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Columns3, Copy, Pencil, Plus, Search, Trash2, TriangleAlert, X } from "lucide-react";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
import { RouteShell } from "../../../components/route-shell";
import * as AlertDialog from "../../../components/ui/alert-dialog";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { Select, SelectItem } from "../../../components/ui/select";
import { StatusBadge } from "../../../components/ui/status-badge";
import "../../account/services-menu.css";
import "../../admin/users/_edit-user/edit-user.css";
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

export type EditDnsRecordDraft = { value: string; ttl: string };

type RecordWriteFailure = { instruction: string; requestId?: string } &
  ({ kind: "rejected" } | { kind: "stale"; onRefresh: () => void });

// The dashboard binding does not yet include updateDnsRecord. This intent
// carries its OpenAPI path parameters, If-Match header and merge patch.
export type UpdateDnsRecordRequest = Scope & {
  recordId: string;
  ifMatch: string;
  body: { value?: string; ttl?: number };
};

export type DnsRecordEditor = Scope & {
  record: Pick<DnsRecordRow, "id" | "name" | "type" | "source">;
  ifMatch: string;
  canUpdate: boolean;
  draft: EditDnsRecordDraft;
  pending?: boolean;
  failure?: RecordWriteFailure;
  onDraftChange: (draft: EditDnsRecordDraft) => void;
  onSave: (request: UpdateDnsRecordRequest) => void;
  onCancel: () => void;
};

// deleteDnsRecord takes the scoped path parameters and the reviewed If-Match header.
export type DeleteDnsRecordRequest = Scope & { recordId: string; ifMatch: string };

export type DnsRecordDeletion = Scope & {
  record: Pick<DnsRecordRow, "id" | "name" | "type" | "source">;
  automaticRecordWorkloadName?: string;
  ifMatch: string;
  canDelete: boolean;
  pending?: boolean;
  failure?: RecordWriteFailure;
  onDelete: (request: DeleteDnsRecordRequest) => void;
  onCancel: () => void;
};

export type AutomaticDnsRecordTarget = Scope & { recordId: string };

type AutomaticDnsRecordDetails = {
  onOpen: (target: AutomaticDnsRecordTarget) => void;
  selection?: AutomaticDnsRecordTarget & {
    canTakeNextStep: boolean;
    onNextStep: (target: AutomaticDnsRecordTarget) => void;
    onClose: () => void;
  };
};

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
  editor?: DnsRecordEditor;
  deletion?: DnsRecordDeletion;
  automaticDetails?: AutomaticDnsRecordDetails;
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

function RecordsTable({ rows, visible, sort, onSort, onAction, showRecordActionHints, onOpenAutomatic }: {
  rows: Ready["rows"];
  visible: readonly Column[];
  sort: DnsRecordsQuery["orderBy"];
  onSort: () => void;
  onAction: (action: RowAction) => void;
  showRecordActionHints?: Props["showRecordActionHints"];
  onOpenAutomatic?: (recordId: string) => void;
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
          {automatic && onOpenAutomatic && <Button className="dns-text-button dns-automatic-open"
            aria-label={`View details for ${row.name}`}
            onClick={() => onOpenAutomatic(row.id)}>Details</Button>}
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
  showRecordActionHints, editor, deletion, automaticDetails }: Props) {
  const headingId = useId();
  const sizeId = useId();
  const [visible, setVisible] = useState<readonly Column[]>(columnKeys);
  const scope = { projectId: query.projectId, vpcId: query.vpcId };
  const selection = automaticDetails?.selection;
  const automaticRecord = state.kind === "ready" && selection?.projectId === scope.projectId &&
    selection.vpcId === scope.vpcId &&
    state.rows.find(row => row.id === selection.recordId && row.source === "automatic");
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
          onOpenAutomatic={automaticDetails && (recordId => automaticDetails.onOpen({ ...scope, recordId }))}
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
    {editor?.projectId === scope.projectId && editor.vpcId === scope.vpcId &&
      <EditDnsRecord key={editor.record.id} editor={editor} vpcName={vpcs.find(vpc => vpc.id === scope.vpcId)?.name} />}
    {deletion?.projectId === scope.projectId && deletion.vpcId === scope.vpcId &&
      <DeleteDnsRecord key={deletion.record.id} deletion={deletion} />}
    {selection && automaticRecord &&
      <AutomaticDnsRecord key={automaticRecord.id} record={automaticRecord} selection={selection} />}
  </RouteShell>;
}

function AutomaticDnsRecord({ record, selection }: {
  record: DnsRecordRow;
  selection: NonNullable<AutomaticDnsRecordDetails["selection"]>;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const { projectId, vpcId, recordId, canTakeNextStep, onNextStep, onClose } = selection;

  useLayoutEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    const heading = element?.closest("main")?.querySelector("h1");
    element?.showModal();
    close.current?.focus();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
      else heading?.focus();
    };
  }, []);

  return <ModalDialog ref={dialog} className="edit-user-drawer dns-automatic-record"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`}>Automatic DNS record</h2>
        <p>DNS records</p>
      </div>
      <Button aria-label="Dismiss automatic DNS record" onClick={onClose}><X size={14} aria-hidden="true" /></Button>
    </header>
    <div className="edit-user-body dns-automatic-body">
      <dl>
        <dt>Name</dt><dd><strong>{record.name}</strong></dd>
        <dt>Type</dt><dd>{record.type}</dd>
        <dt>Value</dt><dd><code>{record.value}</code></dd>
        <dt>Source</dt><dd>{sources[record.source]}</dd>
      </dl>
      <section className="dns-automatic-guidance">
        <h3>Next step</h3>
        <p id={`${id}-description`}>Change the associated workload to update this record. Its reverse record follows the address.</p>
      </section>
    </div>
    <footer className="edit-user-footer">
      <Button ref={close} onClick={onClose}>Close</Button>
      <Button variant="primary" aria-disabled={!canTakeNextStep}
        onClick={() => onNextStep({ projectId, vpcId, recordId })}>Next step</Button>
    </footer>
  </ModalDialog>;
}

function DeleteDnsRecord({ deletion }: { deletion: DnsRecordDeletion }) {
  const { record, automaticRecordWorkloadName, failure, pending = false, onCancel, onDelete } = deletion;
  const returnFocus = useRef<{ trigger: HTMLElement; heading: HTMLElement | null }>(null);
  const allowed = deletion.canDelete && record.source === "user";
  const canConfirm = allowed && Boolean(deletion.ifMatch) && failure?.kind !== "stale";

  return <AlertDialog.Root open onOpenChange={open => { if (!open && !pending) onCancel(); }}>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="confirm-overlay" />
      <AlertDialog.Content className="confirm-dialog dns-delete-dialog"
        onOpenAutoFocus={() => {
          const trigger = document.activeElement;
          if (trigger instanceof HTMLElement) {
            returnFocus.current = { trigger, heading: trigger.closest("main")?.querySelector("h1") ?? null };
          }
        }}
        onCloseAutoFocus={event => {
          event.preventDefault();
          const target = returnFocus.current;
          if (target?.trigger.isConnected) target.trigger.focus();
          else target?.heading?.focus();
        }}
        onEscapeKeyDown={event => { if (pending) event.preventDefault(); }}>
        <header className="dns-delete-header">
          <TriangleAlert size={16} aria-hidden="true" />
          <AlertDialog.Title className="confirm-dialog-title">Delete {record.name}?</AlertDialog.Title>
          <Button className="dns-delete-close" aria-label="Close" aria-disabled={pending} onClick={onCancel}>
            <X size={14} aria-hidden="true" />
          </Button>
        </header>
        <div className="dns-delete-body">
          <AlertDialog.Description className="confirm-dialog-description">
            {record.source === "user"
              ? `This removes the manual ${record.type}. ${automaticRecordWorkloadName
                ? `The A and PTR records created for ${automaticRecordWorkloadName} stay in place.`
                : "Automatic A and PTR records stay in place."}`
              : "Automatic records stay in place."}
          </AlertDialog.Description>
          {!allowed && <p role="status">{record.source === "automatic"
            ? "This record is managed automatically."
            : "You don’t have permission to delete this DNS record."}</p>}
          {failure && <ErrorState title="Couldn’t delete DNS record" instruction={failure.instruction}
            requestId={failure.requestId} action={failure.kind === "stale" && allowed &&
              <Button aria-disabled={pending} onClick={failure.onRefresh}>Refresh record</Button>} />}
        </div>
        <footer className="confirm-dialog-actions dns-delete-footer">
          <AlertDialog.Cancel asChild><Button aria-disabled={pending}>Cancel</Button></AlertDialog.Cancel>
          <Button variant="destructive" aria-disabled={!canConfirm} pending={pending} pendingLabel="Deleting…"
            onClick={() => {
              if (canConfirm) onDelete({
                projectId: deletion.projectId, vpcId: deletion.vpcId, recordId: record.id, ifMatch: deletion.ifMatch,
              });
            }}>Delete record</Button>
        </footer>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}

function EditDnsRecord({ editor, vpcName }: { editor: DnsRecordEditor; vpcName?: string }) {
  const { record, draft, failure, pending = false, onCancel, onDraftChange, onSave } = editor;
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const value = useRef<HTMLInputElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const allowed = editor.canUpdate && record.source === "user";
  const readOnly = !allowed || pending;
  const ttl = Number(draft.ttl);
  const validTtl = Number.isInteger(ttl) && ttl >= 1 && ttl <= 86400;
  const canSave = !readOnly && validTtl && failure?.kind !== "stale";

  useLayoutEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    (value.current?.readOnly ? close.current : value.current)?.focus();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement) trigger.focus();
    };
  }, []);

  return <ModalDialog ref={dialog} className="edit-user-drawer dns-record-editor"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
    onCancel={event => { event.preventDefault(); onCancel(); }}>
    <form className="edit-user-form" autoComplete="off" onSubmit={event => {
      event.preventDefault();
      if (canSave) onSave({
        projectId: editor.projectId, vpcId: editor.vpcId, recordId: record.id,
        ifMatch: editor.ifMatch, body: { value: draft.value, ttl },
      });
    }}>
      <header className="edit-user-header">
        <div>
          <h2 id={`${id}-title`}>Edit DNS record</h2>
          <p id={`${id}-description`}>Networking / Save record</p>
        </div>
        <Button ref={close} aria-label="Close edit DNS record" onClick={onCancel}><X size={14} aria-hidden="true" /></Button>
      </header>
      <div className="edit-user-body dns-record-editor-body">
        <dl><dt>VPC</dt><dd>{vpcName ?? "Unavailable"}</dd></dl>
        <FormField id={`${id}-name`} label="Name">
          {control => <Input {...control} value={record.name} readOnly />}
        </FormField>
        <dl><dt>Type</dt><dd>{record.type}</dd></dl>
        <FormField id={`${id}-value`} label="Value">
          {control => <Input {...control} ref={value} value={draft.value} readOnly={readOnly} spellCheck={false}
            onChange={event => onDraftChange({ ...draft, value: event.target.value })} />}
        </FormField>
        <FormField id={`${id}-ttl`} label="TTL in seconds"
          hint="Clients may continue using the old value until their cached record expires."
          messages={!validTtl && draft.ttl !== "" ? ["Enter a whole number from 1 to 86400 seconds."] : undefined}>
          {control => <Input {...control} type="number" min={1} max={86400} step={1} required
            value={draft.ttl} readOnly={readOnly} onChange={event => onDraftChange({ ...draft, ttl: event.target.value })} />}
        </FormField>
        {!allowed && <p role="status">You don’t have permission to edit this DNS record.</p>}
        {failure && <ErrorState title="Couldn’t save DNS record" instruction={failure.instruction}
          requestId={failure.requestId} action={failure.kind === "stale" && allowed &&
            <Button aria-disabled={pending} onClick={failure.onRefresh}>Refresh record</Button>} />}
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" aria-disabled={!canSave}
          pending={pending} pendingLabel="Saving…">Save record</Button>
      </footer>
    </form>
  </ModalDialog>;
}
