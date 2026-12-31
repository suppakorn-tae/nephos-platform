// Renders the N9 collection and delegates address actions to its owner.
"use client";

import { ArrowDown, ArrowLeftRight, ArrowUp, ChevronLeft, ChevronRight, Columns3, Copy, Plus, Search, Trash2, Unlink } from "lucide-react";
import { useId, useState } from "react";
import { EmptyState } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import { Input } from "../../../components/ui/input";
import { Select, SelectItem } from "../../../components/ui/select";
import type { Page, Ref } from "../../../data/contract";
import "../../account/services-menu.css";
import "./public-ip-rows.css";

// The pinned web bindings do not include PublicIp or the project catalog's IpPool.
type PublicIp = {
  id: string;
  address: string;
  pool: Ref;
  project_id: string;
  attached_to?: Ref | null;
  private_ip?: string | null;
  allocated_at: string;
};

type RowOperation = "getPublicIp" | "assignPublicIp" | "unassignPublicIp" | "releasePublicIp";

export type PublicIpRow = PublicIp & {
  // The owner resolves these from the attached Orb when available.
  orbHref?: string;
  vpcName?: string;
  nodeName?: string;
  can: Readonly<Record<RowOperation, boolean>>;
};

type ListChange =
  | { query: string }
  | { sort: "ascending" | "descending" }
  | { pageSize: number }
  | { page: "previous" | "next" };

export type PublicIpAction =
  | { operation: "listPublicIps"; projectId: string; change: ListChange }
  | { operation: "allocatePublicIp"; projectId: string }
  | { operation: RowOperation; projectId: string; publicIpId: string }
  | { operation: "copyAddress"; address: string };

const columns = {
  pool: "Pool", orb: "Orb", privateIp: "Private IP", vpc: "VPC", node: "Node", since: "Since",
} as const;
type Column = keyof typeof columns;
const columnOrder = Object.keys(columns) as Column[];
const since = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export type PublicIpRowsProps = {
  project: Ref;
  vpcHref: string;
  pools: readonly (Ref & { is_default: boolean })[];
  page: Page & { items: readonly PublicIpRow[] };
  quota?: { used: number; limit: number | null };
  view: {
    query: string;
    sort: "ascending" | "descending";
    visibleColumns: readonly Column[];
    pageNumber: number;
    first: number;
    pageSize: number;
    pageSizes: readonly number[];
  };
  canAllocate: boolean;
  onColumnChange: (column: Column, visible: boolean) => void;
  onAction: (action: PublicIpAction) => void;
};

function renderColumns(row: PublicIpRow) {
  const orb = row.attached_to?.name;
  const date = new Date(row.allocated_at);
  return {
    pool: row.pool.name,
    orb: orb ? (row.orbHref ? <a href={row.orbHref}>{orb}</a> : orb) : "Unassigned",
    privateIp: row.private_ip ? <code>{row.private_ip}</code> : "—",
    vpc: row.vpcName ?? "—",
    node: row.nodeName ?? "—",
    since: Number.isNaN(date.getTime()) ? "—" : <time dateTime={row.allocated_at}>{since.format(date)}</time>,
  };
}

function AssignAddressAction({ address, attached, onActivate }: {
  address: string;
  attached: boolean;
  onActivate: () => void;
}) {
  const [dismissed, setDismissed] = useState(false);
  return <span className="public-ip-move" data-dismissed={dismissed || undefined}
    onPointerLeave={() => setDismissed(false)}>
    <Button className="public-ip-plain" aria-label={`${attached ? "Move" : "Assign"} ${address}`}
      onBlur={() => setDismissed(false)} onKeyDown={event => {
        if (event.key === "Escape") setDismissed(true);
      }} onClick={onActivate}><ArrowLeftRight size={14} aria-hidden="true" />{attached ? "Move" : "Assign"}</Button>
    <span aria-hidden="true">{attached ? "Move to another Orb" : "Assign to an Orb"}</span>
  </span>;
}

export function PublicIpRows({ project, vpcHref, pools, page, quota, view, canAllocate, onColumnChange, onAction }: PublicIpRowsProps) {
  const titleId = useId();
  const defaultPool = pools.find(pool => pool.is_default);
  const visible = columnOrder.filter(column => view.visibleColumns.includes(column));
  const list = (change: ListChange) => onAction({ operation: "listPublicIps", projectId: project.id, change });
  const range = page.items.length ? `${view.first}–${view.first + page.items.length - 1}` : "0";
  const cap = quota?.limit;

  return <main className="route-shell public-ip-rows">
    <nav aria-label="Breadcrumb">
      {project.name}<ChevronRight size={12} aria-hidden="true" />
      <a href={vpcHref}>VPC</a><ChevronRight size={12} aria-hidden="true" />Pseudo public IPs
    </nav>
    <h1><span className="services-menu-icon" data-service="vpc" aria-hidden="true" />Pseudo public IPs</h1>
    <p>LAN addresses that map 1:1 to an Orb. New Orbs get one by default.</p>

    {quota && <div className="public-ip-quota">
      <div><span>Pseudo public IPs in {project.name}</span>
        <span>{cap == null ? quota.used : `${quota.used} of ${cap}`}</span></div>
      {cap != null && cap > 0 && <meter aria-label="Project pseudo public IP usage" max={cap} value={quota.used} />}
    </div>}

    <section className="public-ip-collection" aria-labelledby={titleId}>
      <div className="public-ip-tools">
        <div>
          <h2 id={titleId}>Pseudo public IPs <span>({page.total_size})</span></h2>
          {canAllocate && <Button variant="primary" onClick={() =>
            onAction({ operation: "allocatePublicIp", projectId: project.id })}>
            <Plus size={14} aria-hidden="true" />Assign to Orb
          </Button>}
        </div>
        <div>
          <div className="public-ip-filter">
            <Search size={14} aria-hidden="true" />
            <Input type="search" aria-label="Filter addresses" placeholder="Filter addresses" value={view.query}
              className="form-field-control" onChange={event => list({ query: event.target.value })} />
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button className="public-ip-plain" aria-label="Choose columns" title="Choose columns">
              <Columns3 size={14} aria-hidden="true" />
            </Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {columnOrder.map(column => <DropdownMenuCheckboxItem key={column} checked={visible.includes(column)}
                onCheckedChange={checked => onColumnChange(column, checked)}>{columns[column]}</DropdownMenuCheckboxItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {page.items.length ? <table role="table" aria-labelledby={titleId}>
        <thead role="rowgroup"><tr role="row">
          <th role="columnheader" scope="col" aria-sort={view.sort}>
            <Button className="public-ip-plain" onClick={() =>
              list({ sort: view.sort === "ascending" ? "descending" : "ascending" })}>
              Address {view.sort === "descending" ? <ArrowDown size={12} aria-hidden="true" /> : <ArrowUp size={12} aria-hidden="true" />}
            </Button>
          </th>
          {visible.map(column => <th role="columnheader" scope="col" data-column={column} key={column}>{columns[column]}</th>)}
          <th role="columnheader" scope="col"><span className="visually-hidden">Actions</span></th>
        </tr></thead>
        <tbody role="rowgroup">{page.items.map(row => {
          const cells = renderColumns(row);
          const action = (operation: RowOperation) => onAction({ operation, projectId: project.id, publicIpId: row.id });
          return <tr role="row" key={row.id}>
            <th role="rowheader" scope="row">
              {row.can.getPublicIp ? <Button className="public-ip-plain" onClick={() => action("getPublicIp")}>
                <code>{row.address}</code>
              </Button> : <code>{row.address}</code>}
            </th>
            {visible.map(column => <td role="cell" key={column}>
              <span className="public-ip-cell-label" aria-hidden="true">{columns[column]}</span><span>{cells[column]}</span>
            </td>)}
            <td role="cell" className="public-ip-action-cell"><div className="public-ip-actions">
              {row.can.assignPublicIp && <AssignAddressAction address={row.address} attached={!!row.attached_to}
                onActivate={() => action("assignPublicIp")} />}
              <Button className="public-ip-plain" aria-label={`Copy ${row.address}`}
                onClick={() => onAction({ operation: "copyAddress", address: row.address })}>
                <Copy size={14} aria-hidden="true" />Copy
              </Button>
              {row.attached_to && row.can.unassignPublicIp &&
                <Button className="public-ip-plain" aria-label={`Unassign ${row.address}`}
                  onClick={() => action("unassignPublicIp")}><Unlink size={14} aria-hidden="true" />Unassign</Button>}
              {row.can.releasePublicIp && <Button className="public-ip-plain public-ip-release"
                aria-label={`Release ${row.address}`} onClick={() => action("releasePublicIp")}>
                <Trash2 size={14} aria-hidden="true" />Release
              </Button>}
            </div></td>
          </tr>;
        })}</tbody>
      </table> : <EmptyState message={view.query ? "No addresses match your filter." : "No pseudo public IPs in this project."} />}

      <footer>
        <div className="public-ip-page-size"><span aria-hidden="true">Rows per page</span>
          <Select aria-label="Rows per page" value={view.pageSize} onValueChange={size => list({ pageSize: Number(size) })}>
            {view.pageSizes.map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
          </Select>
        </div>
        <nav aria-label="Address pages">
          <span>{range} of {page.total_size}</span>
          <Button className="public-ip-plain" aria-label="Previous page" title="Previous page" disabled={view.pageNumber <= 1}
            onClick={() => list({ page: "previous" })}><ChevronLeft size={14} aria-hidden="true" /></Button>
          <span className="public-ip-page" aria-current="page" aria-label={`Page ${view.pageNumber}`}>{view.pageNumber}</span>
          <Button className="public-ip-plain" aria-label="Next page" title="Next page" disabled={!page.next_page_token}
            onClick={() => list({ page: "next" })}><ChevronRight size={14} aria-hidden="true" /></Button>
        </nav>
      </footer>
    </section>
    <p className="public-ip-note">Addresses come from the admin’s pools on the LAN.
      {defaultPool && ` New Orbs use the default pool, ${defaultPool.name}, unless they pick another.`}</p>
  </main>;
}
