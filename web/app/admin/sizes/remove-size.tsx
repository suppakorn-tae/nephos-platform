// A59 presents the owner's removal decision and emits explicit actions.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import type { Size } from "../../../data/contract";
import "./remove-size.css";

type ReviewSize = Pick<Size, "full_name" | "millivcpu" | "ram_mib" | "workload_count">;
type Props = {
  target: ReviewSize;
  impact: string;
  pending: boolean;
  blockedReason?: string;
  failure?: string;
  previous?: ReviewSize;
  onClose: () => void;
  onConfirm: () => void;
};

export function RemoveSize({ target, impact, pending, blockedReason, failure, previous, onClose, onConfirm }: Props) {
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
  }, [pending, blockedReason, failure, previous]);

  return <ModalDialog ref={dialog} className="confirm-dialog remove-size-dialog" role="alertdialog"
    aria-labelledby="remove-size-title" aria-describedby="remove-size-impact"
    onCancel={event => {
      event.preventDefault();
      if (!pending) onClose();
    }}>
    <header className="remove-size-header">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
        <path d="M8 1.75 15 14H1L8 1.75ZM8 6v4m0 1.5v1" strokeLinejoin="round" />
      </svg>
      <h2 className="confirm-dialog-title" id="remove-size-title">Remove {target.full_name} from the picker?</h2>
      <Button aria-label="Close" aria-disabled={pending} onClick={onClose}>
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" aria-hidden="true">
          <path d="m3 3 8 8m0-8-8 8" strokeLinecap="round" />
        </svg>
      </Button>
    </header>
    <p className="confirm-dialog-description" id="remove-size-impact">{impact}</p>
    {(blockedReason || failure || previous) && <div ref={feedback} className="remove-size-feedback" tabIndex={-1}>
      {previous && <>
        <Alert>This size changed. Review the latest values before trying again.</Alert>
        <dl>
          <dt>Previously reviewed</dt><dd>{previous.full_name} · {previous.millivcpu / 1000} vCPU · {previous.ram_mib} MiB RAM · {previous.workload_count ?? "Unknown"} Orbs using it</dd>
          <dt>Latest saved values</dt><dd>{target.full_name} · {target.millivcpu / 1000} vCPU · {target.ram_mib} MiB RAM · {target.workload_count ?? "Unknown"} Orbs using it</dd>
        </dl>
      </>}
      {(failure || blockedReason) && <Alert tone="error">{failure || blockedReason}</Alert>}
    </div>}
    <footer className="confirm-dialog-actions remove-size-actions">
      <Button ref={cancel} aria-disabled={pending} onClick={onClose}>Cancel</Button>
      <Button variant="destructive" disabled={!!blockedReason} pending={pending} pendingLabel="Deleting…"
        onClick={onConfirm}>Delete size</Button>
    </footer>
  </ModalDialog>;
}
