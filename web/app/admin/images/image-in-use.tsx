// Renders the observed deletion impact and emits a confirmation for the reviewed image version.
import { Fragment, useId, useLayoutEffect, useRef, useState } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import type { AdminImage } from "../../../data/contract";
import "./image-details.css";
import "./image-in-use.css";

export type ImageDeletionRequest = { imageId: AdminImage["id"]; ifMatch: string };

export type ImageDeletionState = { imageId: AdminImage["id"] } & (
  { kind: "pending" | "refreshing" | "review" } | { kind: "failure"; message: string }
);

type Props = {
  image?: AdminImage;
  state?: ImageDeletionState;
  onClose: () => void;
  onDelete?: (request: ImageDeletionRequest) => void;
};

const orbCount = (count: number) => `${count} ${count === 1 ? "Orb" : "Orbs"}`;

export function ImageInUse({ image, state, onClose, onDelete }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const current = state?.imageId === image?.id ? state : undefined;
  const linked = (image?.linked_orbs ?? 0) > 0;
  const pending = current?.kind === "pending" || current?.kind === "refreshing";
  const canConfirm = !!(onDelete && image?.etag && image.linked_orbs === 0 && !pending);
  const failure = current?.kind === "failure" ? current.message : undefined;
  const reviewKey = JSON.stringify([canConfirm, image?.id, image?.name, image?.etag, current?.kind, failure]);
  const [draft, setDraft] = useState({ key: reviewKey, value: "" });
  // Clear old consent when the reviewed version, eligibility or result changes.
  if (draft.key !== reviewKey) setDraft({ key: reviewKey, value: "" });
  const confirmation = draft.key === reviewKey ? draft.value : "";
  const confirmed = canConfirm && confirmation === image?.name;
  const title = !image ? "Image unavailable" : linked ? "Cannot delete this image" : "Delete image";
  const message = !image ? "This image is no longer available in the current Images list."
    : failure ?? (current?.kind === "refreshing" ? "Refreshing the image and its linked disks…"
      : current?.kind === "review" ? "This image changed. Review the updated impact before confirming."
      : current?.kind === "pending" ? "Deleting image…"
      : !linked && !canConfirm ? "Deletion is unavailable. Close this panel and review the image in the current list."
      : undefined);
  const exitLabel = canConfirm ? "Cancel" : "Close";

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useLayoutEffect(() => {
    (feedback.current ?? close.current)?.focus();
  }, [message, linked, canConfirm]);

  return <dialog ref={dialog} className="image-details image-in-use"
    aria-labelledby={`${id}-title`} aria-describedby={image ? `${id}-image` : undefined}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="image-details-header">
      <div>
        <h2 id={`${id}-title`}>{title}</h2>
        {image && <p id={`${id}-image`}>{image.name}{image.version && ` ${image.version}`}</p>}
      </div>
      <Button className="image-details-dismiss" aria-label="Dismiss image deletion" onClick={onClose}>×</Button>
    </header>
    <div className="image-details-body">
      {message && <div ref={feedback} tabIndex={-1}>
        <Alert tone={failure || !image ? "error" : "info"}>{message}</Alert>
      </div>}
      {image && linked && <>
        <Alert tone="error" className="feedback-alert image-in-use-impact">
          <strong>Image in use</strong>
          <p>{orbCount(image.linked_orbs)} {image.linked_orbs === 1 ? "still has a disk" : "still have disks"} linked to this image.
            Disabling the image does not remove those links.</p>
        </Alert>
        <section aria-labelledby={`${id}-links`}>
          <h3 id={`${id}-links`}>Linked Orbs</h3>
          {image.usage_by_node.length ? <dl>
            {image.usage_by_node.map(({ node, orbs }) => <Fragment key={node.id}>
              <dt>{node.name}</dt><dd>{orbCount(orbs)}</dd>
            </Fragment>)}
          </dl> : <p>Usage by node is unavailable.</p>}
        </section>
        <p className="image-in-use-guidance">Keep this version disabled to prevent new Orbs from using it.
          You can delete the original once no disks reference it.</p>
      </>}
      {canConfirm && image && <form id={`${id}-form`} className="confirm-dialog-form"
        onSubmit={event => {
          event.preventDefault();
          if (confirmed && image.etag) onDelete?.({ imageId: image.id, ifMatch: image.etag });
        }}>
        <p>Deleting this image removes the original. No disks use this version.</p>
        <FormField id={`${id}-name`} label={`Type ${image.name} to confirm`}>
          {control => <input {...control} value={confirmation} autoComplete="off"
            onChange={event => setDraft({ key: reviewKey, value: event.target.value })} />}
        </FormField>
      </form>}
    </div>
    <footer className="image-details-footer">
      <Button ref={close} variant={canConfirm ? "default" : "primary"} onClick={onClose}>{exitLabel}</Button>
      {canConfirm && <Button type="submit" form={`${id}-form`} variant="destructive" disabled={!confirmed}>Delete image</Button>}
    </footer>
  </dialog>;
}
