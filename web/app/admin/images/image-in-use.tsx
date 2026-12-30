// Routes the selected image to the observed in-use or delete confirmation state.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Fragment, useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { DeleteImage, type ImageDeletionProps } from "./delete-image";
import type { AdminImage } from "../../../data/contract";
import "./image-details.css";
import "./image-in-use.css";

export type { ImageDeletionRequest, ImageDeletionState } from "./delete-image";

type Props = ImageDeletionProps & { image?: AdminImage };

export function ImageInUse({ image, ...props }: Props) {
  if (image?.linked_orbs === 0) return <DeleteImage image={image} {...props} />;
  return <LinkedImage image={image} state={props.state} onClose={props.onClose} />;
}

const orbCount = (count: number) => `${count} ${count === 1 ? "Orb" : "Orbs"}`;

function LinkedImage({ image, state, onClose }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const current = state?.imageId === image?.id ? state : undefined;
  const failure = current?.kind === "failure" ? current.message : undefined;
  const title = image ? "Cannot delete this image" : "Image unavailable";
  const message = !image ? "This image is no longer available in the current Images list."
    : failure ?? (current?.kind === "refreshing" ? "Refreshing the image and its linked disks…"
      : current?.kind === "review" ? "This image changed. Review the updated impact before confirming."
      : current?.kind === "pending" ? "Deleting image…"
      : undefined);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useLayoutEffect(() => {
    (feedback.current ?? close.current)?.focus();
  }, [message]);

  return <ModalDialog ref={dialog} className="image-details image-in-use"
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
      {image && <>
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
    </div>
    <footer className="image-details-footer">
      <Button ref={close} variant="primary" onClick={onClose}>Close</Button>
    </footer>
  </ModalDialog>;
}
