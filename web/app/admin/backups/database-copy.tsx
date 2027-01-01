// Renders the A70 database copy operation returned to the Backups owner.
"use client";

import { Info, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { Operation, OperationStep } from "../../../data/contract";
import "../../project/operations/operations.css";
import "./database-copy.css";

// copyDatabaseNow is absent from the generated bindings. Its 202 body is an Operation.
export type DatabaseCopyOperation = Pick<Operation, "id" | "state" | "steps" | "error">;

const statuses = {
  pending: { label: "Pending", variant: "neutral" },
  queued: { label: "Queued", variant: "neutral" },
  running: { label: "Running", variant: "info" },
  succeeded: { label: "Succeeded", variant: "success" },
  failed: { label: "Failed", variant: "error" },
  cancelled: { label: "Cancelled", variant: "neutral" },
} as const;

const stepLabels: Record<OperationStep["state"], string> = {
  pending: "Waiting", running: "Running", done: "Done", failed: "Failed", skipped: "Skipped",
};

export function DatabaseCopy({ operation, onClose, onViewOperation }: {
  operation: DatabaseCopyOperation | null;
  onClose: () => void;
  onViewOperation?: (operationId: Operation["id"]) => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const steps = operation ? [...operation.steps].sort((a, b) => a.seq - b.seq) : [];
  const completed = steps.filter(step => step.state === "done").length;
  const status = statuses[operation?.state ?? "pending"];
  const failed = operation?.state === "failed";
  const error = operation?.error;
  const reason = error?.detail || steps.find(step => step.state === "failed")?.error || error?.title;

  useLayoutEffect(() => {
    const drawer = dialog.current!;
    drawer.showModal();
    heading.current?.focus();
    return () => drawer.close();
  }, []);

  function dismiss() {
    dialog.current?.close();
    onClose();
  }

  return <ModalDialog ref={dialog} className="operations-drawer database-copy" aria-labelledby={id}
    aria-describedby={`${id}-summary`} onCancel={event => { event.preventDefault(); dismiss(); }}>
    <div className="operations-layout">
      <header className="operations-header">
        <div>
          <h2 id={id} ref={heading} tabIndex={-1}>Database copy</h2>
          <p id={`${id}-summary`}>Operation summary</p>
        </div>
        <Button className="operations-close" aria-label="Close database copy" onClick={dismiss}>
          <X aria-hidden="true" />
        </Button>
      </header>
      <div className="operations-body" role="region" aria-label="Database copy progress" tabIndex={0}>
        <dl className="operation-summary" aria-live="polite">
          <div><dt>Target</dt><dd><strong>Copy the Nephos database</strong></dd></div>
          <div><dt>Status</dt><dd><StatusBadge variant={status.variant}>{status.label}</StatusBadge></dd></div>
          <div><dt>Steps completed</dt><dd>{steps.length ? `${completed} of ${steps.length}` : "Unknown"}</dd></div>
          <div><dt>Operation ID</dt><dd>{operation ? <code>{operation.id}</code> : "Pending"}</dd></div>
        </dl>
        <section className="database-copy-steps" aria-labelledby={`${id}-steps`}>
          <h3 id={`${id}-steps`}>Operation steps</h3>
          {steps.length ? <ol className="operation-steps operation-timeline" role="list">
            {steps.map(step => <li key={step.seq} data-state={step.state}
              aria-current={step.state === "running" ? "step" : undefined}>
              <span className="operation-step-number" aria-hidden="true">{step.seq}</span>
              <span className="database-copy-step">
                <span>{step.name}</span><span className="operation-step-state">{stepLabels[step.state]}</span>
              </span>
            </li>)}
          </ol> : <p>{operation ? "No steps recorded for this operation." : "Waiting for operation progress…"}</p>}
        </section>
        {failed && <Alert tone="error" className="feedback-alert database-copy-notice">
          <strong>Database copy failed</strong>
          {reason && <p>{reason}</p>}
          {error?.request_id && <p>Request ID <code>{error.request_id}</code></p>}
        </Alert>}
        <Alert className="feedback-alert database-copy-notice">
          <strong><Info aria-hidden="true" />You can close this panel</strong>
          <p>This copy contains Nephos state. It does not include VM disks.</p>
        </Alert>
      </div>
      <footer className="operations-footer">
        <Button onClick={dismiss}>Close</Button>
        <Button variant="primary" aria-disabled={!operation || !onViewOperation}
          onClick={() => { if (operation) onViewOperation?.(operation.id); }}>View operation</Button>
      </footer>
    </div>
  </ModalDialog>;
}
