// S11 renders the owner's volume and draft and emits a scoped updateVolume intent.
"use client";

import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { ErrorState } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import { Select, SelectItem } from "../../../components/ui/select";
import type { VolumeListRow } from "./volumes-view";
import "../../admin/users/_edit-user/edit-user.css";
import "./volume-edit.css";

// Volume and VolumeUpdate are not yet present in the generated web bindings.
type EditableVolume = Pick<VolumeListRow, "id" | "name" | "size_gib" | "node" | "attachment" | "etag"> & {
  delete_with_workload?: boolean;
};
type VolumePatch = { name?: string; delete_with_workload?: boolean };
type VolumeScope = { projectId: string; volumeId: string };

export type UpdateVolumeIntent = VolumeScope & {
  ifMatch: string;
  patch: VolumePatch;
};
export type VolumeEditFailure = {
  instruction: string;
  requestId?: string;
} & (
  | { kind: "rejected" }
  | { kind: "stale"; onRefreshAndReview: (scope: VolumeScope) => void }
);

type Props = {
  projectId: string;
  volume: EditableVolume;
  draft: VolumePatch;
  canEdit: boolean;
  pending?: boolean;
  failure?: VolumeEditFailure;
  onDraftChange: (draft: VolumePatch) => void;
  onSubmit: (intent: UpdateVolumeIntent) => void;
  onClose: () => void;
};

export function VolumeEdit({ projectId, volume, draft, canEdit, pending = false, failure,
  onDraftChange, onSubmit, onClose }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const refresh = useRef<HTMLButtonElement>(null);
  const hadFailure = useRef(false);
  const name = draft.name ?? volume.name;
  const nameChanged = name !== volume.name;
  const invalid = nameChanged && (!name.trim() || Array.from(name).length > 63);
  const deleteWithOrb = draft.delete_with_workload ?? volume.delete_with_workload;
  const deleteChanged = deleteWithOrb !== volume.delete_with_workload;
  const scope = { projectId, volumeId: volume.id };
  const readOnly = !canEdit || pending;
  const canSave = !readOnly && Boolean(volume.etag) && !invalid && (nameChanged || deleteChanged) && failure?.kind !== "stale";

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    nameField.current?.focus();
    nameField.current?.select();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  const hasFailure = Boolean(failure);
  const needsReview = failure?.kind === "stale";
  useLayoutEffect(() => {
    if (hasFailure) (refresh.current ?? feedback.current)?.focus();
    else if (hadFailure.current) nameField.current?.focus();
    hadFailure.current = hasFailure;
  }, [hasFailure, needsReview, canEdit]);

  return <ModalDialog ref={dialog} className="edit-user-drawer volume-edit-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-subtitle`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`}>Edit volume</h2>
        <p id={`${id}-subtitle`}>Storage / Save changes</p>
      </div>
      <Button aria-label="Close edit volume" title="Close" onClick={onClose}><X size={16} aria-hidden="true" /></Button>
    </header>
    <form className="edit-user-form" autoComplete="off" onSubmit={event => {
      event.preventDefault();
      if (!canSave || !volume.etag) return;
      const patch: VolumePatch = {};
      if (nameChanged) patch.name = name;
      if (deleteChanged) patch.delete_with_workload = deleteWithOrb;
      onSubmit({ ...scope, ifMatch: volume.etag, patch });
    }}>
      <div className="volume-edit-body">
        {failure && <div ref={feedback} tabIndex={-1}>
          <ErrorState title="Couldn’t save changes" instruction={failure.instruction} requestId={failure.requestId}
            action={failure.kind === "stale" && canEdit && <Button ref={refresh} aria-disabled={pending}
              onClick={() => failure.onRefreshAndReview(scope)}>Refresh and review</Button>} />
        </div>}
        <FormField id={`${id}-name`} label="Name"
          messages={invalid ? ["Enter a name with 1 to 63 characters."] : undefined}>
          {control => <Input {...control} ref={nameField} value={name} readOnly={readOnly}
            onChange={event => onDraftChange({ ...draft, name: event.target.value })} />}
        </FormField>
        <FormField id={`${id}-size`} label="Size">
          {control => <Input {...control} value={`${volume.size_gib} GiB`} readOnly />}
        </FormField>
        <FormField id={`${id}-node`} label="Node">
          {control => <Input {...control} value={volume.node.name} readOnly />}
        </FormField>
        <FormField id={`${id}-delete`} label="Delete with Orb" hint={volume.attachment === "detached"
          ? "A detached data volume stays on its current node and storage pool."
          : "Choose whether this volume is deleted when its Orb is deleted."}>
          {control => <Select {...control} disabled={readOnly}
            value={deleteWithOrb === undefined ? "" : String(deleteWithOrb)}
            onValueChange={value => onDraftChange({ ...draft, delete_with_workload: value === "true" })}>
            {deleteWithOrb === undefined && <SelectItem value="" disabled>Unavailable</SelectItem>}
            <SelectItem value="true">Yes</SelectItem>
            <SelectItem value="false">No</SelectItem>
          </Select>}
        </FormField>
        {!canEdit && <p className="form-field-hint">You need permission to edit this volume.</p>}
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" pending={pending} pendingLabel="Saving…"
          aria-disabled={!canSave}>Save changes</Button>
      </footer>
    </form>
  </ModalDialog>;
}
