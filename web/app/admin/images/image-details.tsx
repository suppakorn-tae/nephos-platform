// Renders the read-only A24 drawer for the image selected in the catalog.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { useEffect, useId, useRef } from "react";
import type { AdminImage, CatalogRelease } from "../../../data/contract";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import "./image-details.css";

type Details = {
  title: string;
  status: string;
  downloadSize: string;
  release?: CatalogRelease;
  image?: AdminImage;
  sourceHost?: string;
  checksumStatus: string;
};

type ImageDetailsProps = {
  details?: Details;
  copyFeedback?: "copied" | "failed";
  onViewSource?: () => void;
  onCopySha256?: () => void;
  onClose: () => void;
};

const supportDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

export function ImageDetails({ details, copyFeedback, onViewSource, onCopySha256, onClose }: ImageDetailsProps) {
  const drawer = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const dialog = drawer.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const { release, image } = details ?? {};
  const original = image?.location === "nas" ? "Shared image library" : image?.node?.name;
  const supportTimestamp = Date.parse(release?.eol_at ?? "");
  const endOfSupport = Number.isFinite(supportTimestamp) ? supportDate.format(supportTimestamp) : undefined;

  return <ModalDialog ref={drawer} className="image-details" aria-labelledby={titleId} aria-describedby={descriptionId}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="image-details-header">
      <div>
        <h2 id={titleId}>{details?.title ?? "Image unavailable"}</h2>
        <p id={descriptionId}>Image details</p>
      </div>
      <Button className="image-details-dismiss" aria-label="Close" title="Close" onClick={onClose}>×</Button>
    </header>
    <div className="image-details-body">
      {details ? <>
        <dl>
          <dt>Status</dt><dd>{details.status}</dd>
          <dt>Architecture</dt><dd>{release?.architecture ?? "Unavailable"}</dd>
          <dt>Download size</dt><dd>{details.downloadSize}</dd>
          <dt>Cloud-init</dt><dd>{release ? (release.cloud_init ? "Supported" : "Not supported") : "Unavailable"}</dd>
          <dt>Default user</dt><dd>{image?.default_user || "Unavailable"}</dd>
          <dt>Release</dt><dd>{image?.version || release?.version || "Unavailable"}</dd>
        </dl>
        <section>
          <h3>Storage</h3>
          <dl>
            <dt>Original</dt><dd>{image ? (original ?? "Unknown location") : "Not downloaded"}
              {image && !image.original_available && " (unavailable)"}</dd>
            <dt>Cached on</dt><dd>{image?.cached_on?.map(node => node.name).join(", ") || "—"}</dd>
            <dt>Orbs using it</dt><dd>{image?.linked_orbs ?? 0}</dd>
          </dl>
        </section>
        <section>
          <h3>Source and integrity</h3>
          <dl>
            <dt>Source</dt><dd>{details.sourceHost ?? "Unavailable"}</dd>
            <dt>SHA-256</dt><dd>{details.checksumStatus}</dd>
            <dt>End of support</dt><dd>{endOfSupport ?? (details.sourceHost ? "See publisher lifecycle" : "Unavailable")}</dd>
          </dl>
          {(onViewSource || onCopySha256) && <div className="image-details-actions">
            {onViewSource && <Button className="image-details-link" onClick={onViewSource}>View source</Button>}
            {onCopySha256 && <Button className="image-details-link" onClick={onCopySha256}>Copy SHA-256</Button>}
          </div>}
          {copyFeedback === "copied" && <p role="status">SHA-256 copied.</p>}
          {copyFeedback === "failed" && <Alert tone="error">Could not copy SHA-256. Check clipboard access and try again.</Alert>}
        </section>
        {image && <Alert className="image-details-note">
          <strong>Original and cached copies</strong>
          <p>Cached copies are removed when no linked disks use them.
            {original && image.original_available && <> Original location: {original}.</>}</p>
        </Alert>}
      </> : <Alert tone="error">This image is no longer available in the current Images list.</Alert>}
    </div>
    <footer className="image-details-footer">
      <Button variant="primary" onClick={onClose}>Done</Button>
    </footer>
  </ModalDialog>;
}
