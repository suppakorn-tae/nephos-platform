// Renders S19 and hands the confirmed run intent to the Backups owner.
"use client";

import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type RefObject } from "react";
import { ErrorState } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Textarea } from "../../../components/ui/textarea";
import type { Ref } from "../../../data/contract";
import "../../admin/users/_edit-user/edit-user.css";
import "./run-backup-now.css";

// Local projection of runBackupNow's path parameters. The owner supplies
// Idempotency-Key and handles the accepted Operation. The POST has no body.
export type RunBackupNowIntent = { project: string; orb: string };

type Props = {
  project: string;
  orb: Ref;
  destination: Ref | null;
  disks: readonly Ref[];
  /** Supply the callback only while the current role may run a backup. */
  onRun?: (intent: RunBackupNowIntent) => void;
  pending?: boolean;
  failure?: { message: string; requestId?: string };
  returnFocus: RefObject<HTMLElement | null>;
  onCancel: () => void;
};

export function RunBackupNow({
  project, orb, destination, disks, onRun, pending = false, failure, returnFocus, onCancel,
}: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const canRun = !!onRun && !!destination && disks.length > 0 && !pending;

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = returnFocus.current;
    element?.showModal();
    close.current?.focus();
    return () => {
      element?.close();
      if (opener?.isConnected) opener.focus();
    };
  }, [returnFocus]);

  function dismiss() {
    if (!pending) onCancel();
  }

  const fields = [
    { label: "Orb", value: orb.name },
    { label: "Destination", value: destination?.name ?? "Unavailable" },
    {
      label: "Disks",
      value: disks.length ? disks.map(disk => disk.name).join(", ") : "Unavailable",
      hint: "A full backup creates a compressed file for each disk. The regular schedule stays in place.",
    },
  ];

  return <ModalDialog ref={dialog} className="edit-user-drawer s19-run-backup"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-subtitle`}
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`}>Run backup now</h2>
        <p id={`${id}-subtitle`}>Storage / Back up</p>
      </div>
      <Button ref={close} aria-label="Close" title="Close" aria-disabled={pending} onClick={dismiss}>
        <X size={16} aria-hidden="true" />
      </Button>
    </header>
    <div className="edit-user-body">
      {fields.map(({ label, value, hint }) => <FormField key={label} id={`${id}-${label.toLowerCase()}`}
        label={label} hint={hint}>
        {control => <Textarea {...control} rows={1} readOnly value={value} />}
      </FormField>)}
      {!onRun && <p role="status">You don’t have permission to back up this Orb.</p>}
      {failure && <ErrorState title="Could not start the backup"
        instruction={failure.message} requestId={failure.requestId} />}
    </div>
    <footer className="edit-user-footer">
      <Button aria-disabled={pending} onClick={dismiss}>Cancel</Button>
      <Button variant="primary" aria-disabled={!canRun} pending={pending} pendingLabel="Starting…"
        onClick={() => { if (canRun) onRun?.({ project, orb: orb.id }); }}>Back up</Button>
    </footer>
  </ModalDialog>;
}
