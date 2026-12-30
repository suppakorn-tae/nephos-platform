// Renders A61 from the selected recipe and the owner's deletion state.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import type { Recipe } from "../../../data/contract";

type Props = {
  target: Pick<Recipe, "title" | "offered_versions" | "works_on">;
  impact: string;
  pending: boolean;
  blockedReason?: string;
  notice: string;
  review: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

export function DeleteRecipe({ target, impact, pending, blockedReason, notice, review, onClose, onConfirm }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    cancel.current?.focus();
    return () => element?.close();
  }, []);

  useLayoutEffect(() => {
    if (!pending) feedback.current?.focus();
  }, [pending, blockedReason, notice, review]);

  return <ModalDialog ref={dialog} role="alertdialog" aria-modal="true" className="confirm-dialog delete-recipe-dialog"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-impact`}
    onCancel={event => {
      event.preventDefault();
      if (!pending) onClose();
    }}>
    <header className="delete-recipe-header">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
        <path d="M8 1.75 15 14H1L8 1.75ZM8 6v4m0 1.5v1" strokeLinejoin="round" />
      </svg>
      <h2 className="confirm-dialog-title" id={`${id}-title`}>Remove the {target.title} recipe?</h2>
      <Button aria-label="Close" aria-disabled={pending} onClick={onClose}>
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" aria-hidden="true">
          <path d="m3 3 8 8m0-8-8 8" strokeLinecap="round" />
        </svg>
      </Button>
    </header>
    <p className="confirm-dialog-description" id={`${id}-impact`}>{impact}</p>
    {(notice || blockedReason) && <div ref={feedback} className="delete-recipe-feedback" tabIndex={-1}>
      {notice && notice !== blockedReason && <Alert tone={review ? "warning" : "error"}>{notice}</Alert>}
      {review && <dl>
        <dt>Offered versions</dt><dd>{target.offered_versions?.join(", ") || "None listed"}</dd>
        <dt>Works on</dt><dd>{target.works_on?.join(", ") || "None listed"}</dd>
      </dl>}
      {blockedReason && <Alert tone="error">{blockedReason}</Alert>}
    </div>}
    <footer className="confirm-dialog-actions delete-recipe-actions">
      <Button ref={cancel} aria-disabled={pending} onClick={onClose}>Cancel</Button>
      <Button variant="destructive" aria-disabled={!!blockedReason} pending={pending} pendingLabel="Deleting…"
        onClick={onConfirm}>Delete recipe</Button>
    </footer>
  </ModalDialog>;
}
