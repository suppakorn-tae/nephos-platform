// Renders the N6 collection and N21 row actions from owner-supplied data and callbacks.
"use client";

import { Checkbox } from "../../../components/ui/checkbox.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { DashboardPopover } from "../../../components/ui/popover.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { Activity, useId, useRef, useState, type ReactNode, type Ref } from "react";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import type { Ref as ResourceRef } from "../../../data/contract";
import { GroupInUse, type BlockedGroupDelete } from "./group-in-use";
import { SecurityGroupPresets, type SecurityGroupPresetsState } from "./security-group-presets";
import "./security-group-actions.css";

type GroupCommand = (id: string, trigger: HTMLButtonElement) => void;

export type SecurityGroupRow = {
  id: string;
  name: string;
  vpc: ResourceRef;
  rules: readonly { id: string; direction: "ingress" | "egress" }[];
  /** Effective policy supplied by the owner for this group. */
  outboundAllOpen: boolean;
  members?: readonly ResourceRef[];
  /** Null means no preset. Omit when provenance is unavailable. */
  preset?: ResourceRef | null;
  commands?: Partial<Record<"details" | "rename" | "addRule" | "reviewDelete", GroupCommand>>;
};

type Props = {
  project: ResourceRef;
  groups: readonly SecurityGroupRow[];
  onCreate?: (trigger: HTMLButtonElement) => void;
  onBackToVpc?: () => void;
  headingRef?: Ref<HTMLHeadingElement>;
  blockedDelete?: BlockedGroupDelete;
  detailState?: SecurityGroupPresetsState;
  /** State of the N6 listSecurityGroups read. */
  listState?:
    | { kind: "loading" | "ready" }
    | { kind: "error"; instruction: string; requestId?: string; onRetry?: () => void };
};

const columns = {
  vpc: "VPC", inbound: "Inbound rules", outbound: "Outbound", members: "Used by", preset: "From preset",
} as const;
type Column = keyof typeof columns;
const columnKeys = Object.keys(columns) as Column[];

const icons = {
  details: "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Zm13 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z",
  rename: "m4 16 12-12 4 4L8 20H4v-4Zm9-9 4 4",
  addRule: "M12 5v14M5 12h14",
  more: "M12 5h.01M12 12h.01M12 19h.01",
  delete: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-2 4 6 6",
  columns: "M4 5h16v14H4zM9 5v14m6-14v14",
};

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d={icons[name]} />
  </svg>;
}

function Disclosure({ label, icon, children }: {
  label: string;
  icon: "more" | "columns";
  children: (close: () => HTMLButtonElement | null) => ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  return <>
    <DashboardPopover open={open} onOpenChange={setOpen} trigger={
      <Button ref={trigger} className="n21-icon" aria-label={label} title={label}>
        <Icon name={icon} />
      </Button>
    } ref={panel} id={id} role="group" aria-label={label} className="n21-popover"
      onVisibility={opened => {
        if (opened) panel.current?.querySelector<HTMLElement>("button, input")?.focus();
      }}>
      {children(() => {
        setOpen(false);
        trigger.current?.focus();
        return trigger.current;
      })}
    </DashboardPopover>
  </>;
}

const rowTools = [
  ["details", "View details for"],
  ["rename", "Rename"],
  ["addRule", "Add rule to"],
] as const;

function GroupRow({ group, visible }: { group: SecurityGroupRow; visible: readonly Column[] }) {
  const { id, name, commands } = group;
  const values = {
    vpc: group.vpc.name,
    inbound: group.rules.filter(rule => rule.direction === "ingress").length,
    outbound: group.outboundAllOpen ? "All open" : group.rules.filter(rule => rule.direction === "egress").length,
    members: group.members ? group.members.map(member => member.name).join(", ") || "—" : "Unavailable",
    preset: group.preset === null ? "—" : group.preset?.name ?? "Unavailable",
  };

  return <tr role="row">
    <th role="rowheader" scope="row">
      {commands?.details ? <Button className="n21-link"
        onClick={event => commands.details?.(id, event.currentTarget)}>{name}</Button> : name}
    </th>
    {visible.map(column => <td role="cell" key={column} data-column={column} data-label={columns[column]}>
      {values[column]}
    </td>)}
    <td role="cell" className="n21-actions"><div>
      {rowTools.map(([action, label]) => {
        const command = commands?.[action];
        const accessibleName = `${label} ${name}`;
        return command && <Button key={action} className="n21-icon" data-action={action}
          aria-label={accessibleName} title={accessibleName}
          onClick={event => command(id, event.currentTarget)}><Icon name={action} /></Button>;
      })}
      {commands?.reviewDelete && <Disclosure label={`More actions for ${name}`} icon="more">{close =>
        <Button className="n21-delete" onClick={() => {
          const trigger = close();
          if (trigger) commands.reviewDelete?.(id, trigger);
        }}><Icon name="delete" />Delete group</Button>
      }</Disclosure>}
    </div></td>
  </tr>;
}

function GroupCollection({ groups, onCreate }: Pick<Props, "groups" | "onCreate">) {
  const title = useId();
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [vpc, setVpc] = useState("");
  const [hidden, setHidden] = useState<Column[]>([]);
  const [sort, setSort] = useState<"ascending" | "descending">();
  const [size, setSize] = useState(25);
  const [page, setPage] = useState(1);
  const visible = columnKeys.filter(column => !hidden.includes(column));
  const vpcs = [...new Map(groups.map(group => [group.vpc.id, group.vpc])).values()];
  const selectedVpc = vpcs.some(option => option.id === vpc) ? vpc : "";
  const matching = groups.filter(group =>
    (!selectedVpc || group.vpc.id === selectedVpc) && group.name.toLowerCase().includes(query.trim().toLowerCase()));
  if (sort) matching.sort((a, b) => sort === "ascending" ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name));
  const lastPage = Math.max(1, Math.ceil(matching.length / size));
  const currentPage = Math.min(page, lastPage);
  const start = (currentPage - 1) * size;
  const rows = matching.slice(start, start + size);
  const filtered = Boolean(query || selectedVpc);

  return <section className="n21-panel" aria-labelledby={title}>
    <header>
      <h2 id={title}>Security groups <span>({matching.length})</span></h2>
      {onCreate && <Button variant="primary" className="n21-create" onClick={event => onCreate(event.currentTarget)}>
        <Icon name="addRule" />Create group
      </Button>}
    </header>
    <div className="n21-tools">
      <Label className="n21-search">
        <Icon name="search" />
        <Input ref={search} type="search" className="form-field-control" aria-label="Filter groups" placeholder="Filter groups"
          value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} />
      </Label>
      <Select className="form-field-control" aria-label="VPC" value={selectedVpc}
        onValueChange={next => { setVpc(next); setPage(1); }}>
        <SelectItem value="">VPC</SelectItem>
        {vpcs.map(option => <SelectItem key={option.id} value={option.id}>{option.name}</SelectItem>)}
      </Select>
      <Disclosure label="Choose columns" icon="columns">{() => columnKeys.map(column => <Label key={column}>
        <Checkbox checked={visible.includes(column)} onCheckedChange={next => {
          setHidden(next === true ? hidden.filter(key => key !== column) : [...hidden, column]);
        }} />{columns[column]}
      </Label>)}</Disclosure>
      {filtered && <Button className="n21-link" onClick={() => {
        setQuery(""); setVpc(""); setPage(1); search.current?.focus();
      }}>Clear filters</Button>}
    </div>
    {rows.length ? <table role="table" aria-labelledby={title}>
      <thead role="rowgroup"><tr role="row">
        <th role="columnheader" scope="col" aria-sort={sort}>
          <Button className="n21-sort" onClick={() => {
            setSort(sort === "ascending" ? "descending" : "ascending"); setPage(1);
          }}>Name {sort && <span aria-hidden="true">{sort === "ascending" ? "↑" : "↓"}</span>}</Button>
        </th>
        {visible.map(column => <th key={column} role="columnheader" scope="col" data-column={column}>{columns[column]}</th>)}
        <th role="columnheader" scope="col"><span className="visually-hidden">Actions</span></th>
      </tr></thead>
      <tbody role="rowgroup">{rows.map(group => <GroupRow key={group.id} group={group} visible={visible} />)}</tbody>
    </table> : <EmptyState message={filtered ? "No security groups match your filters." : "No security groups in this project."} />}
    <footer>
      <Label>Rows per page <Select className="form-field-control" value={size}
        onValueChange={next => { setSize(Number(next)); setPage(1); }}>
        {[10, 25, 50].map(value => <SelectItem key={value} value={value}>{value}</SelectItem>)}
      </Select></Label>
      <div className="n21-pages" role="group" aria-label="Security group pages">
        <span>{rows.length ? `${start + 1}–${start + rows.length}` : "0"} of {matching.length}</span>
        <Button className="n21-icon" aria-label="Previous page" aria-disabled={currentPage === 1}
          onClick={() => setPage(currentPage - 1)}>‹</Button>
        <span className="n21-page" aria-current="page" aria-label={`Page ${currentPage}`}>{currentPage}</span>
        <Button className="n21-icon" aria-label="Next page" aria-disabled={currentPage === lastPage}
          onClick={() => setPage(currentPage + 1)}>›</Button>
      </div>
    </footer>
  </section>;
}

export function SecurityGroupActions({ project, groups, onCreate, onBackToVpc, headingRef, blockedDelete, listState, detailState }: Props) {
  const collection = <RouteShell scope="public" className={listState ? "n21 n6" : "n21"}>
    <nav aria-label="Breadcrumb">
      <span>{project.name}</span><span aria-hidden="true">›</span>
      {onBackToVpc ? <Button className="n21-link" onClick={onBackToVpc}>VPC</Button> : <span>VPC</span>}
      <span aria-hidden="true">›</span><span aria-current="page">Security groups</span>
    </nav>
    <h1 ref={headingRef} tabIndex={-1}>
      <span className="services-menu-icon" data-service="vpc" aria-hidden="true" />Security groups
    </h1>
    <p className="n21-intro">Firewall rules for Orbs. Inside a VPC everything is allowed by default; inbound from outside is blocked.</p>
    {listState?.kind === "loading" ? <Skeleton label="Loading security groups…" />
      : listState?.kind === "error" ? <ErrorState title="Couldn’t load security groups"
        instruction={listState.instruction} requestId={listState.requestId}
        action={listState.onRetry && <Button onClick={listState.onRetry}>Retry</Button>} />
      : <GroupCollection key={project.id} groups={groups} onCreate={onCreate} />}
  </RouteShell>;

  return <>
    <Activity mode={detailState ? "hidden" : "visible"}>{collection}</Activity>
    {detailState && <SecurityGroupPresets project={project} onBackToVpc={onBackToVpc} state={detailState} />}
    {blockedDelete && <GroupInUse {...blockedDelete} />}
  </>;
}
