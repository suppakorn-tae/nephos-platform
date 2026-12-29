// A43 shows the removal state supplied by Node details.
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { Node, Operation, OperationStep } from "../../../data/contract";
import "../../project/operations/operations.css";
import "./removal-progress.css";

export type RemovalProgressState =
  | { kind: "pending"; node: Pick<Node, "name">; operationId?: string }
  | { kind: "observed"; operation: Operation };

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

export function RemovalProgress({ state, canViewOperation, onViewOperation, onClose }: {
  state: RemovalProgressState;
  canViewOperation: boolean;
  onViewOperation: (operationId: Operation["id"]) => void;
  onClose: () => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => element?.close();
  }, []);

  const dismiss = () => {
    dialog.current?.close();
    onClose();
  };

  const operation = state.kind === "observed" ? state.operation : undefined;
  const target = state.kind === "pending" ? state.node.name : state.operation.target.name || state.operation.target.id;
  const operationId = state.kind === "pending" ? state.operationId : state.operation.id;
  const status = statuses[operation?.state ?? "pending"];
  const steps = operation ? [...operation.steps].sort((a, b) => a.seq - b.seq) : [];
  const completed = steps.filter(step => step.state === "done").length;
  const failure = operation?.state === "failed" ? operation : undefined;
  const reason = failure?.error?.detail || steps.find(step => step.state === "failed")?.error || failure?.error?.title;

  return <dialog ref={dialog} className="operations-drawer removal-progress" aria-labelledby={title}
    aria-describedby={`${title}-summary`} onCancel={event => { event.preventDefault(); dismiss(); }}>
    <div className="operations-layout">
      <header className="operations-header">
        <div>
          <h2 id={title} ref={heading} tabIndex={-1}>Removal progress</h2>
          <p id={`${title}-summary`}>Operation summary</p>
        </div>
        <Button className="operations-close" aria-label="Close removal progress" onClick={dismiss}>
          <span aria-hidden="true">×</span>
        </Button>
      </header>
      <div className="operations-body" role="region" aria-label="Operation progress details" tabIndex={0}>
        <dl className="operation-summary" aria-live="polite">
          <div><dt>Target</dt><dd><strong>Remove {target}</strong></dd></div>
          <div><dt>Status</dt><dd><StatusBadge variant={status.variant}>{status.label}</StatusBadge></dd></div>
          <div><dt>Steps completed</dt><dd>{steps.length ? `${completed} of ${steps.length}` : "Unknown"}</dd></div>
          <div><dt>Operation ID</dt><dd>{operationId ? <code>{operationId}</code> : "Pending"}</dd></div>
        </dl>
        <section className="removal-steps" aria-labelledby={`${title}-steps`}>
          <h3 id={`${title}-steps`}>Operation steps</h3>
          {steps.length ? <ol className="operation-steps operation-timeline" role="list">
            {steps.map(step => <li key={step.seq} data-state={step.state}
              aria-current={step.state === "running" ? "step" : undefined}>
              <span className="operation-step-number" aria-hidden="true">{step.seq}</span>
              <span className="removal-step-label">
                <span>{step.name}</span><span className="operation-step-state">{stepLabels[step.state]}</span>
              </span>
            </li>)}
          </ol> : <p role="status">{operation ? "No steps recorded for this operation." : "Waiting for operation progress…"}</p>}
        </section>
        {failure ? <Alert tone="error" className="feedback-alert removal-notice">
          <strong>Removal failed</strong>
          {reason && <p>{reason}</p>}
          <p>Review the node’s current state before retrying.</p>
          {failure.error?.request_id && <p>Request ID <code>{failure.error.request_id}</code></p>}
        </Alert> : <Alert className="feedback-alert removal-notice">
          <strong>You can close this panel</strong>
          <p>A removed node needs a new join token.<br />Local disks are not migrated by this operation.</p>
        </Alert>}
      </div>
      <footer className="operations-footer">
        <Button onClick={dismiss}>Close</Button>
        <Button variant="primary" aria-disabled={!canViewOperation || !operationId} onClick={() => {
          if (operationId) onViewOperation(operationId);
        }}>View operation</Button>
      </footer>
    </div>
  </dialog>;
}
