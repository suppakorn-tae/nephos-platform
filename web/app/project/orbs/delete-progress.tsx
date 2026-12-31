// Renders C47 from the accepted deletion or the latest authorized operation read.
"use client";

import { Info, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { GetOperationInput, GetOperationOutput, OperationStep, Ref as ResourceRef } from "../../../data/contract";
import "../operations/operations.css";
import "./delete-progress.css";

export type DeleteProgressState = {
  // deleteOrb's 202 body and getOperation's 200 body both use Operation.
  operation: GetOperationOutput;
  canViewOperation: boolean;
  readError?: string;
  reconciliation?: {
    orbState?: string;
    retainedVolumes?: readonly ResourceRef[];
  };
  onViewOperation: (input: GetOperationInput) => void;
};

const statusBadges = {
  queued: { label: "Queued", variant: "neutral" },
  running: { label: "Running", variant: "info" },
  succeeded: { label: "Succeeded", variant: "success" },
  failed: { label: "Failed", variant: "error" },
  cancelled: { label: "Cancelled", variant: "neutral" },
} as const;

const stepLabels: Record<OperationStep["state"], string> = {
  pending: "Waiting", running: "Running", done: "Done", failed: "Failed", skipped: "Skipped",
};

export function DeleteProgress({ state, onClose }: { state: DeleteProgressState; onClose: () => void }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { operation, canViewOperation, readError, reconciliation, onViewOperation } = state;

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => element?.close();
  }, []);

  function dismiss() {
    dialog.current?.close();
    onClose();
  }

  const steps = [...operation.steps].sort((a, b) => a.seq - b.seq);
  const completed = steps.filter(step => step.state === "done").length;
  const status = statusBadges[operation.state];
  const failed = operation.state === "failed";
  const succeeded = operation.state === "succeeded";
  const volumes = reconciliation?.retainedVolumes;

  return <ModalDialog ref={dialog} className="operations-drawer delete-progress" aria-labelledby={id}
    aria-describedby={`${id}-summary`} onCancel={event => { event.preventDefault(); dismiss(); }}>
    <div className="operations-layout">
      <header className="operations-header">
        <div>
          <h2 id={id} ref={heading} tabIndex={-1}>Delete progress</h2>
          <p id={`${id}-summary`}>Operation summary</p>
        </div>
        <Button className="operations-close" aria-label="Close delete progress" title="Close" onClick={dismiss}>
          <X size={14} aria-hidden="true" />
        </Button>
      </header>
      <div className="operations-body" role="region" aria-label="Deletion progress details" tabIndex={0}>
        {canViewOperation ? <>
          <dl className="operation-summary" aria-live="polite">
            <div><dt>Target</dt><dd><strong>Delete {operation.target.name || operation.target.id}</strong></dd></div>
            <div><dt>Status</dt><dd><StatusBadge variant={status.variant}>{status.label}</StatusBadge></dd></div>
            <div><dt>Steps completed</dt><dd>{steps.length ? `${completed} of ${steps.length}` : "Unknown"}</dd></div>
            <div><dt>Operation ID</dt><dd><code>{operation.id}</code></dd></div>
          </dl>
          <section className="delete-progress-steps" aria-labelledby={`${id}-steps`}>
            <h3 id={`${id}-steps`}>Operation steps</h3>
            {steps.length ? <ol className="operation-steps operation-timeline" role="list">
              {steps.map(step => <li key={step.seq} data-state={step.state}
                aria-current={step.state === "running" ? "step" : undefined}>
                <span className="operation-step-number" aria-hidden="true">{step.seq}</span>
                <div className="delete-progress-step">
                  <span>{step.name}</span>
                  <span className="operation-step-state">{stepLabels[step.state]}</span>
                  {step.state === "failed" && step.error && <p className="operation-reason">{step.error}</p>}
                </div>
              </li>)}
            </ol> : <p role="status">No operation steps have been recorded.</p>}
          </section>
          {readError && <Alert tone="warning">{readError} Showing the last observed progress.</Alert>}
          {failed ? <Alert tone="error" className="feedback-alert delete-progress-notice">
            <strong>Deletion failed</strong>
            {(operation.error?.detail || operation.error?.title) && <p>{operation.error.detail || operation.error.title}</p>}
            {operation.error?.request_id && <p>Request ID <code>{operation.error.request_id}</code></p>}
            <p>Orb state <strong>{reconciliation?.orbState ?? "Unknown"}</strong></p>
            <p>Review the current Orb and volume state before retrying.</p>
          </Alert> : <Alert className="feedback-alert delete-progress-notice">
            <strong><Info size={14} aria-hidden="true" />{succeeded ? "Deletion complete" : "You can close this panel"}</strong>
            <p>{operation.state === "cancelled" ? "Review the current Orb and volume state in the project."
              : "Data volumes set to keep remain in Volumes."}</p>
          </Alert>}
          {(succeeded || failed) && volumes && volumes.length > 0 && <section aria-labelledby={`${id}-volumes`}>
            <h3 id={`${id}-volumes`}>Retained detached volumes</h3>
            <ul>{volumes.map(volume => <li key={volume.id}>{volume.name}</li>)}</ul>
          </section>}
        </> : <Alert tone="warning">You don’t have access to this operation.</Alert>}
      </div>
      <footer className="operations-footer">
        <Button onClick={dismiss}>Close</Button>
        <Button variant="primary" aria-disabled={!canViewOperation}
          onClick={() => onViewOperation({ operation: operation.id })}>View operation</Button>
      </footer>
    </div>
  </ModalDialog>;
}
