// Renders the S20 confirmation and emits the reviewed deleteBackup intent.
"use client";

import { TriangleAlert, X } from "lucide-react";
import type { RefObject } from "react";
import * as AlertDialog from "../../../components/ui/alert-dialog";
import { Button } from "../../../components/ui/button";
import { restoreTakenLabel, type RestorePoint } from "./restore-points-view";
import "./delete-restore-point.css";

// deleteBackup takes only the project and backup path parameters. The owner follows the 202 Operation.
type DeleteBackupIntent = { projectId: string; backupId: string };

type Props = {
  projectId: string;
  backup: RestorePoint;
  now: string;
  canDelete: boolean;
  returnFocus: RefObject<HTMLElement | null>;
  onCancel: () => void;
  onDelete: (intent: DeleteBackupIntent) => void;
};

export function DeleteRestorePoint({ projectId, backup, now, canDelete, returnFocus, onCancel, onDelete }: Props) {
  const taken = restoreTakenLabel(backup.finished_at ?? backup.started_at, now);
  const when = taken.replace(", ", " at ").replace(/^Today/, "today");
  const count = backup.files.length;
  const target = backup.workload ? `this ${backup.workload.name} restore point` : "this restore point";
  const impact = count === 0 ? "This restore point will be deleted."
    : `${count === 1 ? "The disk file" : count === 2 ? "Both disk files" : `All ${count} disk files`} for ${target} will be deleted.`;

  return <AlertDialog.Root open onOpenChange={open => { if (!open) onCancel(); }}>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="confirm-overlay" />
      <AlertDialog.Content className="confirm-dialog delete-restore-point-dialog"
        onCloseAutoFocus={event => {
          event.preventDefault();
          if (returnFocus.current?.isConnected) returnFocus.current.focus();
        }}>
        <header className="delete-restore-point-header">
          <TriangleAlert size={16} aria-hidden="true" />
          <AlertDialog.Title className="confirm-dialog-title">
            {taken === "—" ? "Delete this backup?" : `Delete the backup from ${when}?`}
          </AlertDialog.Title>
          <Button className="delete-restore-point-close" aria-label="Close" onClick={onCancel}>
            <X size={14} aria-hidden="true" />
          </Button>
        </header>
        <AlertDialog.Description className="confirm-dialog-description">
          {impact} Other runs are independent.
        </AlertDialog.Description>
        <footer className="confirm-dialog-actions delete-restore-point-footer">
          <AlertDialog.Cancel asChild><Button>Cancel</Button></AlertDialog.Cancel>
          <Button variant="destructive" aria-disabled={!canDelete}
            onClick={() => onDelete({ projectId, backupId: backup.id })}>Delete backup</Button>
        </footer>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}
