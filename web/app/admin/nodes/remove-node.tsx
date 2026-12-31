"use client";

import { TriangleAlert, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { ErrorState } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import type { Node, Problem, RemoveNodeInput } from "../../../data/contract";
import "./remove-node.css";

type RemoveNodeAction = (intent: Required<RemoveNodeInput>) => void;

export type RemoveNodeFailure = {
  kind: "blocked" | "missing-serving-interface";
  problem: Pick<Problem, "title" | "detail" | "request_id">;
  // Recovery is scoped to refreshing the selected node or its serving interfaces.
  onRetry?: RemoveNodeAction;
};

export type RemoveNodeReview = {
  clusterName: string;
  orbCount: number;
  pending?: boolean;
  failure?: RemoveNodeFailure;
  onConfirm: RemoveNodeAction;
  onCancel: () => void;
};

export function RemoveNode({
  node, clusterName, orbCount, canRemove, pending = false, failure, onConfirm, onCancel, trigger, fallback,
}: RemoveNodeReview & {
  node: Pick<Node, "id" | "name" | "etag">;
  canRemove: boolean;
  trigger: RefObject<HTMLButtonElement | null>;
  fallback: RefObject<HTMLHeadingElement | null>;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState<{ name: string; etag?: string }>();
  const confirmation = draft?.etag === node.etag ? draft?.name ?? "" : "";
  const intent = canRemove && node.etag ? { node: node.id, etag: node.etag } : undefined;
  const retry = failure?.onRetry;
  const failureTitle = failure?.kind === "blocked" ? "Removal blocked" : "Serving interface unavailable";

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    cancel.current?.focus();
    return () => {
      element?.close();
      (trigger.current ?? fallback.current)?.focus();
    };
  }, [trigger, fallback]);

  return <ModalDialog ref={dialog} className="confirm-dialog remove-node-dialog"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-impact`}
    onCancel={event => { event.preventDefault(); if (!pending) onCancel(); }}>
    <header className="remove-node-header">
      <TriangleAlert size={16} aria-hidden="true" />
      <h2 className="confirm-dialog-title" id={`${id}-title`}>Remove {node.name} from {clusterName}?</h2>
      <Button aria-label="Close" aria-disabled={pending} onClick={onCancel}><X size={14} aria-hidden="true" /></Button>
    </header>
    <div className="remove-node-body">
      <p className="confirm-dialog-description" id={`${id}-impact`}>
        Its certificate is revoked and it can’t rejoin without a new token.
        {orbCount > 0 && <><br />{orbCount === 1
          ? "Its 1 Orb and its disks are lost unless they have backups."
          : `Its ${orbCount} Orbs and their disks are lost unless they have backups.`}</>}
      </p>
      <FormField id={`${id}-name`} label={`Type ${node.name} to confirm`}>
        {control => <Input {...control} autoComplete="off" autoCapitalize="none" spellCheck={false}
          placeholder="Enter the node name" disabled={!intent || pending || Boolean(failure)}
          value={confirmation} onChange={event => setDraft({ name: event.target.value, etag: node.etag })} />}
      </FormField>
      {failure && <ErrorState title={failureTitle}
        instruction={failure.problem.detail || failure.problem.title} requestId={failure.problem.request_id}
        action={retry && <Button aria-disabled={!intent} pending={pending} pendingLabel="Retrying…"
          onClick={() => { if (intent) retry(intent); }}>Retry</Button>} />}
    </div>
    <footer className="confirm-dialog-actions remove-node-footer">
      <Button ref={cancel} aria-disabled={pending} onClick={onCancel}>Cancel</Button>
      <Button variant="destructive" aria-disabled={!intent || confirmation !== node.name || Boolean(failure)}
        pending={pending && !failure} pendingLabel="Removing…"
        onClick={() => {
          if (intent) {
            setDraft(undefined);
            onConfirm(intent);
          }
        }}>Remove {node.name}</Button>
    </footer>
  </ModalDialog>;
}
