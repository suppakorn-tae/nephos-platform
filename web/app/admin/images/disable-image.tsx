// Renders the A31 disable confirmation from typed owner inputs and emits explicit actions.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import "./disable-image.css";

export type DisableImageTarget = {
  name: string;
  version?: string;
  linkedOrbs?: number;
  storage?: string;
};

type Props = {
  target: DisableImageTarget;
  permitted: boolean;
  pending: boolean;
  review?: boolean;
  failure?: string;
  onCancel: () => void;
  onDisable: () => void;
};

export function DisableImage({ target, permitted, pending, review, failure, onCancel, onDisable }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const title = `Disable ${target.name}${target.version ? ` ${target.version}` : ""}`;
  const canDisable = permitted && !pending;
  const { linkedOrbs, storage } = target;

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    cancel.current?.focus();
    return () => element?.close();
  }, []);

  useLayoutEffect(() => {
    if (!pending && (review || failure || !permitted)) feedback.current?.focus();
  }, [pending, review, failure, permitted]);

  const impact = linkedOrbs == null
    ? "This version will disappear from the image picker."
    : linkedOrbs > 0
      ? `This version will disappear from the image picker. The ${linkedOrbs} ${linkedOrbs === 1 ? "Orb" : "Orbs"} using it will keep running.`
      : "This version will disappear from the image picker. No Orbs use it yet.";
  const storageNote = storage
    ? `The original stays on ${storage}. You can enable it again without downloading another copy.`
    : "You can enable it again without downloading another copy.";

  return <ModalDialog ref={dialog} role="alertdialog" aria-modal="true" className="confirm-dialog disable-image-dialog"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-impact`}
    onCancel={event => {
      event.preventDefault();
      if (!pending) onCancel();
    }}>
    <header className="disable-image-header">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
        <path d="M8 1.75 15 14H1L8 1.75ZM8 6v4m0 1.5v1" strokeLinejoin="round" />
      </svg>
      <h2 className="confirm-dialog-title" id={`${id}-title`}>{title}?</h2>
      <Button aria-label="Close" aria-disabled={pending} onClick={onCancel}>
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" aria-hidden="true">
          <path d="m3 3 8 8m0-8-8 8" strokeLinecap="round" />
        </svg>
      </Button>
    </header>
    <div className="confirm-dialog-description disable-image-impact" id={`${id}-impact`}>
      <p>{impact}</p>
      <p>{storageNote}</p>
    </div>
    {(review || failure || !permitted) && <div ref={feedback} className="disable-image-feedback" tabIndex={-1}>
      {review && <Alert tone="warning">
        <p>This image changed since you opened this dialog. Review the updated impact, then disable it again to retry.</p>
      </Alert>}
      {!permitted && <Alert tone="error">
        <p>Only administrators can disable images.</p>
      </Alert>}
      {failure && <Alert tone="error"><p>{failure}</p></Alert>}
    </div>}
    <footer className="confirm-dialog-actions disable-image-actions">
      <Button ref={cancel} aria-disabled={pending} onClick={onCancel}>Cancel</Button>
      {permitted && <Button variant="primary" aria-disabled={!canDisable} pending={pending}
        pendingLabel="Disabling…" onClick={onDisable}>Disable image</Button>}
    </footer>
  </ModalDialog>;
}
