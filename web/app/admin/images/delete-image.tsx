// Renders the A33 confirmation for an observed image with no linked disks.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import type { AdminImage } from "../../../data/contract";
import "./delete-image.css";

export type ImageDeletionRequest = { imageId: AdminImage["id"]; ifMatch: string };

export type ImageDeletionState = { imageId: AdminImage["id"] } & (
  { kind: "pending" | "refreshing" | "review" } | { kind: "failure"; message: string }
);

export type ImageDeletionProps = {
  state?: ImageDeletionState;
  onClose: () => void;
  onDelete?: (request: ImageDeletionRequest) => void;
  canRedownload?: boolean;
  displayName?: string;
};

export function DeleteImage({ image, state, onClose, onDelete, canRedownload, displayName }: ImageDeletionProps & { image: AdminImage }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const current = state?.imageId === image.id ? state : undefined;
  const pending = current?.kind === "pending" || current?.kind === "refreshing";
  const canConfirm = !!(onDelete && image.etag && image.name && image.linked_orbs === 0 && !pending);
  const location = image.location === "nas" ? "the shared image library" : image.node?.name;
  const size = `${Math.round(image.size_bytes / 1048576)} MiB`;
  const removal = !image.original_available ? "This removes the image from the library. The original is unavailable."
    : location ? `This removes the ${size} original from ${location}.`
    : `This removes the ${size} original. Its storage location is unavailable.`;
  const title = `Delete ${displayName ?? image.name}${image.version ? ` ${image.version}` : ""}?`;
  const message = current?.kind === "failure" ? current.message
    : current?.kind === "refreshing" ? "Refreshing the image and its linked disks…"
    : current?.kind === "review" ? "This image changed. Review the updated impact before confirming."
    : current?.kind === "pending" ? "Deleting image…"
    : !canConfirm ? "Deletion is unavailable. Close this dialog and review the image in the current list."
    : undefined;
  const tone = current?.kind === "failure" || (!canConfirm && !pending) ? "error" : "info";

  const reviewKey = JSON.stringify([image.id, image.etag, image.name, title, removal, canRedownload, canConfirm, current?.kind, message]);
  const [draft, setDraft] = useState({ key: reviewKey, value: "" });
  // Consent belongs to the impact and version currently on screen.
  if (draft.key !== reviewKey) setDraft({ key: reviewKey, value: "" });
  const confirmation = draft.key === reviewKey ? draft.value : "";
  const confirmed = canConfirm && confirmation === image.name;

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useLayoutEffect(() => {
    (feedback.current ?? cancel.current)?.focus();
  }, [message]);

  return <ModalDialog ref={dialog} className="confirm-dialog delete-image-dialog"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-impact`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
        <path d="M8 1.75 15 14H1L8 1.75ZM8 6v4m0 1.5v1" strokeLinejoin="round" />
      </svg>
      <h2 className="confirm-dialog-title" id={`${id}-title`}>{title}</h2>
      <Button className="delete-image-dismiss" aria-label="Close" onClick={onClose}>×</Button>
    </header>
    <form className="confirm-dialog-form" onSubmit={event => {
      event.preventDefault();
      if (confirmed && image.etag) onDelete?.({ imageId: image.id, ifMatch: image.etag });
    }}>
      <div className="delete-image-body">
        <p className="confirm-dialog-description" id={`${id}-impact`}>
          {removal} {image.linked_orbs === 0 && "No disks use this version."}
          {canRedownload && " You can download it again from the catalog."}
        </p>
        {message && <div ref={feedback} tabIndex={-1}><Alert tone={tone}>{message}</Alert></div>}
        {canConfirm && <FormField id={`${id}-name`} label={`Type ${image.name} to confirm`}>
          {control => <Input {...control} value={confirmation} placeholder="Enter the image name"
            autoComplete="off" autoCapitalize="none" spellCheck={false}
            onChange={event => setDraft({ key: reviewKey, value: event.target.value })} />}
        </FormField>}
      </div>
      <footer className="confirm-dialog-actions">
        <Button ref={cancel} onClick={onClose}>Cancel</Button>
        {canConfirm && <Button type="submit" variant="destructive" disabled={!confirmed}>Delete image</Button>}
      </footer>
    </form>
  </ModalDialog>;
}
