// Renders the S18 Turn off backups confirmation from the S8 Backups row action.
"use client";

import { TriangleAlert, X } from "lucide-react";
import { useEffect, type RefObject } from "react";
import { ErrorState } from "../../../components/feedback/read-state";
import * as AlertDialog from "../../../components/ui/alert-dialog";
import { Button } from "../../../components/ui/button";
import type { Ref } from "../../../data/contract";
import "./turn-off-backups.css";

// The generated web binding does not expose the Backups contract in this
// revision. These are the S18 projections of BackupPolicy, BackupPolicyDisabled
// and BackupPolicyState from api/nephos-api.yaml. The owner performs
// getBackupPolicy and keeps its strong ETag between the reads.
export type BackupSchedule =
  | { mode: "interval"; every_n: number; unit: "day" | "week" | "month" }
  | { mode: "cron"; cron_expr: string };

export type BackupPolicyEnabled = BackupSchedule & {
  workload: Ref;
  enabled: true;
  etag: string;
  destination_id: string | null;
  keep_last: number;
  enabled_by: Ref | null;
  enabled_at: string;
  last_backup: {
    id: string;
    state: string;
    finished_at: string | null;
    error: string | null;
  } | null;
  next_run_at: string;
  size_bytes: number;
};

export type BackupPolicyDisabled = { workload: Ref; enabled: false; etag: string };
export type BackupPolicyState = BackupPolicyEnabled | BackupPolicyDisabled;

// disableBackups: DELETE /projects/{project}/orbs/{orb}/backup-policy. The
// required If-Match header carries the current getBackupPolicy ETag and the
// 204 response has no body; existing backups stay until deleted.
export type DisableBackupsRequest = {
  project: string;
  orb: string;
  ifMatch: string;
};

export type TurnOffBackupsProps = {
  project: string;
  orb: Pick<Ref, "id" | "name">;
  /** The getBackupPolicy result for this Orb; only an enabled policy can be turned off. */
  policy: BackupPolicyState;
  /** disableBackups is member-only. Omit the callback when the role cannot disable. */
  onDisable?: (request: DisableBackupsRequest) => void;
  pending?: boolean;
  /** The owner's 412 or transport failure; the dialog stays open for review. */
  failure?: { message: string; requestId?: string };
  returnFocus: RefObject<HTMLElement | null>;
  onCancel: () => void;
};

const strongEtag = /^"[^"\s]*"$/;

export function TurnOffBackups({
  project, orb, policy, onDisable, pending = false, failure, returnFocus, onCancel,
}: TurnOffBackupsProps) {
  useEffect(() => {
    const opener = returnFocus.current;
    return () => opener?.focus();
  }, [returnFocus]);

  const current = policy.enabled && strongEtag.test(policy.etag) ? policy.etag : undefined;
  const canConfirm = !!onDisable && policy.enabled && !!current && !failure && !pending;

  function dismiss() {
    if (!pending) onCancel();
  }

  return <AlertDialog.Root open onOpenChange={open => {
    if (!open && !pending) onCancel();
  }}>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="confirm-overlay" />
      <AlertDialog.Content className="confirm-dialog turn-off-backups-dialog"
        onEscapeKeyDown={event => {
          if (pending) event.preventDefault();
        }}
        onCloseAutoFocus={event => event.preventDefault()}>
        <header className="turn-off-backups-header">
          <TriangleAlert size={16} aria-hidden="true" />
          <AlertDialog.Title className="confirm-dialog-title">
            Turn off backups for {orb.name}?
          </AlertDialog.Title>
          <Button className="turn-off-backups-close" aria-label="Close" title="Close"
            aria-disabled={pending} onClick={dismiss}>
            <X size={14} aria-hidden="true" />
          </Button>
        </header>
        <div className="turn-off-backups-body">
          <AlertDialog.Description className="confirm-dialog-description">
            No new scheduled runs will start. Existing restore points remain available.
          </AlertDialog.Description>
          {!onDisable && <p role="status">You don’t have permission to turn off backups for this Orb.</p>}
          {!policy.enabled && <p role="status">Recurring backups are already off for {orb.name}.</p>}
          {policy.enabled && !current &&
            <p role="status">Refresh the policy to verify its ETag before turning off backups.</p>}
          {failure && <ErrorState title="Could not turn off backups"
            instruction={failure.message} requestId={failure.requestId} />}
        </div>
        <footer className="confirm-dialog-actions turn-off-backups-footer">
          <AlertDialog.Cancel asChild><Button aria-disabled={pending}>Cancel</Button></AlertDialog.Cancel>
          <Button type="button" variant="destructive" aria-disabled={!canConfirm}
            pending={pending} pendingLabel="Turning off…" onClick={() => {
              if (!canConfirm || !current) return;
              onDisable?.({ project, orb: orb.id, ifMatch: current });
            }}>Turn off</Button>
        </footer>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}
