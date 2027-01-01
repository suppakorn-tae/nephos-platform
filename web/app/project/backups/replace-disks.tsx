// S21 reviews the current replacement impact and emits a restoreBackup intent.
"use client";

import { ArrowRight, TriangleAlert, X } from "lucide-react";
import type { RefObject } from "react";
import * as AlertDialog from "../../../components/ui/alert-dialog";
import { Button } from "../../../components/ui/button";
import { restoreTakenLabel, type RestorePoint } from "./restore-points-view";
import "./replace-disks.css";

// Local projections of AttachedVolume, RestoreDiskMapping and the replace branch of
// RestoreRequest. Replace these with generated bindings when the backup/Orb API is generated.
export type ReplacementOrb = {
  id: string;
  name: string;
  etag: string;
  volumes: readonly { id: string; name: string; kind: "root" | "data"; size_gib: number }[];
};

export type RestoreDiskMapping = { source_volume_id: string; target_volume_id: string };

export type ReplaceDisksIntent = {
  projectId: string;
  backupId: string;
  request: {
    mode: "replace";
    target_orb_id: string;
    target_orb_etag: string;
    disk_mappings: readonly RestoreDiskMapping[];
  };
};

type Props = {
  projectId: string;
  backup: RestorePoint;
  orb: ReplacementOrb;
  mappings: readonly RestoreDiskMapping[];
  now: string;
  /** The owner verifies permission and current target eligibility before enabling Replace. */
  canReplace: boolean;
  returnFocus: RefObject<HTMLElement | null>;
  onCancel: () => void;
  onReplace: (intent: ReplaceDisksIntent) => void;
};

const gib = 2 ** 30;
const diskKind = { root: "Root disk", data: "Data disk" } as const;

export function ReplaceDisks({ projectId, backup, orb, mappings, now, canReplace, returnFocus,
  onCancel, onReplace }: Props) {
  const taken = restoreTakenLabel(backup.finished_at ?? backup.started_at, now).replace(", ", " at ");
  const rows = backup.files.map(file => {
    const matches = mappings.filter(mapping => mapping.source_volume_id === file.source_volume_id);
    const mapping = matches.length === 1 ? matches[0] : undefined;
    const candidates = orb.volumes.filter(volume => volume.id === mapping?.target_volume_id);
    const volume = candidates.length === 1 ? candidates[0] : undefined;
    const target = volume && volume.kind === file.kind && volume.size_gib * gib >= file.source_size_bytes
      && mappings.filter(entry => entry.target_volume_id === volume.id).length === 1 ? volume : undefined;
    return { file, target };
  });
  const resolved = rows.length > 0 && rows.length === mappings.length &&
    new Set(backup.files.map(file => file.source_volume_id)).size === rows.length &&
    rows.every(row => row.target !== undefined);
  const eligible = canReplace && backup.state === "succeeded" && backup.manifest_verified &&
    /^"[\x21\x23-\x7e]+"$/.test(orb.etag);

  return <AlertDialog.Root open onOpenChange={open => { if (!open) onCancel(); }}>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="confirm-overlay replace-disks-overlay" />
      <AlertDialog.Content className="confirm-dialog replace-disks-dialog" onCloseAutoFocus={event => {
        event.preventDefault();
        if (returnFocus.current?.isConnected) returnFocus.current.focus();
      }}>
        <header className="replace-disks-header">
          <TriangleAlert size={16} aria-hidden="true" />
          <AlertDialog.Title className="confirm-dialog-title">Replace the disks of {orb.name}?</AlertDialog.Title>
          <Button className="replace-disks-close" aria-label="Close" title="Close" onClick={onCancel}>
            <X size={14} aria-hidden="true" />
          </Button>
        </header>
        <div className="replace-disks-body">
          <AlertDialog.Description className="confirm-dialog-description">
            {orb.name} will stop. This will overwrite the current disk contents.
          </AlertDialog.Description>
          {(!resolved || !eligible) && <p className="replace-disks-blocked">
            {resolved ? "Disk replacement is unavailable for this restore point or Orb."
              : "Every backup disk needs a distinct, compatible target before you can replace disks."}
          </p>}
          {rows.map(({ file, target }, index) => {
            const sameDisk = rows.length === 1 && target?.id === file.source_volume_id &&
              target.name === file.volume?.name && target.size_gib * gib === file.source_size_bytes;
            return <div className="replace-disks-mapping" key={index}>
              <dl>
                <dt>Restore point</dt>
                <dd>{taken}</dd>
                {!sameDisk && <dd className="replace-disks-file">
                  {diskKind[file.kind]} · {file.volume?.name ?? file.source_volume_id} · {file.source_size_bytes / gib} GiB
                </dd>}
              </dl>
              <ArrowRight size={20} strokeWidth={3} aria-hidden="true" />
              <dl>
                <dt>{diskKind[file.kind]}</dt>
                <dd>{target ? `${target.name} · ${target.size_gib} GiB` : "Target unresolved"}</dd>
              </dl>
            </div>;
          })}
        </div>
        <footer className="confirm-dialog-actions replace-disks-footer">
          <AlertDialog.Cancel asChild><Button>Cancel</Button></AlertDialog.Cancel>
          <Button variant="destructive" aria-disabled={!resolved || !eligible} onClick={() => onReplace({
            projectId, backupId: backup.id,
            request: { mode: "replace", target_orb_id: orb.id, target_orb_etag: orb.etag, disk_mappings: mappings },
          })}>Replace disks</Button>
        </footer>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}
