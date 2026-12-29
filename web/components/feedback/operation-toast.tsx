// T14 presents one action's feedback from the owning feature.
"use client";

import { useCallback, useState } from "react";
import type { Operation, Problem } from "../../data/contract";
import { Button } from "../ui/button";
import { ToastNotice } from "./toast";
import "./operation-toast.css";

// Keep the headline stable as progress and permissions change within an outcome.
export type ActionFeedback = { message: string; detail?: string } & (
  | { state: "pending" | "succeeded" }
  | { state: "failed"; error?: Pick<Problem, "request_id"> }
  | { state: "observed"; operation: Pick<Operation, "id" | "state" | "steps" | "error"> }
);

const tones = {
  pending: "info", queued: "info", running: "info",
  succeeded: "success", failed: "error", cancelled: "warning",
} as const;

// The owner keys this component to the action and unmounts it when its scope closes.
export function OperationToast({ feedback, onViewOperation, onDismiss }: {
  feedback: ActionFeedback;
  // Supply this callback only while the owner permits opening the operation.
  onViewOperation?: (id: Operation["id"]) => void;
  onDismiss: () => void;
}) {
  const operation = feedback.state === "observed" ? feedback.operation : undefined;
  const tone = tones[feedback.state === "observed" ? feedback.operation.state : feedback.state];
  const [dismissedTone, setDismissedTone] = useState<typeof tone>();
  const expire = useCallback(() => setDismissedTone(tone), [tone]);
  if (dismissedTone === tone) return null;

  const requestId = tone === "error"
    ? (feedback.state === "failed" ? feedback.error : operation?.error)?.request_id
    : undefined;
  const canView = operation && onViewOperation;
  const steps = operation?.steps;
  const completed = steps?.filter(step => step.state === "done").length;
  const activeState = tone === "error" ? "failed" : "running";
  const current = steps?.filter(step => step.state === activeState).sort((a, b) => a.seq - b.seq)[0];
  const reason = feedback.detail ?? (tone === "error"
    ? canView ? "Review the operation for recovery details." : "Check the resource before trying again."
    : undefined);

  return <ToastNotice className="operation-toast"
    toast={{ tone, message: feedback.message, recovery: operation &&
      <Button className="operation-toast-view" aria-disabled={!canView}
        title={canView ? undefined : "You don’t have access to this operation."}
        onClick={() => onViewOperation?.(operation.id)}>View operation</Button> }}
    details={<div className="operation-toast-details">
      {reason && <p>{reason}</p>}
      {operation && <p>Operation ID <code>{operation.id}</code></p>}
      {steps && steps.length > 0 && <p>{completed} of {steps.length} steps complete</p>}
      {current && <p>{activeState === "failed" ? "Failed step" : "Running step"} · {current.name}</p>}
      {requestId && <p>Request ID <code>{requestId}</code></p>}
    </div>}
    dismiss={() => { expire(); onDismiss(); }} expire={expire} />;
}
