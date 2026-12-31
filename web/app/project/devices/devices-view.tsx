// Renders C33 and its C50 drawer from project-scoped reads and owner actions.
"use client";

import { Checkbox } from "../../../components/ui/checkbox.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../../../components/ui/collapsible.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { useId, useRef, useState, type Ref } from "react";
import { Alert } from "../../../components/feedback/alert";
import { NoPermission } from "../../../components/feedback/no-permission";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { Device, DeviceList } from "../../../data/contract";
import { DeviceUnavailable, type DeviceUnavailableState } from "./device-unavailable";
import "./devices.css";

const columns = { kind: "Kind", node: "Node", usedBy: "Used by", status: "Status" } as const;
type Column = keyof typeof columns;
const columnOrder = Object.keys(columns) as Column[];
type Direction = "ascending" | "descending";
type Exit = { label: string; onExit: () => void };

type Ready = {
  kind: "ready";
  rows: readonly Device[];
  total: DeviceList["total_size"];
  filter: string;
  sort: Direction;
  visibleColumns: readonly Column[];
  selectedId?: Device["id"];
  unavailable?: DeviceUnavailableState;
  cursor: {
    number: number;
    first: number;
    last: number;
    size: number;
    sizes: readonly number[];
    previous?: () => void;
    next?: () => void;
  };
  onRefresh: () => void;
  onFilter: (value: string) => void;
  onSort: (direction: Direction) => void;
  onColumnChange: (column: Column, visible: boolean) => void;
  onPageSize: (size: number) => void;
  onSelectDevice?: (id: Device["id"]) => void;
  onOpenOrb?: (id: NonNullable<Device["attached_to"]>["id"]) => void;
  onCopyId?: (id: Device["id"]) => void;
};

type DevicesState = Ready
  | { kind: "loading" }
  | { kind: "error"; instruction: string; requestId?: string; onRetry?: () => void }
  | { kind: "denied"; instruction: string; requestId?: string; exit: Exit };

function DeviceStatus({ device }: { device: Device }) {
  if (device.node_up === false) return <StatusBadge variant="neutral">Node down</StatusBadge>;
  if (device.state === "attached") return <StatusBadge>In use</StatusBadge>;
  if (device.state === "assigned") return <StatusBadge variant="success">Free</StatusBadge>;
  return <StatusBadge variant="neutral">Unavailable</StatusBadge>;
}

function DeviceRow({ device, view }: { device: Device; view: Ready }) {
  const orb = device.attached_to;
  const visible = (column: Column) => view.visibleColumns.includes(column);
  const address = <code className="c33-pci">{device.pci_address}</code>;
  return <tr role="row" data-selected={view.selectedId === device.id || undefined}>
    <th role="rowheader" scope="row">
      {view.onSelectDevice
        ? <Button className="c33-link c33-device-name" aria-label={device.description} aria-description={device.pci_address}
            aria-current={view.selectedId === device.id ? "true" : undefined}
            onClick={() => view.onSelectDevice?.(device.id)}>{device.description}{address}</Button>
        : <><strong>{device.description}</strong>{address}</>}
    </th>
    {visible("kind") && <td role="cell" data-label={columns.kind}>{device.class ?? "—"}</td>}
    {visible("node") && <td role="cell" data-label={columns.node}>{device.node.name}</td>}
    {visible("usedBy") && <td role="cell" data-label={columns.usedBy}>{orb && view.onOpenOrb
      ? <Button className="c33-link" onClick={() => view.onOpenOrb?.(orb.id)}>{orb.name}</Button>
      : <span>{orb?.name ?? "—"}</span>}</td>}
    {visible("status") && <td role="cell" data-label={columns.status}><DeviceStatus device={device} /></td>}
    {view.onCopyId && <td role="cell" className="c33-row-action">
      <Button className="c33-link" aria-label={`Copy device ID for ${device.description}`}
        onClick={() => view.onCopyId?.(device.id)}>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor">
          <rect x="5" y="5" width="8" height="8" rx="1" /><path d="M3 11H2V2h9v1" />
        </svg>
        Copy device ID
      </Button>
    </td>}
  </tr>;
}

export function ProjectDevicesView({ projectName, state, onBackToOrbs, headingRef }: {
  projectName: string;
  state: DevicesState;
  onBackToOrbs?: () => void;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  const [columnsOpen, setColumnsOpen] = useState(false);
  const columnTrigger = useRef<HTMLButtonElement>(null);
  const listHeading = useId();
  const filterInput = useRef<HTMLInputElement>(null);
  return <RouteShell scope="public" className="c33">
    <nav aria-label="Breadcrumb">
      <span>{projectName}</span><span aria-hidden="true">›</span>
      {onBackToOrbs ? <Button className="c33-link" onClick={onBackToOrbs}>Orb</Button> : <span>Orb</span>}
      <span aria-hidden="true">›</span><span aria-current="page">Devices</span>
    </nav>
    <h1 ref={headingRef} tabIndex={-1}>
      <span aria-hidden="true" className="services-menu-icon" data-service="orbs" />Devices
    </h1>
    <NoPermission access={state.kind === "denied" ? state : { kind: "allowed" }}>
      <p className="c33-intro">Devices an admin assigned to {projectName}. One Orb uses a device at a time.</p>
      <section className="c33-panel" aria-labelledby={listHeading} aria-busy={state.kind === "loading"}>
        <header>
          <h2 id={listHeading}>Devices {state.kind === "ready" && <span>({state.total})</span>}</h2>
          {state.kind === "ready" && <Button aria-label="Refresh devices" title="Refresh devices" onClick={state.onRefresh}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 5v5h-5M4 19v-5h5M20 10A8 8 0 0 0 6 6m-2 8a8 8 0 0 0 14 4" />
            </svg>
          </Button>}
        </header>
        {state.kind === "loading" && <Skeleton label="Loading devices…" />}
        {state.kind === "error" && <ErrorState title="Couldn’t load devices" instruction={state.instruction}
          requestId={state.requestId} action={state.onRetry && <Button autoFocus onClick={state.onRetry}>Retry</Button>} />}
        {state.kind === "ready" && <>
          <div className="c33-tools">
            <Label className="c33-filter">
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <circle cx="10" cy="10" r="6" /><path d="m15 15 5 5" />
              </svg>
              <Input ref={filterInput} className="form-field-control" type="search" aria-label="Filter devices" placeholder="Filter devices"
                value={state.filter} onChange={event => state.onFilter(event.target.value)} />
            </Label>
            <Collapsible className="c33-columns" open={columnsOpen} onOpenChange={setColumnsOpen} onKeyDown={event => {
              if (event.key !== "Escape" || !columnsOpen) return;
              event.stopPropagation();
              setColumnsOpen(false);
              columnTrigger.current?.focus();
            }}>
              <CollapsibleTrigger ref={columnTrigger} aria-label="Choose columns" title="Choose columns">
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor">
                  <rect x="2.5" y="3" width="11" height="10" rx="1" /><path d="M6 3v10m4-10v10" />
                </svg>
              </CollapsibleTrigger>
              <CollapsibleContent>{columnOrder.map(column => <Label key={column}>
                <Checkbox checked={state.visibleColumns.includes(column)}
                  onCheckedChange={next => state.onColumnChange(column, next === true)} />{columns[column]}
              </Label>)}</CollapsibleContent>
            </Collapsible>
          </div>
          {state.rows.length > 0 ? <table role="table" aria-labelledby={listHeading}>
            <thead role="rowgroup"><tr role="row">
              <th role="columnheader" scope="col" aria-sort={state.sort}>
                <Button className="c33-sort" aria-label="Sort by device name" onClick={() =>
                  state.onSort(state.sort === "ascending" ? "descending" : "ascending")}>
                  Device <span aria-hidden="true">{state.sort === "ascending" ? "↑" : "↓"}</span>
                </Button>
              </th>
              {columnOrder.filter(column => state.visibleColumns.includes(column)).map(column => <th role="columnheader" scope="col" key={column}>{columns[column]}</th>)}
              {state.onCopyId && <th role="columnheader" scope="col"><span className="visually-hidden">Actions</span></th>}
            </tr></thead>
            <tbody role="rowgroup">{state.rows.map(device => <DeviceRow key={device.id} device={device} view={state} />)}</tbody>
          </table> : <EmptyState message={state.filter ? "No devices match your filter." : "No devices assigned to this project."}
            action={state.filter && <Button onClick={() => {
              state.onFilter("");
              filterInput.current?.focus();
            }}>Clear filter</Button>} />}
          <footer>
            <Label>Rows per page <Select className="form-field-control" value={state.cursor.size}
              onValueChange={next => state.onPageSize(Number(next))}>
              {state.cursor.sizes.map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
            </Select></Label>
            <div className="c33-pagination" aria-label="Device pages" role="group">
              <span>{state.rows.length ? `${state.cursor.first}–${state.cursor.last}` : "0"} of {state.total}</span>
              <Button aria-label="Previous page" aria-disabled={!state.cursor.previous} onClick={state.cursor.previous}>
                <span aria-hidden="true">‹</span>
              </Button>
              <span className="c33-page" aria-current="page" aria-label={`Page ${state.cursor.number}`}>{state.cursor.number}</span>
              <Button aria-label="Next page" aria-disabled={!state.cursor.next} onClick={state.cursor.next}>
                <span aria-hidden="true">›</span>
              </Button>
            </div>
          </footer>
        </>}
      </section>
      {state.kind === "ready" && <Alert>
        <div className="c33-note">
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor">
            <circle cx="8" cy="8" r="6.5" /><path d="M8 7v4m0-6v1" />
          </svg>
          <strong>An Orb with a device stays on that device’s node.</strong></div>
      </Alert>}
    </NoPermission>
    {state.kind === "ready" && state.unavailable && <DeviceUnavailable key={state.unavailable.deviceId}
      device={state.rows.find(device => device.id === state.unavailable?.deviceId)} state={state.unavailable} />}
  </RouteShell>;
}
