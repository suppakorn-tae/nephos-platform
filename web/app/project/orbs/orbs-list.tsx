// The Orbs list frame renders the listOrbs state supplied by its owner.
"use client";

import { useEffect, useState, type CSSProperties, type ReactNode, type Ref as ReactRef } from "react";
import { EmptyState, Skeleton } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import type { Page, Ref } from "../../../data/contract";
import "../../account/services-menu.css";
import "./orbs-list.css";

type WorkloadState = "pending" | "creating" | "running" | "stopped" | "unknown" | "failed" | "deleting";

export type ListOrbsInput = {
  project: string;
  page_size?: number;
  page_token?: string;
  order_by?: string;
  q?: string;
  state?: readonly WorkloadState[];
  node?: string;
  label?: readonly string[];
};

// The table projection of OpenAPI's Orb. The owner retains the full response.
type OrbListItem = {
  id: string;
  name: string;
  state: WorkloadState;
  image?: Ref | null;
  size?: Ref | null;
  millivcpu: number;
  ram_mib: number;
  interface?: { private_ip: string; public_ip?: { address: string } | null } | null;
  home_node: Ref;
  created_at: string;
};

export type ListOrbsOutput = Page & { items: readonly OrbListItem[] };

const columns = {
  name: "Name",
  status: "Status",
  image: "Image",
  size: "Size",
  privateIp: "Private IP",
  publicIp: "Pseudo public IP",
  node: "Node",
  created: "Created",
} as const;

type Column = keyof typeof columns;
const columnOrder = Object.keys(columns) as Column[];

type Props = {
  request: ListOrbsInput;
  projectName: string;
  state: { kind: "loading" } | {
    kind: "ready";
    page: ListOrbsOutput;
    renderCells: (orb: OrbListItem) => Record<Column, ReactNode>;
  };
  /** Stable capacity for the displayed page, including during the read. */
  rowSlots: number;
  headingRef?: ReactRef<HTMLHeadingElement>;
  onBackToProject: (project: string) => void;
  onFilter: (request: ListOrbsInput) => void;
  /** Supply when the current account may open Create Orb. */
  onCreateOrb?: (project: string) => void;
  onReadGuide?: () => void;
};

export function OrbsListFrame({
  request, projectName, state, rowSlots, headingRef, onBackToProject, onFilter, onCreateOrb, onReadGuide,
}: Props) {
  const loading = state.kind === "loading";
  const firstOrb = state.kind === "ready" && state.page.total_size === 0 &&
    state.page.items.length === 0 && !state.page.next_page_token &&
    !request.page_token && !request.q && !request.state?.length && !request.node && !request.label?.length;
  const [announceLoading, setAnnounceLoading] = useState(false);

  // Populate the existing live region after it mounts. Re-rendering a pending read
  // leaves its text alone, including when the owner updates the filter draft.
  useEffect(() => setAnnounceLoading(loading), [loading]);

  return <main className="orbs-list" data-first-orb={firstOrb || undefined}>
    <nav aria-label="Breadcrumb">
      <Button className="orbs-list-project" onClick={() => onBackToProject(request.project)}>{projectName}</Button>
      <span aria-hidden="true">›</span><span aria-current="page">Orbs</span>
    </nav>
    <header>
      <h1 ref={headingRef} tabIndex={-1}>
        <span className="services-menu-icon" data-service="orbs" aria-hidden="true" />Orbs
      </h1>
      {!firstOrb && <Button className="orbs-list-create" aria-disabled={!onCreateOrb}
        aria-description={onCreateOrb ? undefined : "Requires a project member or owner."}
        onClick={() => onCreateOrb?.(request.project)}><span aria-hidden="true">+</span> Create Orb</Button>}
    </header>
    <p className="orbs-list-intro">Virtual machines in this project. Each Orb runs on one node.</p>
    {firstOrb ? <section className="orbs-list-panel orbs-list-empty" aria-label="Orb results">
      <EmptyState
        icon={<span className="services-menu-icon" data-service="orbs" />}
        title={`No Orbs in ${projectName} yet`}
        message="An Orb is a virtual machine. Pick an image and a size to create one."
        action={(onReadGuide || onCreateOrb) && <div className="orbs-list-empty-actions">
          {onReadGuide && <Button onClick={onReadGuide}>Read the guide</Button>}
          {onCreateOrb && <Button variant="primary" onClick={() => onCreateOrb(request.project)}>
            <span aria-hidden="true">+</span> Create Orb
          </Button>}
        </div>} />
    </section> : <section className="orbs-list-panel" aria-label="Orb results">
      <div className="orbs-list-tools">
        <div className="orbs-list-progress" data-loading={loading || undefined}>
          <Skeleton layout="status" label={loading && announceLoading ? "Loading Orbs…" : ""} />
        </div>
        <Input type="search" aria-label="Filter by name, IP or label" className="form-field-control"
          maxLength={128} value={request.q ?? ""} onChange={event => {
            onFilter({ ...request, q: event.target.value || undefined, page_token: undefined });
          }} />
      </div>
      <div className="orbs-list-rows" style={{ "--orb-row-slots": rowSlots } as CSSProperties}>
        <table role="table" aria-label="Orbs" aria-busy={loading}>
          <thead role="rowgroup"><tr role="row">
            {columnOrder.map(column => <th className={`orbs-column-${column}`} key={column}
              role="columnheader" scope="col">{columns[column]}</th>)}
          </tr></thead>
          {state.kind === "loading"
            ? <tbody aria-hidden="true">{Array.from({ length: rowSlots }, (_, index) =>
                <tr key={index}>{columnOrder.map(column => <td key={column}>
                  <span className="orbs-list-cell-label">{columns[column]}</span>
                  <Skeleton layout="shape" className="orbs-list-placeholder" />
                </td>)}</tr>)}</tbody>
            : <tbody role="rowgroup">{state.page.items.map(orb => {
                const cells = state.renderCells(orb);
                return <tr role="row" key={orb.id}>{columnOrder.map(column => <td role="cell" key={column}>
                  <span className="orbs-list-cell-label" aria-hidden="true">{columns[column]}</span>
                  {cells[column]}
                </td>)}</tr>;
              })}</tbody>}
        </table>
      </div>
    </section>}
  </main>;
}
