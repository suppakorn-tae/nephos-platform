// S12 renders the deleteVolume review for a detached volume and emits the scoped intent.
"use client";

import { TriangleAlert, X } from "lucide-react";
import { useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import * as AlertDialog from "../../../components/ui/alert-dialog";
import { Button } from "../../../components/ui/button";
import type { VolumeListRow } from "./volumes-view";
import "./volume-delete.css";

// The generated contract does not expose deleteVolume yet. This is the S12
// projection of DELETE /projects/{project}/volumes/{volume}: no request body,
// If-Match carries the volume ETag from the previous read, the answer is
// 202 Accepted (x-lro) and 409 RESOURCE_IN_USE while the volume is attached.
// The owner handles authorization, the request and its result.
export type DeleteVolumeRequest = {
  projectId: string;
  volumeId: string;
  ifMatch: string;
};

export type VolumeDeleteFailure = {
  message: string;
  requestId?: string;
};

export type VolumeDeleteProps = {
  projectId: string;
  volume: Pick<VolumeListRow, "id" | "name" | "size_gib" | "attachment" | "snapshot_count"> & { etag?: string };
  /** Supply when the signed-in member may delete this volume. */
  canDelete?: boolean;
  pending?: boolean;
  failure?: VolumeDeleteFailure;
  onDelete: (request: DeleteVolumeRequest) => void;
  onCancel: () => void;
};

export function VolumeDelete({ projectId, volume, canDelete = false, pending = false, failure,
  onDelete, onCancel }: VolumeDeleteProps) {
  const opener = useRef<HTMLElement | null>(null);
  const attached = volume.attachment === "in_use";
  const strongTag = volume.etag && /^"[^"\s]*"$/.test(volume.etag) ? volume.etag : undefined;
  const editable = canDelete && !attached && Boolean(strongTag) && !pending && !failure;
  const snapshots = volume.snapshot_count ?? 0;

  return <AlertDialog.Root open onOpenChange={open => {
    if (!open && !pending) onCancel();
  }}>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="confirm-overlay" />
      <AlertDialog.Content className="confirm-dialog volume-delete-dialog"
        onOpenAutoFocus={() => {
          if (document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
        }}
        onCloseAutoFocus={event => {
          event.preventDefault();
          opener.current?.focus();
        }}>
        <header className="volume-delete-header">
          <TriangleAlert size={16} aria-hidden="true" />
          <AlertDialog.Title className="confirm-dialog-title">Delete {volume.name}?</AlertDialog.Title>
          <Button className="volume-delete-close" aria-label="Close" title="Close" aria-disabled={pending}
            onClick={onCancel}><X size={14} aria-hidden="true" /></Button>
        </header>
        <div className="volume-delete-body">
          <AlertDialog.Description className="confirm-dialog-description">
            {attached
              ? "This volume is attached. Nephos refuses deletion while a volume stays attached. Detach it first, then delete."
              : <>This detached volume contains {volume.size_gib} GiB of allocated capacity. Deletion removes its data permanently.
                {snapshots > 0 && <> Its {snapshots} {snapshots === 1 ? "snapshot" : "snapshots"} {snapshots === 1 ? "goes" : "go"} with it.</>}</>}
          </AlertDialog.Description>
          {!canDelete && !attached && <p role="status">You don’t have permission to delete this volume.</p>}
          {canDelete && !attached && !strongTag && <p role="status">Refresh the volume to review its current state before deleting it.</p>}
          {failure && <Alert tone="error">{failure.message}
            {failure.requestId && <span className="volume-delete-request"> Request {failure.requestId}</span>}
          </Alert>}
        </div>
        <footer className="confirm-dialog-actions volume-delete-footer">
          <AlertDialog.Cancel asChild>
            <Button aria-disabled={pending}>Cancel</Button>
          </AlertDialog.Cancel>
          <Button variant="destructive" aria-disabled={!editable} pending={pending} pendingLabel="Deleting…"
            onClick={() => {
              if (!editable || !strongTag) return;
              onDelete({ projectId, volumeId: volume.id, ifMatch: strongTag });
            }}>Delete volume</Button>
        </footer>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}
