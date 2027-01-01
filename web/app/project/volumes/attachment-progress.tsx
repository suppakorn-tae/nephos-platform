// Renders S24 and shares the volume attachment operation drawer with S25.
"use client";

import { Info, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type RefObject } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { GetOperationInput, GetOperationOutput, OperationStep } from "../../../data/contract";
import "../operations/operations.css";
import "./attachment-progress.css";

export type AttachProgressState = {
  // attachVolume's 202 body and getOperation's 200 body both use Operation.
  operation: GetOperationOutput;
  // Target Orb at acceptance, supplied by the owner of the S4 attach flow.
  orbName?: string;
  onViewOperation: (input: GetOperationInput) => void;
} | { operation?: undefined };

type OperationSummary = Pick<GetOperationOutput, "id" | "state" | "target" | "steps" | "error">;
type ProgressState = {
  operation: OperationSummary;
  onViewOperation: (input: GetOperationInput) => void;
} | { operation?: undefined };

type ProgressControls = {
  returnFocus: RefObject<HTMLElement | null>;
  onClose: () => void;
};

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

export function AttachmentProgress({ state, returnFocus, onClose }: {
  state: AttachProgressState;
} & ProgressControls) {
  const orbName = state.operation && state.orbName;
  return <VolumeAttachmentProgress state={state} returnFocus={returnFocus} onClose={onClose}
    title="Attachment progress" verb="Attach" failureTitle="Attachment failed"
    runningHint={orbName
      ? `Mount the new device inside ${orbName} after it appears.`
      : "Mount the new device inside the Orb after it appears."}
    failureHint="Check that the volume and the Orb share a node before retrying." />;
}

export function VolumeAttachmentProgress({ state, returnFocus, onClose, title, verb,
  runningHint, failureTitle, failureHint }: ProgressControls & {
  state: ProgressState;
  title: string;
  verb: string;
  runningHint: string;
  failureTitle: string;
  failureHint: string;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { operation } = state;
  const steps = [...(operation?.steps ?? [])].sort((a, b) => a.seq - b.seq);
  const completed = steps.filter(step => step.state === "done").length;
  const status = operation && statuses[operation.state];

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

  return <ModalDialog ref={dialog} className="operations-drawer attachment-progress" aria-labelledby={id}
    aria-describedby={`${id}-summary`} onCancel={event => { event.preventDefault(); dismiss(); }}>
    <div className="operations-layout">
      <header className="operations-header">
        <div>
          <h2 id={id} ref={heading} tabIndex={-1}>{title}</h2>
          <p id={`${id}-summary`}>Operation summary</p>
        </div>
        <Button className="operations-close" aria-label={`Close ${title.toLowerCase()}`} title="Close" onClick={dismiss}>
          <X size={14} aria-hidden="true" />
        </Button>
      </header>
      <div className="operations-body" role="region" aria-label={`${title} details`} tabIndex={0}>
        {operation && status ? <>
          <dl className="operation-summary" aria-live="polite">
            <div><dt>Target</dt><dd><strong>{verb} {operation.target.name || operation.target.id}</strong></dd></div>
            <div><dt>Status</dt><dd><StatusBadge variant={status.variant}>{status.label}</StatusBadge></dd></div>
            <div><dt>Steps completed</dt><dd>{steps.length ? `${completed} of ${steps.length}` : "Unknown"}</dd></div>
            <div><dt>Operation ID</dt><dd><code>{operation.id}</code></dd></div>
          </dl>
          <section className="attachment-progress-steps" aria-labelledby={`${id}-steps`}>
            <h3 id={`${id}-steps`}>Operation steps</h3>
            {steps.length ? <ol className="operation-steps operation-timeline" role="list">
              {steps.map(step => <li key={step.seq} data-state={step.state}
                aria-current={step.state === "running" ? "step" : undefined}>
                <span className="operation-step-number" aria-hidden="true">{step.seq}</span>
                <div className="attachment-progress-step">
                  <span>{step.name}</span>
                  <span className="operation-step-state">{stepLabels[step.state]}</span>
                  {step.state === "failed" && step.error && <p className="operation-reason">{step.error}</p>}
                </div>
              </li>)}
            </ol> : <p role="status">No operation steps have been recorded.</p>}
          </section>
          {(operation.state === "running" || operation.state === "queued") &&
            <Alert className="feedback-alert attachment-progress-notice">
              <strong><Info size={14} aria-hidden="true" />You can close this panel</strong>
              <p>{runningHint}</p>
            </Alert>}
          {operation.state === "failed" && <Alert tone="error">
            <strong>{failureTitle}</strong>
            {(operation.error?.detail || operation.error?.title) &&
              <p>{operation.error.detail || operation.error.title}</p>}
            <p>{failureHint}</p>
            {operation.error?.request_id && <p>Request ID <code>{operation.error.request_id}</code></p>}
          </Alert>}
        </> : <Alert tone="warning">You don’t have access to this operation.</Alert>}
      </div>
      <footer className="operations-footer">
        <Button onClick={dismiss}>Close</Button>
        <Button variant="primary" aria-disabled={!operation} onClick={() => {
          if (state.operation) state.onViewOperation({ operation: state.operation.id });
        }}>View operation</Button>
      </footer>
    </div>
  </ModalDialog>;
}
