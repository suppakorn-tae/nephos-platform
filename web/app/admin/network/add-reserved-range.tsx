// Renders the A64 drawer with the network owner's draft and action state.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { useEffect, useId, useRef, type FormEvent } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import type { ReservedRangeCreate } from "../../../data/contract";

type Props = {
  draft: ReservedRangeCreate;
  ready: boolean;
  busy: boolean;
  problem?: string;
  onChange: (draft: ReservedRangeCreate) => void;
  onSubmit: (draft: ReservedRangeCreate) => void;
  onClose: () => void;
  onRetry: () => void;
};

export function AddReservedRange({ draft, ready, busy, problem, onChange, onSubmit, onClose, onRetry }: Props) {
  const id = useId();
  const modal = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const range = useRef<HTMLInputElement>(null);
  const feedback = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const dialog = modal.current;
    dialog?.showModal();
    heading.current?.focus();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    if (busy) return;
    if (problem) feedback.current?.focus();
    else if (ready) range.current?.focus();
  }, [busy, problem, ready]);

  const canSubmit = ready && !busy && !!draft.cidr.trim() && !!draft.label.trim();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSubmit) onSubmit(draft);
  }

  return <ModalDialog ref={modal} className="confirm-dialog network-editor add-reserved-range"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header className="add-reserved-range-header">
      <h2 ref={heading} tabIndex={-1} id={`${id}-title`} className="confirm-dialog-title">Add reserved range</h2>
      <Button className="add-reserved-range-close" aria-label="Close" title="Close" aria-disabled={busy} onClick={onClose}>
        <span aria-hidden="true">×</span>
      </Button>
      <p id={`${id}-description`}>Administration / Add range</p>
    </header>
    <form className="add-reserved-range-form" onSubmit={submit}>
      <div className="add-reserved-range-body">
        {busy && !ready && <p role="status">Checking access…</p>}
        {problem && <div ref={feedback} tabIndex={-1}>
          <Alert tone="error" action={!ready && <Button onClick={onRetry} aria-disabled={busy}>Retry</Button>}>
            {problem}
          </Alert>
        </div>}
        <FormField id={`${id}-range`} label="Range">
          {control => <Input {...control} ref={range} className={`${control.className} add-reserved-range-address`}
            value={draft.cidr} readOnly={!ready || busy} required autoComplete="off" spellCheck={false}
            onChange={event => onChange({ ...draft, cidr: event.target.value })} />}
        </FormField>
        <FormField id={`${id}-label`} label="Label"
          hint="New VPCs cannot use this range. Existing overlapping VPCs are marked as conflicts.">
          {control => <Input {...control} value={draft.label} readOnly={!ready || busy} required
            autoComplete="off" onChange={event => onChange({ ...draft, label: event.target.value })} />}
        </FormField>
      </div>
      <div className="confirm-dialog-actions add-reserved-range-footer">
        <Button onClick={onClose} aria-disabled={busy}>Cancel</Button>
        <Button type="submit" variant="primary" aria-disabled={!canSubmit}
          pending={ready && busy} pendingLabel="Adding…">Add range</Button>
      </div>
    </form>
  </ModalDialog>;
}
