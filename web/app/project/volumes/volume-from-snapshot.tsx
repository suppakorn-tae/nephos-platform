// Renders S16 for the selected snapshot and emits the owner's detached-volume intent.
"use client";

import { ArrowRight, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type RefObject } from "react";
import { ErrorState } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import type { Ref } from "../../../data/contract";
import { formatGiB, type CreateVolumeFailure, type CreateVolumeIntent } from "./create-volume";
import type { VolumeSnapshotOperations } from "./volume-snapshot";
import "../../admin/users/_edit-user/edit-user.css";
import "./volume-snapshot.css";
import "./volume-from-snapshot.css";

// Replace these local projections when getSnapshot and createVolume have generated bindings.
// The owner reads the snapshot with viewer access, resolves its copy size and same-pool
// placement, and checks member access before sending VolumeCreate with Idempotency-Key.
export type VolumeFromSnapshotIntent = Omit<CreateVolumeIntent, "body"> & {
  body: Pick<CreateVolumeIntent["body"], "name" | "size_gib" | "pool_id"> & { from_snapshot_id: string };
};

type Props = {
  projectId: string;
  snapshot: VolumeSnapshotOperations["getSnapshot"]["output"];
  placement: { sizeGib: number; node: Ref; pool: Ref } | null;
  name: string;
  idempotencyKey: string;
  canCreate: boolean;
  pending?: boolean;
  failure?: CreateVolumeFailure;
  returnFocus: RefObject<HTMLElement | null>;
  onNameChange: (name: string) => void;
  onCreate: (intent: VolumeFromSnapshotIntent) => void;
  onClose: () => void;
};

// The owner leaves the draft open for a 200 PlacementCheck and shares a 202
// CreateResult with the volume creation view, following operation.id via getOperation.
export function VolumeFromSnapshot({ projectId, snapshot, placement, name, idempotencyKey, canCreate,
  pending = false, failure, returnFocus, onNameChange, onCreate, onClose }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const volumeName = name.trim();
  const invalidName = !volumeName || Array.from(volumeName).length > 63;
  const blockedReason = !canCreate ? "You need permission to create a volume."
    : snapshot.state !== "ready" ? "The snapshot must be ready before you can create a volume."
    : !placement || !Number.isSafeInteger(placement.sizeGib) || placement.sizeGib < 1
      ? "The snapshot’s copy size or storage pool is unavailable." : undefined;
  const canSubmit = !blockedReason && !pending && !invalidName && Boolean(idempotencyKey);

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = returnFocus.current;
    element?.showModal();
    (nameField.current?.readOnly ? closeButton : nameField).current?.focus();
    return () => {
      element?.close();
      if (opener?.isConnected) opener.focus();
    };
  }, [returnFocus]);

  useLayoutEffect(() => {
    if (failure) feedback.current?.focus();
  }, [failure]);

  return <ModalDialog ref={dialog} className="edit-user-drawer volume-snapshot-drawer volume-from-snapshot"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-subtitle`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`}>Volume from snapshot</h2>
        <p id={`${id}-subtitle`}>Storage / Create volume</p>
      </div>
      <Button ref={closeButton} aria-label="Close volume from snapshot" title="Close" onClick={onClose}>
        <X size={14} aria-hidden="true" />
      </Button>
    </header>
    <form className="edit-user-form" onSubmit={event => {
      event.preventDefault();
      if (!canSubmit || !placement) return;
      onCreate({ projectId, idempotencyKey, body: {
        name: volumeName, size_gib: placement.sizeGib, pool_id: placement.pool.id, from_snapshot_id: snapshot.id,
      } });
    }}>
      <div className="volume-snapshot-body">
        {failure && <div ref={feedback} tabIndex={-1}>
          <ErrorState title="Couldn’t create volume" instruction={failure.instruction} requestId={failure.requestId} />
        </div>}
        {blockedReason && <p role="status">{blockedReason}</p>}
        <FormField id={`${id}-snapshot`} label="Snapshot">
          {control => <Input {...control} value={`${snapshot.name} · ${snapshot.volume.name}`} readOnly />}
        </FormField>
        <FormField id={`${id}-name`} label="Name"
          messages={invalidName && canCreate ? ["Enter a name with 1 to 63 characters."] : undefined}>
          {control => <Input {...control} ref={nameField} value={name} readOnly={!canCreate || pending}
            autoComplete="off" onChange={event => onNameChange(event.target.value)} />}
        </FormField>
        <FormField id={`${id}-size`} label="Size">
          {control => <Input {...control} value={placement ? formatGiB(placement.sizeGib) : "Unavailable"} readOnly />}
        </FormField>
        <FormField id={`${id}-pool`} label="Pool"
          hint="The new volume is detached. The original disk is unchanged.">
          {control => <Input {...control} value={placement ? `${placement.node.name} · ${placement.pool.name}` : "Unavailable"} readOnly />}
        </FormField>
        <div className="volume-from-snapshot-copy" role="group" aria-label="Snapshot and new volume">
          <div><span>Snapshot</span><strong>{snapshot.name}</strong></div>
          <ArrowRight size={20} aria-hidden="true" />
          <div><span>New volume</span><strong>{volumeName || "Unnamed volume"}</strong></div>
        </div>
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" pending={pending} pendingLabel="Creating…"
          aria-disabled={!canSubmit}>Create volume</Button>
      </footer>
    </form>
  </ModalDialog>;
}
