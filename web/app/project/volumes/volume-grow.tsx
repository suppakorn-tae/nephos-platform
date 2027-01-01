// S5 previews growth from the owner's current volume and draft and emits a growVolume intent.
"use client";

import { Minus, Plus, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { ErrorState } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import type { VolumeRead, VolumeScope } from "./volume-details";
import "./volume-grow.css";

// GrowRequest is not present in the generated dashboard bindings yet.
export type GrowVolumeIntent = VolumeScope & { ifMatch: string; body: { size_gib: number } };
export type VolumeGrowFailure = { instruction: string; requestId?: string } & (
  | { kind: "rejected" }
  | { kind: "stale"; onRefreshAndReview: (target: VolumeScope) => void }
);

type Props = {
  target: VolumeScope;
  volume: Pick<VolumeRead, "name" | "size_gib" | "attachment" | "attached_to" | "etag">;
  draft: string;
  canGrow: boolean;
  pending?: boolean;
  failure?: VolumeGrowFailure;
  onDraftChange: (draft: string) => void;
  // The owner rechecks access, supplies the Idempotency-Key and tracks the accepted operation by ID.
  onSubmit: (intent: GrowVolumeIntent) => void;
  onClose: () => void;
};

export function VolumeGrow({ target, volume, draft, canGrow, pending = false, failure,
  onDraftChange, onSubmit, onClose }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const refresh = useRef<HTMLButtonElement>(null);
  const current = volume.size_gib;
  const proposed = /^[0-9]+$/.test(draft.trim()) ? Number(draft) : NaN;
  const whole = Number.isSafeInteger(proposed);
  const growth = whole && proposed > current ? proposed - current : 0;
  const nextSize = growth ? proposed : current;
  const etag = volume.etag && /^"[^"\s]*"$/.test(volume.etag) ? volume.etag : undefined;
  const editable = canGrow && !pending;
  const stale = failure?.kind === "stale";
  const canSubmit = editable && !stale && Boolean(etag) && growth > 0;
  const attachedOrb = volume.attachment === "in_use" ? volume.attached_to?.name : undefined;

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    field.current?.focus();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  const failureKind = failure?.kind;
  useLayoutEffect(() => {
    if (failureKind) (refresh.current ?? feedback.current)?.focus();
    else field.current?.focus();
  }, [failureKind, canGrow]);

  return <ModalDialog ref={dialog} className="confirm-dialog volume-grow-dialog"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-guidance`}
    onCancel={event => {
      event.preventDefault();
      if (!pending) onClose();
    }}>
    <header className="volume-grow-header">
      <h2 id={`${id}-title`} className="confirm-dialog-title">Grow {volume.name}</h2>
      <Button className="volume-grow-close" aria-label="Close grow volume" aria-disabled={pending} onClick={onClose}>
        <X size={14} aria-hidden="true" />
      </Button>
    </header>
    <form onSubmit={event => {
      event.preventDefault();
      if (canSubmit && etag) onSubmit({ ...target, ifMatch: etag, body: { size_gib: proposed } });
    }}>
      <div className="volume-grow-body">
        {failure && <div ref={feedback} tabIndex={-1}>
          <ErrorState title="Couldn’t grow volume" instruction={failure.instruction} requestId={failure.requestId}
            action={failure.kind === "stale" && canGrow && <Button ref={refresh} aria-disabled={pending}
              onClick={() => failure.onRefreshAndReview(target)}>Refresh and review</Button>} />
        </div>}
        {!canGrow && <p role="status">You need permission to grow this volume.</p>}
        {canGrow && !etag && !stale && <p role="status">Refresh volume details to review the current size before growing.</p>}
        <FormField id={`${id}-size`} label="New size" hint={`Now ${current} GiB. Volumes never shrink.`}
          messages={draft !== "" && (!whole || proposed < current) ? [`Enter a whole number greater than ${current} GiB.`] : undefined}>
          {control => <div className="volume-grow-size">
            <div className="volume-grow-field">
              <Input {...control} ref={field} inputMode="numeric" value={draft} readOnly={!editable}
                onChange={event => onDraftChange(event.target.value)} />
              <span aria-hidden="true">GiB</span>
            </div>
            <Button aria-label="Decrease size by 1 GiB" aria-disabled={!editable || growth <= 1}
              onClick={() => onDraftChange(String(nextSize - 1))}><Minus size={14} aria-hidden="true" /></Button>
            <Button aria-label="Increase size by 1 GiB" aria-disabled={!editable || nextSize >= Number.MAX_SAFE_INTEGER}
              onClick={() => onDraftChange(String(nextSize + 1))}><Plus size={14} aria-hidden="true" /></Button>
          </div>}
        </FormField>
        <div className="volume-grow-capacity">
          <div className="volume-grow-bar" aria-hidden="true">
            <span style={{ width: `${current / nextSize * 100}%` }} />
            {growth > 0 && <span />}
          </div>
          <div className="volume-grow-labels">
            <strong>{current} GiB current</strong>
            <strong>+{growth} GiB<span className="visually-hidden"> of irreversible growth</span></strong>
          </div>
        </div>
        <p id={`${id}-guidance`} className="form-field-hint volume-grow-guidance">
          {attachedOrb
            ? <>After growth completes, {attachedOrb} sees the new disk size. Grow the file system inside the Orb to use the added space.</>
            : "After attaching the grown volume, grow its file system to use the added space."}
        </p>
      </div>
      <footer className="confirm-dialog-actions volume-grow-footer">
        <Button aria-disabled={pending} onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" aria-disabled={!canSubmit} pending={pending} pendingLabel="Submitting…">
          {growth > 0 ? `Grow to ${proposed} GiB` : "Grow volume"}
        </Button>
      </footer>
    </form>
  </ModalDialog>;
}
