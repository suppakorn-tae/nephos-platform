// Renders C29 from the owner's reviewed getOrb snapshot and emits the deleteOrb intent.
"use client";

import { TriangleAlert, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { ErrorState } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
import * as AlertDialog from "../../../components/ui/alert-dialog";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import type { Ref as ResourceRef } from "../../../data/contract";
import { DeleteProgress, type DeleteProgressState } from "./delete-progress";
import "./delete-orb.css";

// The generated contract does not expose getOrb or deleteOrb in this revision.
type ReviewedDisk = ResourceRef & {
  kind: "root" | "data";
  size_gib: number;
  delete_with_workload: boolean | null;
};

export type DeleteOrbIntent = {
  projectId: string;
  orbId: string;
  ifMatch: string;
  body: { keep_volume_ids: string[] };
};

export type DeleteOrbState = {
  projectId: string;
  orb: ResourceRef & { publicAddress?: string | null };
  etag?: string;
  disks: readonly ReviewedDisk[] | null;
  canDelete: boolean;
  pending?: boolean;
  failure?: { message: string; requestId?: string };
  progress?: DeleteProgressState;
  onDelete: (intent: DeleteOrbIntent) => void;
  onCancel: () => void;
};

type Props = { state: DeleteOrbState };

export function DeleteOrb({ state }: Props) {
  const opener = useRef<HTMLElement | null>(null);
  const { projectId, orb, etag, canDelete, pending, onCancel } = state;

  if (state.progress) return <DeleteProgress state={state.progress} onClose={() => {
    onCancel();
    opener.current?.focus();
  }} />;

  return <AlertDialog.Root open onOpenChange={open => {
    if (!open && !pending) onCancel();
  }}>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="confirm-overlay" />
      <AlertDialog.Content className="confirm-dialog delete-orb-dialog"
        onOpenAutoFocus={() => {
          if (document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
        }}
        onCloseAutoFocus={event => {
          event.preventDefault();
          opener.current?.focus();
        }}>
        <header className="delete-orb-header">
          <TriangleAlert size={16} aria-hidden="true" />
          <AlertDialog.Title className="confirm-dialog-title">Delete {orb.name}?</AlertDialog.Title>
          <Button className="delete-orb-close" aria-label="Close" title="Close" aria-disabled={pending}
            onClick={onCancel}><X size={14} aria-hidden="true" /></Button>
        </header>
        <DeleteOrbReview key={JSON.stringify([projectId, orb.id, orb.name, etag, canDelete])}
          state={state} />
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}

function DeleteOrbReview({ state }: Props) {
  const { projectId, orb, etag, disks, canDelete, pending = false, failure, onDelete } = state;
  const [name, setName] = useState("");
  const [deleteIds, setDeleteIds] = useState<ReadonlySet<string>>(() => new Set());
  const nameId = useId();
  const strongTag = etag && /^"[^"\s]*"$/.test(etag) ? etag : undefined;
  const reviewed = Boolean(strongTag) && disks !== null && disks.every(disk => disk.delete_with_workload !== null);
  const hasDeletionChoices = disks?.some(disk => disk.delete_with_workload === true);
  const editable = canDelete && reviewed && !pending;
  const canConfirm = editable && !failure && name === orb.name;

  return <>
    <div className="delete-orb-body">
      <AlertDialog.Description className="confirm-dialog-description">
        This can’t be undone. Nephos stops and deletes {orb.name}
        {orb.publicAddress && <>, releases <code>{orb.publicAddress}</code></>}
        {hasDeletionChoices
          ? " and removes only the disks you select below." : "."}
      </AlertDialog.Description>
      {disks && disks.length > 0 && <>
        <fieldset className="delete-orb-disks">
          <legend>{hasDeletionChoices ? "Disks to delete" : "Attached disks"}</legend>
          {disks.map((disk, index) => {
            const id = `${nameId}-disk-${index}`;
            const eligible = disk.delete_with_workload === true;
            const label = `${disk.name} (${disk.size_gib} GiB)`;
            return <div className="delete-orb-disk" key={disk.id}>
              {eligible
                ? <>
                  <Checkbox id={id} checked={deleteIds.has(disk.id)} disabled={!editable}
                    onCheckedChange={checked => setDeleteIds(previous => {
                      const next = new Set(previous);
                      if (checked === true) next.add(disk.id);
                      else next.delete(disk.id);
                      return next;
                    })} />
                  <Label htmlFor={id}>Delete {label}</Label>
                </>
                : <span>Keep {label} · {disk.delete_with_workload === null
                  ? "Deletion policy unavailable" : "Deletion policy requires retention"}</span>}
              <span className="delete-orb-disk-kind">{disk.kind === "root" ? "Root disk" : "Data disk"}</span>
            </div>;
          })}
        </fieldset>
        <p className="form-field-hint">
          {hasDeletionChoices ? "Unchecked disks" : "Retained disks"} stay in the project as detached volumes.
        </p>
      </>}
      {disks?.length === 0 && <p className="form-field-hint">No disks are attached.</p>}
      {!canDelete && <p role="status">You don’t have permission to delete this Orb.</p>}
      {canDelete && !reviewed && <p role="status">Refresh the Orb to verify its disks and deletion policies.</p>}
      {failure && <ErrorState title="Could not delete Orb" instruction={failure.message} requestId={failure.requestId} />}
      <FormField id={nameId} label={`Type ${orb.name} to confirm`}>
        {control => <Input {...control} value={name} onChange={event => setName(event.target.value)}
          placeholder="Enter the Orb name" autoComplete="off" spellCheck={false} disabled={!editable} />}
      </FormField>
    </div>
    <footer className="confirm-dialog-actions delete-orb-footer">
      <AlertDialog.Cancel asChild><Button aria-disabled={pending}>Cancel</Button></AlertDialog.Cancel>
      <Button variant="destructive" aria-disabled={!canConfirm} pending={pending} pendingLabel="Deleting…"
        onClick={() => {
          if (!canConfirm || !strongTag || !disks) return;
          onDelete({
            projectId,
            orbId: orb.id,
            ifMatch: strongTag,
            body: { keep_volume_ids: disks.filter(disk => !disk.delete_with_workload || !deleteIds.has(disk.id))
              .map(disk => disk.id) },
          });
        }}>Delete {orb.name}</Button>
    </footer>
  </>;
}
