// S7 renders the current rollback review and emits an explicit rollbackSnapshot intent.
"use client";

import { TriangleAlert, X } from "lucide-react";
import { useId, type RefObject } from "react";
import { Alert } from "../../../components/feedback/alert";
import * as AlertDialog from "../../../components/ui/alert-dialog";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import { Label } from "../../../components/ui/label";
import type { VolumeSnapshotOperations } from "./volume-snapshot";
import "./snapshot-rollback.css";

export type SnapshotRollbackRequest = {
  projectId: string;
  snapshotId: string;
  ifMatch: string;
  idempotencyKey: string;
  body: { safety_snapshot_name?: string | null };
};

type RollbackFailure = { message: string; requestId?: string } & (
  { kind: "rejected" } | { kind: "stale"; onRefresh: () => void }
);

export type SnapshotRollbackProps = {
  project: string;
  snapshot: VolumeSnapshotOperations["getSnapshot"]["output"];
  takenLabel: string;
  impact?: {
    orb?: { name: string; stopsAndRestarts: boolean };
    newerSnapshots: string;
  };
  etag?: string;
  idempotencyKey: string;
  canRollback: boolean;
  safetySnapshot?: { name: string; selected: boolean; onChange: (selected: boolean) => void };
  pending?: boolean;
  failure?: RollbackFailure;
  returnFocus: RefObject<HTMLElement | null>;
  onCancel: () => void;
  // The owner rechecks permission and state, then tracks the accepted Operation.id.
  onRollback: (request: SnapshotRollbackRequest) => void;
};

export function SnapshotRollback({ project, snapshot, takenLabel, impact, etag, idempotencyKey,
  canRollback, safetySnapshot, pending = false, failure, returnFocus, onCancel, onRollback }: SnapshotRollbackProps) {
  const safetyLabel = useId();
  const safetyHint = useId();
  const strongTag = etag && /^"[\x21\x23-\x7e]+"$/.test(etag) ? etag : undefined;
  const stale = failure?.kind === "stale";
  const orb = impact?.orb;
  const blockedReason = !canRollback ? "You don’t have permission to roll back this snapshot."
    : snapshot.state !== "ready" ? "The snapshot must be ready before you can roll it back."
    : !stale && (!impact || !strongTag) ? "Refresh the snapshot to review the current rollback impact."
    : !idempotencyKey.trim() ? "The rollback request is unavailable. Close and reopen the review."
    : undefined;
  const disabled = pending || stale || !!blockedReason;

  return <AlertDialog.Root open onOpenChange={open => {
    if (!open && !pending) onCancel();
  }}>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="confirm-overlay" />
      <AlertDialog.Content className="confirm-dialog snapshot-rollback" onCloseAutoFocus={event => {
        event.preventDefault();
        if (returnFocus.current?.isConnected) returnFocus.current.focus();
      }}>
        <header className="snapshot-rollback-header">
          <TriangleAlert size={16} aria-hidden="true" />
          <AlertDialog.Title className="confirm-dialog-title">Roll back {snapshot.volume.name}?</AlertDialog.Title>
          <Button className="snapshot-rollback-close" aria-label="Close" aria-disabled={pending} onClick={onCancel}>
            <X size={14} aria-hidden="true" />
          </Button>
        </header>
        <div className="snapshot-rollback-body">
          <AlertDialog.Description className="confirm-dialog-description">
            {snapshot.volume.name} goes back to {snapshot.name} ({takenLabel}). Changes made after that are lost.
          </AlertDialog.Description>
          {impact && <dl className="snapshot-rollback-impact">
            {orb && <>
              <dt>{orb.name}</dt>
              <dd><strong>{orb.stopsAndRestarts ? "Stops, then starts again" : "No power change"}</strong></dd>
            </>}
            <dt>Newer snapshots</dt>
            <dd>{impact.newerSnapshots}</dd>
          </dl>}
          {safetySnapshot && <div className="snapshot-rollback-safety">
            <Checkbox id={safetyLabel} aria-describedby={safetyHint} checked={safetySnapshot.selected}
              disabled={disabled} onCheckedChange={value => safetySnapshot.onChange(value === true)} />
            <Label htmlFor={safetyLabel}>Take a snapshot of the current state first</Label>
            <span id={safetyHint}>Named {safetySnapshot.name}.</span>
          </div>}
          {blockedReason && <Alert>{blockedReason}</Alert>}
          {failure && <Alert tone="error" action={failure.kind === "stale" &&
            <Button aria-disabled={pending} onClick={failure.onRefresh}>Refresh snapshot</Button>}>
            {failure.message}
            {failure.requestId && <> Request ID <code>{failure.requestId}</code>.</>}
          </Alert>}
        </div>
        <footer className="confirm-dialog-actions snapshot-rollback-footer">
          <AlertDialog.Cancel asChild><Button aria-disabled={pending}>Cancel</Button></AlertDialog.Cancel>
          <Button variant="destructive" aria-disabled={disabled} pending={pending} pendingLabel="Rolling back…"
            onClick={() => {
              if (disabled || !strongTag) return;
              onRollback({
                projectId: project,
                snapshotId: snapshot.id,
                ifMatch: strongTag,
                idempotencyKey,
                body: safetySnapshot?.selected ? { safety_snapshot_name: safetySnapshot.name } : {},
              });
            }}>{orb?.stopsAndRestarts ? `Stop ${orb.name} and roll back` : "Roll back"}</Button>
        </footer>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}
