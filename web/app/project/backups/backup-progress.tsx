// Renders S30, S31 and S32 from the backup owner's pending or observed operation.
// BackupOperationDrawer is the shared summary drawer also reused by S33 and S34.
"use client";

import { Info, TriangleAlert, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type RefObject } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { StatusBadge } from "../../../components/ui/status-badge";
import "../operations/operations.css";
import "./backup-progress.css";

// Replace these local projections when generated bindings cover backup operations.
// runBackupNow and deleteBackup (202) share the Operation schema with getOperation (200).
type BackupStep = {
  seq: number;
  name: string;
  state: "pending" | "running" | "done" | "failed" | "skipped";
  error?: string | null;
};

export type BackupDeletionOperation = {
  id: string;
  state: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  steps: readonly BackupStep[];
  error?: { title: string; detail?: string; request_id?: string } | null;
};

export type BackupProgressOperation = BackupDeletionOperation & { target: { id: string; name?: string } };

type Props = {
  returnFocus: RefObject<HTMLElement | null>;
  onClose: () => void;
  onViewOperation?: (operationId: BackupDeletionOperation["id"]) => void;
};

export type BackupFailedOperation = BackupProgressOperation & { state: "failed" };

const statuses = {
  pending: { label: "Pending", variant: "neutral" },
  queued: { label: "Queued", variant: "neutral" },
  running: { label: "Running", variant: "info" },
  succeeded: { label: "Succeeded", variant: "success" },
  failed: { label: "Failed", variant: "error" },
  cancelled: { label: "Cancelled", variant: "neutral" },
} as const;

const stepLabels: Record<BackupStep["state"], string> = {
  pending: "Waiting", running: "Running", done: "Done", failed: "Failed", skipped: "Skipped",
};

export function BackupProgress({ orbName, operation, ...props }: Props & {
  orbName: string;
  operation: BackupProgressOperation | null;
}) {
  return <BackupOperationDrawer {...props} operation={operation}
    title="Backup progress" target={`Back up ${operation?.target.name || orbName}`}
    regionLabel="Backup operation progress"
    pendingNotice="The Orb keeps running during the copy."
    failureNotice="View the operation for details about this failed backup." />;
}

export function BackupDeletion({ backup, operation, ...props }: Props & {
  backup: { workload?: { name: string } | null };
  operation: BackupDeletionOperation | null;
}) {
  const target = backup.workload ? `Delete backup of ${backup.workload.name}` : "Delete restore point";
  return <BackupOperationDrawer {...props} operation={operation}
    title="Backup deletion" target={target} regionLabel="Backup deletion progress"
    pendingNotice="Other backup runs remain available."
    failureNotice="View the operation for details about this failed deletion." />;
}

export function BackupFailed({ orbName, operation, ...props }: Props & {
  orbName: string;
  operation: BackupFailedOperation;
}) {
  return <BackupOperationDrawer {...props} operation={operation}
    title="Backup failed" target={`Back up ${operation?.target.name || orbName}`}
    regionLabel="Backup operation failure"
    pendingNotice="The Orb keeps running during the copy."
    failureNotice={props.onViewOperation
      ? "View the operation for details about this failed backup."
      : "No failure details were recorded for this backup."}
    failureSummary />;
}

export function BackupOperationDrawer({
  title, target, regionLabel, pendingNotice, failureNotice, operation, returnFocus, onClose, onViewOperation, failureSummary = false,
}: Props & {
  title: string;
  target: string;
  regionLabel: string;
  pendingNotice: string;
  failureNotice: string;
  operation: BackupDeletionOperation | null;
  failureSummary?: boolean;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const steps = operation ? [...operation.steps].sort((a, b) => a.seq - b.seq) : [];
  const completed = steps.filter(step => step.state === "done").length;
  const state = operation?.state ?? "pending";
  const status = statuses[state];
  const error = operation?.error;
  const reason = error?.detail || steps.find(step => step.state === "failed")?.error || error?.title;

  useLayoutEffect(() => {
    const element = dialog.current!;
    const opener = returnFocus.current;
    element.showModal();
    heading.current?.focus();
    return () => {
      element.close();
      if (opener?.isConnected) opener.focus();
    };
  }, [returnFocus]);

  return <ModalDialog ref={dialog} className={`operations-drawer backup-progress${failureSummary ? " backup-failed" : ""}`}
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-subtitle`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="operations-layout">
      <header className="operations-header">
        <div>
          <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>{title}</h2>
          <p id={`${id}-subtitle`}>Operation summary</p>
        </div>
        <Button className="operations-close" aria-label={`Close ${title.toLowerCase()}`} onClick={onClose}>
          <X size={14} aria-hidden="true" />
        </Button>
      </header>
      <div className="operations-body" role="region" aria-label={regionLabel} tabIndex={0}>
        <dl className="operation-summary" aria-live="polite">
          <div><dt>Target</dt><dd><strong>{target}</strong></dd></div>
          <div><dt>Status</dt><dd><StatusBadge variant={status.variant}>{status.label}</StatusBadge></dd></div>
          <div><dt>Steps completed</dt><dd>{steps.length ? `${completed} of ${steps.length}` : "Unknown"}</dd></div>
          <div><dt>Operation ID</dt><dd>{operation ? <code>{operation.id}</code> : "Pending"}</dd></div>
        </dl>
        <section className="backup-progress-steps" aria-labelledby={`${id}-steps`}>
          <h3 id={`${id}-steps`}>Operation steps</h3>
          {steps.length ? <ol className="operation-steps operation-timeline" role="list">
            {steps.map(step => <li key={step.seq} data-state={step.state}
              aria-current={step.state === "running" || (failureSummary && step.state === "failed") ? "step" : undefined}>
              <span className="operation-step-number" aria-hidden="true">{step.seq}</span>
              <span className="backup-progress-step">
                <span>{step.name}</span><span className="operation-step-state">{stepLabels[step.state]}</span>
              </span>
            </li>)}
          </ol> : <p>{operation ? "No steps recorded for this operation." : "Waiting for operation progress…"}</p>}
        </section>
        {state === "failed" && <Alert tone="error" className="feedback-alert backup-progress-notice">
          <strong>{failureSummary && <TriangleAlert aria-hidden="true" />}What to do next</strong>
          <p>{reason || failureNotice}</p>
          {!failureSummary && error?.request_id && <p>Request ID <code>{error.request_id}</code></p>}
        </Alert>}
        {failureSummary && error?.request_id && <dl className="operation-summary backup-failed-request">
          <div><dt>Request ID</dt><dd><code>{error.request_id}</code></dd></div>
        </dl>}
        {(state === "pending" || state === "queued" || state === "running") &&
          <Alert className="feedback-alert backup-progress-notice">
            <strong><Info aria-hidden="true" />You can close this panel</strong>
            <p>{pendingNotice}</p>
          </Alert>}
      </div>
      <footer className="operations-footer">
        <Button onClick={onClose}>Close</Button>
        <Button variant="primary" aria-disabled={!operation || !onViewOperation}
          onClick={() => { if (operation) onViewOperation?.(operation.id); }}>View operation</Button>
      </footer>
    </div>
  </ModalDialog>;
}
