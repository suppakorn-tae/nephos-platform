// S14 renders the owner's snapshot draft and emits a scoped createSnapshot intent.
// S15 adds the deleteSnapshot review for the selected snapshot row.
"use client";

import { TriangleAlert, X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, type RefObject } from "react";
import { Alert } from "../../../components/feedback/alert";
import { ErrorState } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
import * as AlertDialog from "../../../components/ui/alert-dialog";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import type { GetOperationInput, GetOperationOutput, Ref } from "../../../data/contract";
import type { VolumeListRow } from "./volumes-view";
import "../../admin/users/_edit-user/edit-user.css";
import "./volume-snapshot.css";

// Replace the local snapshot projections when the OpenAPI web bindings are regenerated.
// createSnapshot returns 202 with an operation. The owner tracks it by operation ID,
// then reads the snapshot in the same project when its ID is known.
// deleteSnapshot takes the project and snapshot path parameters plus the If-Match header,
// carries no body and answers 202 Accepted (x-lro). On 412 the owner refreshes the
// snapshot and reviews the change before retrying.
type SnapshotRead = Pick<Ref, "id" | "name"> & {
  volume: Ref;
  state: "creating" | "ready" | "deleting";
};

export type VolumeSnapshotOperations = {
  createSnapshot: {
    input: { project: string; volume: string; idempotency_key: string; body: { name: string } };
    output: GetOperationOutput;
  };
  getSnapshot: {
    input: { project: string; snapshot: string; if_none_match?: string };
    output: SnapshotRead;
  };
  deleteSnapshot: {
    input: { project: string; snapshot: string; if_match: string };
    output: GetOperationOutput;
  };
  getOperation: { input: GetOperationInput; output: GetOperationOutput };
};

export type VolumeSnapshotProps = {
  project: string;
  volume: Pick<VolumeListRow, "id" | "name" | "node" | "pool">;
  idempotencyKey: string;
  name: string;
  canCreate: boolean;
  pending?: boolean;
  failure?: { instruction: string; requestId?: string };
  returnFocus: RefObject<HTMLElement | null>;
  onNameChange: (name: string) => void;
  onCreate: (input: VolumeSnapshotOperations["createSnapshot"]["input"]) => void;
  onClose: () => void;
};

export function VolumeSnapshot({ project, volume, idempotencyKey, name, canCreate, pending = false,
  failure, returnFocus, onNameChange, onCreate, onClose }: VolumeSnapshotProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const readOnly = !canCreate || pending;
  const tooLong = Array.from(name).length > 63;
  const canSubmit = !readOnly && !!idempotencyKey && !!name.trim() && !tooLong;

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = returnFocus.current;
    element?.showModal();
    nameField.current?.focus();
    return () => {
      element?.close();
      if (opener?.isConnected) opener.focus();
    };
  }, [returnFocus]);

  useLayoutEffect(() => {
    if (failure) feedback.current?.focus();
  }, [failure]);

  return <ModalDialog ref={dialog} className="edit-user-drawer volume-snapshot-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-subtitle`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`}>Volume snapshot</h2>
        <p id={`${id}-subtitle`}>Storage / Take snapshot</p>
      </div>
      <Button aria-label="Close volume snapshot" title="Close" onClick={onClose}><X size={14} aria-hidden="true" /></Button>
    </header>
    <form className="edit-user-form" onSubmit={event => {
      event.preventDefault();
      if (canSubmit) onCreate({ project, volume: volume.id, idempotency_key: idempotencyKey, body: { name } });
    }}>
      <div className="volume-snapshot-body">
        {failure && <div ref={feedback} tabIndex={-1}>
          <ErrorState title="Couldn’t take snapshot" instruction={failure.instruction} requestId={failure.requestId} />
        </div>}
        <FormField id={`${id}-volume`} label="Volume">
          {control => <Input {...control} value={volume.name} readOnly tabIndex={-1} />}
        </FormField>
        <FormField id={`${id}-name`} label="Name"
          messages={tooLong ? ["Enter a name with 63 characters or fewer."] : undefined}>
          {control => <Input {...control} ref={nameField} value={name} readOnly={readOnly} autoComplete="off"
            onChange={event => onNameChange(event.target.value)} />}
        </FormField>
        <FormField id={`${id}-location`} label="Location"
          hint="This point-in-time copy shares a pool with the original volume.">
          {control => <Input {...control} value={`${volume.node.name} · ${volume.pool.name}`} readOnly tabIndex={-1} />}
        </FormField>
        {!canCreate && <p role="status">You need permission to take a snapshot.</p>}
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" pending={pending} pendingLabel="Taking snapshot…"
          aria-disabled={!canSubmit}>Take snapshot</Button>
      </footer>
    </form>
  </ModalDialog>;
}

// The generated web binding does not yet include deleteSnapshot. This is the S15
// projection of DELETE /projects/{project}/snapshots/{snapshot}: the project and snapshot
// path parameters, the If-Match header from the previous getSnapshot read, no request
// body, and a 202 Accepted (x-lro) Operation the owner follows by ID. Replace this local
// projection when the OpenAPI web bindings are regenerated.
export type DeleteSnapshotRequest = {
  projectId: string;
  snapshotId: string;
  ifMatch: string;
};

export type VolumeSnapshotDeleteFailure = {
  message: string;
  requestId?: string;
};

export type VolumeSnapshotDeleteProps = {
  project: string;
  snapshot: SnapshotRead;
  /** Strong ETag from the last getSnapshot read; a stale tag comes back as 412 for the owner. */
  etag?: string;
  /** Supply when the signed-in member may delete this snapshot. */
  canDelete?: boolean;
  pending?: boolean;
  failure?: VolumeSnapshotDeleteFailure;
  returnFocus: RefObject<HTMLElement | null>;
  onCancel: () => void;
  onDelete: (request: DeleteSnapshotRequest) => void;
};

// S15 distinguishes the lost snapshot from the retained disk and emits the scoped intent.
export function VolumeSnapshotDelete({ project, snapshot, etag, canDelete = false, pending = false,
  failure, returnFocus, onCancel, onDelete }: VolumeSnapshotDeleteProps) {
  const cancel = useRef<HTMLButtonElement>(null);
  const strongTag = etag && /^"[^"\s]*"$/.test(etag) ? etag : undefined;
  const editable = canDelete && !!strongTag && !pending;

  useEffect(() => {
    cancel.current?.focus();
  }, []);

  return <AlertDialog.Root open onOpenChange={open => {
    if (!open && !pending) onCancel();
  }}>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="confirm-overlay" />
      <AlertDialog.Content className="confirm-dialog volume-snapshot-delete-dialog"
        onCloseAutoFocus={event => {
          event.preventDefault();
          if (returnFocus.current?.isConnected) returnFocus.current.focus();
        }}>
        <header className="volume-snapshot-delete-header">
          <TriangleAlert size={16} aria-hidden="true" />
          <AlertDialog.Title className="confirm-dialog-title">Delete {snapshot.name}?</AlertDialog.Title>
          <Button className="volume-snapshot-delete-close" aria-label="Close" title="Close" aria-disabled={pending}
            onClick={onCancel}><X size={14} aria-hidden="true" /></Button>
        </header>
        <div className="volume-snapshot-delete-body">
          <AlertDialog.Description className="confirm-dialog-description">
            This removes the restore point for {snapshot.volume.name}. The current disk contents stay unchanged.
          </AlertDialog.Description>
          {!canDelete && <p role="status">You don’t have permission to delete this snapshot.</p>}
          {canDelete && !strongTag && <p role="status">Refresh the snapshot to review its current state before deleting it.</p>}
          {failure && <Alert tone="error">{failure.message}
            {failure.requestId && <span className="volume-snapshot-delete-request"> Request {failure.requestId}</span>}
          </Alert>}
          <div className="volume-snapshot-compare">
            <div className="volume-snapshot-side volume-snapshot-lost">
              <span>Snapshot</span>
              <strong>Removed</strong>
            </div>
            <span className="volume-snapshot-compare-dot" aria-hidden="true">·</span>
            <div className="volume-snapshot-side">
              <span>Current disk</span>
              <strong>Unchanged</strong>
            </div>
          </div>
        </div>
        <footer className="confirm-dialog-actions volume-snapshot-delete-footer">
          <AlertDialog.Cancel asChild>
            <Button ref={cancel} aria-disabled={pending}>Cancel</Button>
          </AlertDialog.Cancel>
          <Button variant="destructive" aria-disabled={!editable} pending={pending} pendingLabel="Deleting…"
            onClick={() => {
              if (!editable || !strongTag) return;
              onDelete({ projectId: project, snapshotId: snapshot.id, ifMatch: strongTag });
            }}>Delete</Button>
        </footer>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}
