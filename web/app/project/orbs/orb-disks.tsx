// Renders the current Orb attachments and delegates volume navigation.
"use client";

import { Camera, Info, Link2, Maximize2, Pencil, Plus } from "lucide-react";
import { useId, type ReactNode } from "react";
import { Alert } from "../../../components/feedback/alert";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import type { Page, Problem, Ref } from "../../../data/contract";
import "./orb-disks.css";

type OrbDiskScope = { project: string; orb: string };

// Local display projection of OpenAPI Volume and VolumeList. Freshness comes from the read owner.
export type OrbDisk = Ref & {
  project_id: string;
  kind: "root" | "data";
  state: "creating" | "ready" | "lost" | "deleting" | "unknown";
  attachment: "in_use" | "detached";
  attached_to?: Ref | null;
  size_gib: number;
  used_bytes?: number | null;
  usageFresh?: boolean;
  pool: Ref;
  delete_with_workload?: boolean;
  device_name?: string | null;
  etag?: string;
};

type DiskTarget = OrbDiskScope & { volume: string };
type VersionedDiskTarget = DiskTarget & { ifMatch: string };
export type OrbDisksProps = {
  target: OrbDiskScope;
  listVolumes:
    | { kind: "loading" }
    | { kind: "error"; problem: Problem }
    | { kind: "ready"; data: Page & { items: readonly OrbDisk[] } };
  // Presence authorizes opening the next screen. Its owner supplies the draft and submits it.
  actions?: {
    createVolume?: (target: OrbDiskScope) => void;
    attachVolume?: (target: OrbDiskScope & { node: string }) => void;
    updateVolume?: (target: VersionedDiskTarget) => void;
    growVolume?: (target: VersionedDiskTarget & { size_gib: number }) => void;
    openVolume?: (target: DiskTarget) => void;
    openSnapshots?: (target: DiskTarget) => void;
    nextPage?: (input: OrbDiskScope & { page_token: string }) => void;
    retry?: (target: OrbDiskScope) => void;
  };
  onBackToDetails: (target: OrbDiskScope) => void;
};

const gib = 1024 ** 3;
const freeFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const columns = ["Kind", "Size", "Used", "Pool", "Delete with Orb", "Device", "Free space"];

function usage(disk: OrbDisk) {
  const bytes = disk.used_bytes;
  const capacity = disk.size_gib * gib;
  if (!disk.usageFresh || disk.state !== "ready" || bytes == null || !Number.isFinite(bytes) || bytes < 0 || capacity <= 0) {
    return undefined;
  }
  return { percent: Math.min(100, bytes / capacity * 100), free: Math.max(0, capacity - bytes) / gib };
}

function Cell({ label, children }: { label: string; children: ReactNode }) {
  return <td role="cell"><span className="orb-disk-label" aria-hidden="true">{label}</span>{children}</td>;
}

export function OrbDisks({ target, listVolumes, actions, orb, node }: Omit<OrbDisksProps, "onBackToDetails"> & {
  orb: string;
  node: Ref;
}) {
  const heading = useId();
  const page = listVolumes.kind === "ready" ? listVolumes.data : undefined;
  const disks = page?.items.filter(disk => disk.project_id === target.project && disk.attachment === "in_use" &&
    (disk.attached_to === undefined || disk.attached_to?.id === target.orb));
  const cursor = page?.next_page_token;

  return <section className="orb-disks" aria-labelledby={heading}>
    <div className="orb-disks-panel">
      <header className="orb-disks-header">
        <h2 id={heading}>Disks</h2>
        {page && disks && <span>({disks.length === page.items.length ? page.total_size : disks.length})</span>}
        <div className="orb-disks-controls">
          <Button disabled={!actions?.attachVolume} onClick={() => actions?.attachVolume?.({ ...target, node: node.id })}>
            <Link2 size={14} aria-hidden="true" />Attach volume
          </Button>
          <Button variant="primary" disabled={!actions?.createVolume} onClick={() => actions?.createVolume?.(target)}>
            <Plus size={14} aria-hidden="true" />Create volume
          </Button>
        </div>
      </header>
      {listVolumes.kind === "loading" && <Skeleton layout="status" label="Loading disks…" />}
      {listVolumes.kind === "error" && <ErrorState title="Disks could not be loaded"
        instruction={listVolumes.problem.status === 403 ? "You no longer have access to these disks." : listVolumes.problem.title}
        requestId={listVolumes.problem.request_id} action={actions?.retry &&
          <Button onClick={() => actions.retry?.(target)}>Retry</Button>} />}
      {disks?.length === 0 && <EmptyState message="No attached disks." />}
      {!!disks?.length && <table role="table" aria-labelledby={heading}>
        <thead role="rowgroup"><tr role="row">
          <th scope="col" role="columnheader">Name</th>
          {columns.map(label => <th scope="col" role="columnheader" key={label}>{label}</th>)}
          <th scope="col" role="columnheader" aria-label="Actions" />
        </tr></thead>
        <tbody role="rowgroup">{disks.map(disk => {
          const reading = usage(disk);
          const diskTarget = { ...target, volume: disk.id };
          const versioned = disk.etag ? { ...diskTarget, ifMatch: disk.etag } : undefined;
          return <tr role="row" key={disk.id}>
            <th scope="row" role="rowheader">{actions?.openVolume ?
              <Button className="orb-disk-link" onClick={() => actions.openVolume?.(diskTarget)}>{disk.name}</Button> : disk.name}</th>
            <Cell label="Kind">{disk.kind === "root" ? "Root" : "Data"}</Cell>
            <Cell label="Size">{disk.size_gib} GiB</Cell>
            <Cell label="Used">{reading ? <span className="orb-disk-usage">
              <span className="orb-disk-track" aria-hidden="true"><span style={{ width: `${reading.percent}%` }} /></span>
              {Math.round(reading.percent)}%
            </span> : "Unknown"}</Cell>
            <Cell label="Pool">{disk.pool.name}</Cell>
            <Cell label="Delete with Orb">{disk.delete_with_workload === undefined ? "Unknown" :
              <span className="orb-details-chip">{disk.delete_with_workload ? "Yes" : "No"}</span>}</Cell>
            <Cell label="Device">{disk.device_name ? <code>{disk.device_name}</code> : "Unknown"}</Cell>
            <Cell label="Free space">{reading ? `${freeFormat.format(reading.free)} GiB` : "Unknown"}</Cell>
            <td role="cell">
              <div className="orb-disk-actions">
                <span>{versioned && actions?.updateVolume && <Button aria-label={`Edit ${disk.name}`}
                  title={`Edit ${disk.name}`} onClick={() => actions.updateVolume?.(versioned)}><Pencil size={14} aria-hidden="true" /></Button>}</span>
                <span>{versioned && actions?.growVolume && <Button aria-label={`Grow ${disk.name}`}
                  title={`Grow ${disk.name}`} onClick={() => actions.growVolume?.({ ...versioned, size_gib: disk.size_gib })}>
                  <Maximize2 size={14} aria-hidden="true" /></Button>}</span>
                <span>{actions?.openSnapshots && <Button aria-label={`Open snapshots for ${disk.name}`}
                  title={`Open snapshots for ${disk.name}`} onClick={() => actions.openSnapshots?.(diskTarget)}>
                  <Camera size={14} aria-hidden="true" /></Button>}</span>
              </div>
            </td>
          </tr>;
        })}</tbody>
      </table>}
      {cursor && actions?.nextPage && <footer><Button onClick={() => actions.nextPage?.({ ...target, page_token: cursor })}>
        Next page
      </Button></footer>}
    </div>
    <Alert>
      <p className="orb-disks-note"><Info size={14} aria-hidden="true" /><span>
        <strong>Disks stay on {node.name} with {orb}.</strong>{" "}
        {actions?.growVolume && "Grow a disk from its row. "}Disks never shrink.
      </span></p>
    </Alert>
  </section>;
}
