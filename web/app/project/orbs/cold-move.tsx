// Renders C39 from a move accepted by the owner or a subsequent authorized operation read.
"use client";

import { Info, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type RefObject } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { GetOperationInput, GetOperationOutput, OperationStep, Ref } from "../../../data/contract";
import "../operations/operations.css";
import "./cold-move.css";

export type ColdMoveState = {
  // The moveOrb 202 response and getOperation response both use Operation.
  operation: GetOperationOutput;
  destination: Ref;
  retainedPublicIp?: string;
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

export function ColdMove({ state, returnFocus, onClose }: {
  state: ColdMoveState;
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

  return <ModalDialog ref={dialog} className="operations-drawer cold-move" aria-labelledby={id}
    aria-describedby={`${id}-summary`} onCancel={event => { event.preventDefault(); dismiss(); }}>
    <div className="operations-layout">
      <header className="operations-header">
        <div>
          <h2 id={id} ref={heading} tabIndex={-1}>Cold move</h2>
          <p id={`${id}-summary`}>Operation summary</p>
        </div>
        <Button className="operations-close" aria-label="Close cold move" title="Close" onClick={dismiss}>
          <X size={14} aria-hidden="true" />
        </Button>
      </header>
      <div className="operations-body" role="region" aria-label="Cold move progress details" tabIndex={0}>
        {state.operation && status ? <>
          <dl className="operation-summary" aria-live="polite">
            <div><dt>Target</dt><dd><strong>Move {state.operation.target.name || state.operation.target.id} to {state.destination.name}</strong></dd></div>
            <div><dt>Status</dt><dd><StatusBadge variant={status.variant}>{status.label}</StatusBadge></dd></div>
            <div><dt>Steps completed</dt><dd>{steps.length ? `${completed} of ${steps.length}` : "Unknown"}</dd></div>
            <div><dt>Operation ID</dt><dd><code>{state.operation.id}</code></dd></div>
          </dl>
          <section className="cold-move-steps" aria-labelledby={`${id}-steps`}>
            <h3 id={`${id}-steps`}>Operation steps</h3>
            {steps.length ? <ol className="operation-steps operation-timeline" role="list">
              {steps.map(step => <li key={step.seq} data-state={step.state}
                aria-current={step.state === "running" ? "step" : undefined}>
                <span className="operation-step-number" aria-hidden="true">{step.seq}</span>
                <div className="cold-move-step">
                  <span>{step.name}</span>
                  <span className="operation-step-state">{stepLabels[step.state]}</span>
                  {step.state === "failed" && step.error && <p className="operation-reason">{step.error}</p>}
                </div>
              </li>)}
            </ol> : <p role="status">No operation steps have been recorded.</p>}
          </section>
          {state.operation.state === "failed" && <Alert tone="error">
            <strong>What to do next</strong>
            {(state.operation.error?.detail || state.operation.error?.title) &&
              <p>{state.operation.error.detail || state.operation.error.title}</p>}
            <p>Check both nodes to confirm the Orb’s current state before retrying.</p>
            {state.operation.error?.request_id && <p>Request ID <code>{state.operation.error.request_id}</code></p>}
          </Alert>}
          {(state.operation.state === "running" || state.operation.state === "queued") &&
            <Alert className="feedback-alert cold-move-notice">
              <strong><Info size={14} aria-hidden="true" />You can close this panel</strong>
              <p>The Orb is offline during the move.{state.retainedPublicIp && <>
                {" "}Its pseudo public IP remains <code>{state.retainedPublicIp}</code>.
              </>}</p>
            </Alert>}
        </> : <Alert tone="warning">You don’t have access to this operation.</Alert>}
      </div>
      <footer className="operations-footer">
        <Button onClick={dismiss}>Close</Button>
        <Button variant="primary" aria-disabled={!state.operation} onClick={() => {
          if (state.operation) state.onViewOperation({ operation: state.operation.id });
        }}>View operation</Button>
      </footer>
    </div>
  </ModalDialog>;
}
