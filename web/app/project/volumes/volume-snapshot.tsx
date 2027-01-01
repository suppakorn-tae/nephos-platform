// S14 renders the owner's snapshot draft and emits a scoped createSnapshot intent.
"use client";

import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type RefObject } from "react";
import { ErrorState } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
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
