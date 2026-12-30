import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { useEffect, useId, useRef, useState } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import type { ReservedRange } from "../../../data/contract";
import "./remove-reservation.css";

type Props = {
  target?: ReservedRange;
  version?: string;
  remainingReservations: readonly string[];
  busy: boolean;
  review?: boolean;
  problem?: string;
  blockedReason?: string;
  onClose: () => void;
  onRetry: () => void;
  onDelete: () => void;
};

function RemovalForm({ cidr, busy, onClose, onDelete }: {
  cidr: string;
  busy: boolean;
  onClose: () => void;
  onDelete: () => void;
}) {
  const id = useId();
  const [confirmation, setConfirmation] = useState("");
  const confirmed = confirmation === cidr;

  return <form className="confirm-dialog-form" onSubmit={event => {
    event.preventDefault();
    if (confirmed && !busy) onDelete();
  }}>
    <div className="remove-reservation-field">
      <FormField id={id} label={<>Type <code>{cidr}</code> to confirm</>}>
        {props => <Input {...props} autoComplete="off" spellCheck={false} readOnly={busy}
          value={confirmation} onChange={event => setConfirmation(event.target.value)} />}
      </FormField>
    </div>
    <footer className="confirm-dialog-actions remove-reservation-actions">
      <Button onClick={onClose} aria-disabled={busy}>Cancel</Button>
      <Button type="submit" variant="destructive" disabled={!confirmed}
        pending={busy} pendingLabel="Removing…">Remove</Button>
    </footer>
  </form>;
}

export function RemoveReservation({ target, version, remainingReservations, busy, review, problem, blockedReason,
  onClose, onRetry, onDelete }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => element?.close();
  }, []);

  useEffect(() => {
    if (!busy) feedback.current?.focus();
  }, [busy, review, problem, blockedReason]);

  return <ModalDialog ref={dialog} className="confirm-dialog remove-reservation-dialog"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-impact`}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header className="remove-reservation-header">
      <span aria-hidden="true">⚠</span>
      <h2 ref={heading} tabIndex={-1} className="confirm-dialog-title" id={`${id}-title`}>
        {target ? `Remove the ${target.label || target.cidr} reservation?` : "Remove reservation"}
      </h2>
      <Button aria-label="Close" aria-disabled={busy} onClick={onClose}><span aria-hidden="true">×</span></Button>
    </header>
    <div className="remove-reservation-impact" id={`${id}-impact`}>
      <p>The range can be selected for new VPCs if no other reservation or IP pool blocks it.</p>
      {!!remainingReservations.length && <p>Other overlapping reservations · <code>{remainingReservations.join(", ")}</code></p>}
      {!!target?.conflicting_vpcs?.length && <p>Affected VPCs · {target.conflicting_vpcs.map(vpc => vpc.name).join(", ")}. Existing VPCs keep running.</p>}
    </div>
    {busy && !version && <p className="remove-reservation-feedback" role="status">Loading current reservation…</p>}
    {(review && version || problem || blockedReason) &&
      <div ref={feedback} className="remove-reservation-feedback" tabIndex={-1}>
        {review && version && <Alert tone="warning">This reservation changed. Review the current values before trying again.</Alert>}
        {problem && <Alert tone="error">{problem}</Alert>}
        {blockedReason && <Alert tone="warning">{blockedReason}</Alert>}
      </div>}
    {target && version && !blockedReason
      ? <RemovalForm key={JSON.stringify([target.id, target.cidr, version])} cidr={target.cidr} busy={busy}
        onClose={onClose} onDelete={onDelete} />
      : <footer className="confirm-dialog-actions remove-reservation-actions">
        <Button onClick={onClose} aria-disabled={busy}>Cancel</Button>
        {!busy && <Button onClick={onRetry}>Refresh reservation</Button>}
      </footer>}
  </ModalDialog>;
}
