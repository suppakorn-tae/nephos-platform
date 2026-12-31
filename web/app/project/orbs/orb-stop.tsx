// C25 renders a stop review. The owner handles stopOrb and its result.
"use client";

import { Square } from "lucide-react";
import { useId } from "react";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import { ConfirmDialog } from "../../../components/ui/confirm-dialog";
import { Label } from "../../../components/ui/label";
import type { OrbRowAction } from "./orbs-list";
import "./orb-stop.css";

type StopIntent = Omit<OrbRowAction, "operation"> & { operation: "stopOrb" };

// stopOrb's StopRequest is in OpenAPI but has no generated dashboard binding yet.
export type OrbStopRequest = {
  intent: StopIntent;
  ifMatch: string;
  idempotencyKey: string;
  body: { force: boolean; timeout_s: number };
};

export type OrbStopProps = {
  orb: { project: string; id: string; name: string };
  /** Supply when the current Orb and account permit opening the review. */
  onReview?: (intent: StopIntent) => void;
  review?: {
    ifMatch: string;
    idempotencyKey: string;
    timeoutSeconds: number;
    force: boolean;
    onForceChange: (force: boolean) => void;
    failure?: string;
    /** Omit if the review is stale or the current account can no longer stop this Orb. */
    onConfirm?: (request: OrbStopRequest) => Promise<void>;
    onError: (error: unknown) => void;
    onDismiss: (intent: StopIntent) => void;
  };
};

function shutdownWait(seconds: number) {
  if (seconds >= 60 && seconds % 60 === 0) {
    const minutes = seconds / 60;
    return minutes === 1 ? "1 minute" : `${minutes} minutes`;
  }
  return seconds === 1 ? "1 second" : `${seconds} seconds`;
}

export function OrbStop({ orb, onReview, review }: OrbStopProps) {
  const intent: StopIntent = { operation: "stopOrb", project: orb.project, orb: orb.id };
  const optionId = useId();

  if (!onReview && !review) return null;

  return <ConfirmDialog
    className="orb-stop-dialog"
    trigger={<Button className="orb-stop-trigger" aria-disabled={!onReview}><Square size={14} aria-hidden="true" /> Stop</Button>}
    open={Boolean(review)}
    onOpenChange={open => {
      if (open) onReview?.(intent);
      else review?.onDismiss(intent);
    }}
    title={`Stop ${orb.name}?`}
    description={review && `Nephos asks the OS to shut down. If it hasn’t stopped after ${shutdownWait(review.timeoutSeconds)}, it’s turned off.`}
    closeLabel="Close"
    confirmLabel="Stop"
    pendingLabel="Stopping…"
    confirmDisabled={!review?.onConfirm}
    messages={review?.failure ? [review.failure] : undefined}
    onConfirm={async () => {
      await review?.onConfirm?.({
        intent,
        ifMatch: review.ifMatch,
        idempotencyKey: review.idempotencyKey,
        body: { force: review.force, timeout_s: review.timeoutSeconds },
      });
    }}
    onConfirmError={error => review?.onError(error)}
  >
    <div className="orb-stop-option">
      <Checkbox id={optionId} checked={review?.force ?? false} disabled={!review?.onConfirm}
        aria-describedby={`${optionId}-warning`} onCheckedChange={checked => review?.onForceChange(checked === true)} />
      <Label htmlFor={optionId}>Force off now</Label>
      <p id={`${optionId}-warning`}>Like pulling the plug. Unsaved data is lost.</p>
    </div>
  </ConfirmDialog>;
}
