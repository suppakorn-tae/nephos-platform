// Renders C40 from an interrupted moveOrb operation after the move failed.
"use client";

import { TriangleAlert, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type RefObject } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { GetOperationInput, GetOperationOutput, OperationStep, Ref } from "../../../data/contract";
import "../operations/operations.css";
// The interrupted move keeps the C39 drawer geometry and step timeline.
import "./cold-move.css";
import "./move-interrupted.css";

// Local projection of the moveOrb/getOperation records this screen renders.
// The moveOrb 202 response and getOperation response both use Operation; the
// owner handles authorization, polling and the retry decision.
export type MoveInterruptedState = {
  operation: GetOperationOutput;
  destination: Ref;
  onViewOperation: (input: GetOperationInput) => void;
} | { operation?: undefined };

const statuses = {
  queued: { label: "Queued", variant: "neutral" },
  running: { label: "Running", variant: "info" },
  succeeded: { label: "Succeeded", variant: "success" },
  failed: { label: "Failed", variant: "error" },
  cancelled: { label: "Cancelled", variant: "neutral" },
} as const;

const stepLabels: Record<OperationStep["state"], string> = {
  pending: "Waiting", running: "Running", done: "Done", failed: "Failed", skipped: "Skipped",
};

export function MoveInterrupted({ state, returnFocus, onClose }: {
  state: MoveInterruptedState;
  returnFocus: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = returnFocus.current;
    element?.showModal();
    heading.current?.focus();
    return () => {
      element?.close();
      opener?.focus();
    };
  }, [returnFocus]);

  function dismiss() {
    dialog.current?.close();
    onClose();
  }

  const operation = state.operation;
  const steps = [...(operation?.steps ?? [])].sort((a, b) => a.seq - b.seq);
  const completed = steps.filter(step => step.state === "done").length;
  const status = operation && statuses[operation.state];
  const reason = operation && (operation.error?.detail || operation.error?.title);

  return <ModalDialog ref={dialog} className="operations-drawer cold-move move-interrupted"
    aria-labelledby={id} aria-describedby={`${id}-summary`}
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <div className="operations-layout">
      <header className="operations-header">
        <div>
          <h2 id={id} ref={heading} tabIndex={-1}>Move interrupted</h2>
          <p id={`${id}-summary`}>Operation summary</p>
        </div>
        <Button className="operations-close" aria-label="Close move interrupted" title="Close" onClick={dismiss}>
          <X size={14} aria-hidden="true" />
        </Button>
      </header>
      <div className="operations-body" role="region" aria-label="Move interrupted details" tabIndex={0}>
        {state.operation && status ? <>
          <dl className="operation-summary" aria-live="polite">
            <div><dt>Target</dt><dd><strong>Move {operation.target.name || operation.target.id} to {state.destination.name}</strong></dd></div>
            <div><dt>Status</dt><dd><StatusBadge variant={status.variant}>{status.label}</StatusBadge></dd></div>
            <div><dt>Steps completed</dt><dd>{steps.length ? `${completed} of ${steps.length}` : "Unknown"}</dd></div>
            <div><dt>Operation ID</dt><dd><code>{operation.id}</code></dd></div>
          </dl>
          <section className="cold-move-steps" aria-labelledby={`${id}-steps`}>
            <h3 id={`${id}-steps`}>Operation steps</h3>
            {steps.length ? <ol className="operation-steps operation-timeline" role="list">
              {steps.map(step => <li key={step.seq} data-state={step.state}
                aria-current={step.state === "running" || step.state === "failed" ? "step" : undefined}>
                <span className="operation-step-number" aria-hidden="true">{step.seq}</span>
                <div className="cold-move-step">
                  <span>{step.name}</span>
                  <span className="operation-step-state">{stepLabels[step.state]}</span>
                  {step.state === "failed" && step.error && <p className="operation-reason">{step.error}</p>}
                </div>
              </li>)}
            </ol> : <p role="status">No operation steps have been recorded.</p>}
          </section>
          {operation.state === "failed" && <Alert tone="error" className="feedback-alert move-interrupted-next">
            <strong><TriangleAlert size={15} aria-hidden="true" />What to do next</strong>
            <p>{reason ? `${reason} Check both nodes to confirm its current state before retrying.`
              : "Check both nodes to confirm its current state before retrying."}</p>
          </Alert>}
          {operation.error?.request_id && <dl className="move-interrupted-request">
            <div><dt>Request ID</dt><dd><code>{operation.error.request_id}</code></dd></div>
          </dl>}
        </> : <Alert tone="warning">You don’t have access to this operation.</Alert>}
      </div>
      <footer className="operations-footer">
        <Button onClick={dismiss}>Close</Button>
        <Button variant="primary" aria-disabled={!operation} onClick={() => {
          if (operation) state.onViewOperation({ operation: operation.id });
        }}>View operation</Button>
      </footer>
    </div>
  </ModalDialog>;
}
