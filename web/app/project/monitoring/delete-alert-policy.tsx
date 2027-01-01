// O24 reviews the current deleteAlertPolicy target. The owner handles requests and refreshed data.
"use client";

import { TriangleAlert, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import type { AlertPolicyRow } from "./custom-alert-actions";
import "./delete-alert-policy.css";

type PolicyScope = { projectId: string; policyId: string };

export type DeleteAlertPolicyIntent = PolicyScope & { ifMatch: string };
export type DeleteAlertPolicyFeedback =
  | { kind: "failed" | "stale"; instruction: string; requestId?: string }
  | { kind: "review" };

type Props = {
  projectId: string;
  policy: Pick<AlertPolicyRow, "id" | "name" | "built_in"> & { etag?: string };
  impact: string;
  /** Current permission for deleteAlertPolicy on this project and policy. */
  canDelete: boolean;
  pending?: boolean;
  feedback?: DeleteAlertPolicyFeedback;
  /** After a 412, reload the target, impact and ETag before switching to review. */
  onRefresh: (scope: PolicyScope) => void;
  onDelete: (intent: DeleteAlertPolicyIntent) => void;
  onCancel: () => void;
};

export function DeleteAlertPolicy({ projectId, policy, impact, canDelete, pending = false,
  feedback, onRefresh, onDelete, onCancel }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const refresh = useRef<HTMLButtonElement>(null);
  const scope = { projectId, policyId: policy.id };
  const permitted = canDelete && policy.built_in === null;
  const stale = feedback?.kind === "stale";
  const ready = permitted && !!policy.etag && !!impact.trim() && !stale && !pending;

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    cancel.current?.focus();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  const feedbackKind = feedback?.kind;
  useLayoutEffect(() => {
    if (feedbackKind === "stale" && refresh.current) refresh.current.focus();
    else if (feedbackKind) cancel.current?.focus();
  }, [feedbackKind]);

  return <ModalDialog ref={dialog} role="alertdialog" aria-modal="true"
    className="confirm-dialog delete-alert-policy-dialog"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-impact`}
    onCancel={event => { event.preventDefault(); if (!pending) onCancel(); }}>
    <header className="delete-alert-policy-header">
      <TriangleAlert size={16} aria-hidden="true" />
      <h2 className="confirm-dialog-title" id={`${id}-title`}>Delete the {policy.name} policy?</h2>
      <Button className="delete-alert-policy-close" aria-label="Close" title="Close" aria-disabled={pending} onClick={onCancel}>
        <X size={14} aria-hidden="true" />
      </Button>
    </header>
    <div className="delete-alert-policy-body">
      <p className="confirm-dialog-description" id={`${id}-impact`}>{impact.trim() || "Policy impact is unavailable."}</p>
      {feedback?.kind === "review" && <Alert>Review the updated policy and its impact before deleting.</Alert>}
      {feedback && feedback.kind !== "review" && <Alert tone="error" action={stale && permitted &&
        <Button ref={refresh} aria-disabled={pending} onClick={() => onRefresh(scope)}>Refresh and review</Button>}>
        <strong>Couldn’t delete the policy. </strong>{feedback.instruction}
        {feedback.requestId && <> Request ID {feedback.requestId}.</>}
      </Alert>}
      {policy.built_in !== null ? <p>Built-in policies are protected from deletion.</p>
        : !canDelete ? <p>You need permission to delete this policy.</p>
        : !policy.etag && !stale && <p>The current policy version is unavailable.</p>}
    </div>
    <footer className="confirm-dialog-actions">
      <Button ref={cancel} aria-disabled={pending} onClick={onCancel}>Cancel</Button>
      <Button variant="destructive" aria-disabled={!ready} pending={pending} pendingLabel="Deleting…"
        onClick={() => {
          if (ready && policy.etag) onDelete({ ...scope, ifMatch: policy.etag });
        }}>Delete policy</Button>
    </footer>
  </ModalDialog>;
}
