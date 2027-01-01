// O23 renders the condition reviewed by the owner and its evaluated preview.
"use client";

import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import "../../admin/users/_edit-user/edit-user.css";
import "./preview-alert-condition.css";

// The display fields of AlertCondition. The owner supplies the effective saved or draft values.
export type PreviewCondition = {
  comparison: "above" | "below";
  threshold: number;
  duration_s: number;
};

type Evaluation =
  // Seconds covered by uninterrupted evaluations for this target and this condition.
  | { kind: "continuous"; elapsedSeconds: number }
  | { kind: "clear" }
  | { kind: "gap" }
  | { kind: "unknown" };

export type AlertConditionPreviewState =
  | { kind: "pending" }
  | { kind: "failed"; instruction: string; requestId?: string }
  | {
    kind: "ready";
    target?: string;
    latestValue?: number;
    // MetricSeries points and would_have_tripped alone do not establish continuity.
    evaluation: Evaluation;
  };

type Props = {
  projectName: string;
  policyName: string;
  condition: PreviewCondition;
  /** Unit suffix for both the threshold and sample, including a separator where needed. */
  unit?: string;
  state: AlertConditionPreviewState;
  /** Current authorization for previewAlertPolicy in the selected project. */
  canPreview: boolean;
  onClose: () => void;
};

const segmentCount = 15;

function duration(seconds: number, compact = false) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  const minuteLabel = compact ? "min" : minutes === 1 ? "minute" : "minutes";
  const secondLabel = compact ? "sec" : remainder === 1 ? "second" : "seconds";
  if (!minutes) return `${remainder} ${secondLabel}`;
  if (!remainder) return `${minutes} ${minuteLabel}`;
  return `${minutes} ${minuteLabel} ${remainder} ${secondLabel}`;
}

export function PreviewAlertCondition({
  projectName, policyName, condition, unit = "", state, canPreview, onClose,
}: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    closeButton.current?.focus();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  const result = state.kind === "ready" ? state : undefined;
  const evaluation = result?.evaluation;
  const elapsed = evaluation?.kind === "continuous" ? evaluation.elapsedSeconds : undefined;
  const remaining = Math.max(0, condition.duration_s - (elapsed ?? 0));
  const threshold = `${condition.threshold}${unit}`;
  const comparison = condition.comparison;
  const direction = comparison === "above" ? "Above" : "Below";

  return <ModalDialog ref={dialog} className="edit-user-drawer alert-preview-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-project`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`}>Preview condition</h2>
        <p id={`${id}-project`}>Project {projectName}</p>
      </div>
      <Button ref={closeButton} aria-label="Close preview condition" title="Close" onClick={onClose}>
        <X size={16} aria-hidden="true" />
      </Button>
    </header>
    <div className="edit-user-body alert-preview-body">
      {canPreview ? <>
        <dl className="alert-preview-details">
          <dt>Policy</dt><dd><strong>{policyName}</strong></dd>
          {result && <><dt>Target</dt><dd>{result.target ?? "Unavailable"}</dd></>}
          <dt>Threshold</dt><dd>{direction} {threshold} for {duration(condition.duration_s)}</dd>
          {result && <>
            <dt>Latest sample</dt>
            <dd>{result.latestValue === undefined ? "Unavailable" : `${result.latestValue}${unit}`}</dd>
          </>}
          {elapsed !== undefined && <>
            <dt>Time {comparison} limit</dt><dd><strong>{duration(elapsed)}</strong></dd>
          </>}
        </dl>
        {state.kind === "pending" && <Skeleton layout="status" label="Loading condition preview…" />}
        {state.kind === "failed" && <ErrorState title="Couldn’t preview the condition"
          instruction={state.instruction} requestId={state.requestId} />}
        {elapsed !== undefined && <div className="breach-progress">
          <div className="breach-progress-track" aria-hidden="true">
            {Array.from({ length: segmentCount }, (_, index) => {
              const fill = Math.max(0, Math.min(1, elapsed / condition.duration_s * segmentCount - index));
              return <span key={index}><span style={{ inlineSize: `${fill * 100}%` }} /></span>;
            })}
          </div>
          <p className="breach-progress-summary">
            <strong>{duration(elapsed, true)} {comparison} {threshold}</strong>
            <span>{remaining === 0 ? "Required duration met" : `${duration(remaining, true)} more needed`}</span>
          </p>
        </div>}
        {result && <section className="alert-preview-next-step">
          <h3>Next step</h3>
          <p>{elapsed !== undefined ? (remaining === 0 ? "The condition meets the required duration."
            : "The current breach is too short to trigger the policy.")
            : evaluation?.kind === "clear" ? "The threshold is not breached."
            : evaluation?.kind === "gap" ? "Elapsed time is unavailable because evaluations have gaps."
            : "Elapsed time is unavailable because continuous evaluations could not be verified."}
          {" Preview does not send a notification."}</p>
        </section>}
      </> : <Alert>You need permission to preview this policy.</Alert>}
    </div>
    <footer className="edit-user-footer"><Button onClick={onClose}>Close</Button></footer>
  </ModalDialog>;
}
