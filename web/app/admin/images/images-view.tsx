// Renders the Images catalog and its available entry actions.
import { Checkbox } from "../../../components/ui/checkbox.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { Switch } from "../../../components/ui/switch.tsx";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Alert } from "../../../components/feedback/alert";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import { joinImages, type Row, type useImages } from "./use-images";
import { CatalogOffline } from "./catalog-offline";
import { DisableImage } from "./disable-image";
import { EnableImage, names } from "./enable-image";
import { ImportImage, type ImportImageProps } from "./import-image";
import { ImageDetails } from "./image-details";
import { ImageInUse, type ImageDeletionRequest, type ImageDeletionState } from "./image-in-use";
import { UploadImage, type UploadImageProps, type UploadMetadata } from "./upload-image";
import type { AdminImage, Operation } from "../../../data/contract";
import "./images.css";

export const size = (bytes: number) => `${Math.round(bytes / 1048576)} MiB`;

type DetailSelection = ({ imageId: string } | { releaseId: string }) & {
  copyFeedback?: "copied" | "failed";
};

function sourceUrl(value?: string) {
  if (!value || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) return url;
}

function rowStatus({ release, image }: Row, operation?: Operation) {
  if (operation?.state === "queued") return { label: "Queued", progress: operation.progress_pct };
  if (operation?.state === "running") return { label: "Downloading", progress: operation.progress_pct };
  if (operation?.state === "failed" || operation?.state === "cancelled") {
    return { label: `Download ${operation.state}` };
  }
  if (!image) return { label: release?.retired ? "Retired" : "Available" };
  const { state, progress_pct } = image;
  if (!image.release_id && state === "ready" && !image.enabled) return { label: "Disabled" };
  return {
    label: state[0].toUpperCase() + state.slice(1),
    progress: state === "copying" || state === "uploading" ? progress_pct : undefined,
  };
}

export function ImagesView({ owner, upload, urlImport, imageDeletion, imageActions }: {
  owner: ReturnType<typeof useImages>;
  imageActions?: (image: AdminImage) => ReactNode;
  imageDeletion?: { state?: ImageDeletionState; onDelete?: (request: ImageDeletionRequest) => void };
  urlImport?: ImportImageProps & { onOpen: () => void; completedImage?: string };
  upload?: Omit<UploadImageProps, "onUpload"> & {
    onOpen: () => void;
    onUpload: (metadata: UploadMetadata, file: File) => Promise<boolean>;
  };
}) {
  const [filter, setFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [details, setDetails] = useState<DetailSelection | null>(null);
  const [deletionId, setDeletionId] = useState<string>();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [reviewImageId, setReviewImageId] = useState<string>();
  const reviewTrigger = useRef<HTMLButtonElement>(null);
  const importTrigger = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const detailTrigger = useRef<HTMLButtonElement>(null);
  const uploadTrigger = useRef<HTMLButtonElement>(null);
  const disableTrigger = useRef<HTMLButtonElement>(null);
  const deletionTrigger = useRef<HTMLButtonElement>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const firstImage = owner.images.length === 0;
  const rows = joinImages(owner.releases ?? [], owner.images).map(row => {
    const { release, image } = row;
    const name = image?.name || (release && (names[release.family] || release.family)) || "Image";
    const version = image?.version || release?.version || "—";
    const key = image ? `image:${image.id}` : `release:${release?.id}`;
    const title = version === "—" ? name : `${name} ${version}`;
    return { ...row, key, name, version, title, status: rowStatus(row, release && owner.operations[release.id]) };
  });
  const statuses = [...new Set(rows.map(row => row.status.label))];
  const activeStatus = statuses.includes(statusFilter) ? statusFilter : "";
  const search = filter.trim().toLowerCase();
  const filtered = rows.filter(({ release, image, name, version, status }) =>
    (!activeStatus || status.label === activeStatus) &&
    [name, version, release?.family, image?.family].some(value => value?.toLowerCase().includes(search)));
  const current = Math.min(page, Math.max(1, Math.ceil(filtered.length / perPage)));
  const detailRow = !details || owner.deniedRead ? undefined : rows.find(({ release, image }) =>
    "imageId" in details ? image?.id === details.imageId
      : (release?.id ?? image?.release_id) === details.releaseId);
  const source = sourceUrl(detailRow?.release?.source_url);
  const installedSha = detailRow?.image?.sha256;
  const catalogSha = detailRow?.release?.sha256;
  const checksum = installedSha || catalogSha;
  const verified = detailRow?.image?.state === "ready" && installedSha && installedSha === catalogSha;
  const canOpenUpload = !!upload && upload.canCreateImage && upload.canUploadImageFile;

  const canOpenImport = !!urlImport?.permitted && !owner.deniedRead;
  const importedImage = owner.images.find(image => image.id === urlImport?.completedImage);
  const deletionImage = owner.deniedRead ? undefined : owner.images.find(image => image.id === deletionId);

  const deletionRelease = deletionImage?.release_id
    ? owner.releases?.find(release => release.id === deletionImage.release_id)
    : undefined;

  useEffect(() => {
    if (!reviewImageId) return;
    (reviewTrigger.current ?? heading.current)?.focus();
    setReviewImageId(undefined);
  }, [reviewImageId]);

  function reviewImportedImage(image: AdminImage) {
    setFilter("");
    setStatusFilter("");
    setPage(Math.floor(rows.findIndex(row => row.image?.id === image.id) / perPage) + 1);
    setImportOpen(false);
    urlImport?.onClose();
    setReviewImageId(image.id);
  }

  function closeDeletion() {
    setDeletionId(undefined);
    requestAnimationFrame(() => {
      const target = deletionTrigger.current;
      if (target?.isConnected && !target.disabled) target.focus();
      else (refreshButton.current ?? heading.current)?.focus();
    });
  }

  function closeImport() {
    setImportOpen(false);
    urlImport?.onClose();
    requestAnimationFrame(() => {
      (importTrigger.current?.disabled ? heading.current : importTrigger.current)?.focus();
    });
  }

  function closeDrawer() {
    const target = details ? detailTrigger.current : trigger.current;
    if (owner.enableDraft) owner.closeEnable();
    setDetails(null);
    requestAnimationFrame(() => {
      if (target?.isConnected && !target.disabled) target.focus();
      else (refreshButton.current ?? heading.current)?.focus();
    });
  }

  async function copySha256() {
    if (!checksum || owner.deniedRead) return;
    let copyFeedback: DetailSelection["copyFeedback"] = "copied";
    try {
      await navigator.clipboard.writeText(checksum);
    } catch {
      copyFeedback = "failed";
    }
    setDetails(current => current && current === details ? { ...current, copyFeedback } : current);
  }

  function closeUpload() {
    setUploadOpen(false);
    upload?.onClose();
    requestAnimationFrame(() => {
      (uploadTrigger.current?.disabled ? heading.current : uploadTrigger.current)?.focus();
    });
  }

  // Cancel and Escape return focus to the row control without submitting a disable.
  function closeDisableDialog() {
    owner.closeDisable();
    requestAnimationFrame(() => {
      const target = disableTrigger.current;
      if (target?.isConnected && !target.disabled) target.focus();
      else (refreshButton.current ?? heading.current)?.focus();
    });
  }

  return <RouteShell scope="public" className="images-main">
    <nav aria-label="Breadcrumb"><a href="/admin/overview/">Cluster</a> <span aria-hidden="true">›</span> Images</nav>
    <div className="images-heading">
      <h1 ref={heading} tabIndex={-1}>Images</h1>
      <div className="images-source-actions">
        <Button ref={importTrigger} disabled={!canOpenImport} aria-haspopup={canOpenImport ? "dialog" : undefined}
          aria-describedby={canOpenImport ? undefined : "images-source-unavailable"} onClick={() => {
            if (!canOpenImport) return;
            urlImport.onOpen();
            setImportOpen(true);
          }}>Import URL</Button>
        <Button ref={uploadTrigger} disabled={!canOpenUpload} aria-haspopup={canOpenUpload ? "dialog" : undefined}
          aria-describedby={canOpenUpload ? undefined : "images-source-unavailable"}
          onClick={() => {
            if (!canOpenUpload) return;
            upload.onOpen();
            setUploadOpen(true);
          }}>Upload image</Button>
      </div>
    </div>
    <p>Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running.</p>
    {(!canOpenImport || !canOpenUpload) && <p id="images-source-unavailable" className="images-unavailable">
      {(!canOpenImport && !canOpenUpload) ? "Import and upload require administrator permission."
        : canOpenImport ? "Upload requires administrator permission." : "URL import requires administrator permission."}
    </p>}
    {owner.loading && !owner.releases && <p role="status">Loading images…</p>}
    {owner.error && <Alert tone="error">
      <p>{owner.releases ? `Could not reload images: ${owner.error}. Showing the last verified list.` : owner.error}</p>
      {!owner.deniedRead && <Button onClick={() => {
        heading.current?.focus();
        void owner.load();
      }}>Retry loading images</Button>}
    </Alert>}
    {owner.releases && <>
      {owner.notice.refresh && !owner.deniedRead && <CatalogOffline
        releases={owner.releases}
        installedImagesAvailable={owner.images.some(image => image.state === "ready" && image.original_available)}
        refreshDenied={owner.deniedRefresh}
        refreshPending={owner.loading || !!owner.busy.refresh}
        onRetry={() => {
          // The owner clears the failure while retrying. Keep focus on the persistent control.
          refreshButton.current?.focus();
          void owner.refresh();
        }} />}
      <section className="images-panel" aria-labelledby="images-title">
        <header>
          <h2 id="images-title">Images <span>({rows.length})</span></h2>
          <Button ref={refreshButton} onClick={() => void owner.refresh()} pending={owner.busy.refresh}
            aria-disabled={owner.deniedRefresh || owner.loading}>Refresh catalog</Button>
        </header>
        <div className="images-tools">
          <Input aria-label="Filter images" placeholder="Filter images" value={filter}
            onChange={event => { setFilter(event.target.value); setPage(1); }} />
          <Select aria-label="Filter by status" value={activeStatus}
            onValueChange={next => { setStatusFilter(next); setPage(1); }}>
            <SelectItem value="">Status</SelectItem>
            {statuses.map(status => <SelectItem key={status} value={status}>{status}</SelectItem>)}
          </Select>
        </div>
        <table aria-label="Image catalog">
          <thead><tr>{["Image", "Version", "Size", "Cached on", "Orbs", "Status", "Enabled"].map(label =>
            <th key={label} scope="col">{label}</th>)}
            {imageActions && <th scope="col" className="images-row-actions"><span className="visually-hidden">Actions</span></th>}
          </tr></thead>
          <tbody>{filtered.slice((current - 1) * perPage, current * perPage).map(({ release, image, key, name, version, title, status }) => {
            const id = image?.id ?? release!.id;
            const intended = image && owner.draft[image.id];
            const tone = status.label === "Ready" ? "success" : /failed/i.test(status.label) ? "error"
              : ["Available", "Retired", "Disabled"].includes(status.label) ? "neutral" : "warning";
            const customImage = image && !image.release_id;
            const customUpdateDisabled = owner.deniedRead || owner.loading || !!owner.error || !image?.etag
              || image.state !== "ready" || !image.original_available;

            return <tr key={key}>
              <th scope="row" data-label="Image">
                <Button ref={reviewImageId && reviewImageId === image?.id ? reviewTrigger
                  : key === detailRow?.key ? detailTrigger : undefined}
                  className="image-details-link" aria-label={title} aria-haspopup="dialog"
                  onClick={() => setDetails(image ? { imageId: image.id } : { releaseId: release!.id })}>
                  {name}
                </Button>
              </th>
              <td data-label="Version">{version}</td>
              <td data-label="Size">{size(image?.size_bytes ?? release!.size_bytes)}</td>
              <td data-label="Cached on">{image?.cached_on?.map(node => node.name).join(", ") || "—"}</td>
              <td data-label="Orbs">{image?.linked_orbs ?? 0}</td>
              <td data-label="Status"><StatusBadge variant={tone}>
                {status.label}{status.progress == null ? "" : ` ${status.progress}%`}
              </StatusBadge></td>
              <td data-label="Enabled" className={customImage ? "images-custom-enabled" : undefined}>
                {image ? <>
                  {customImage ? <Switch aria-label={`Enabled ${title}`} checked={image.enabled}
                    disabled={customUpdateDisabled} aria-disabled={owner.busy[id] || undefined}
                    onCheckedChange={next => {
                      if (!customUpdateDisabled && !owner.busy[id]) void owner.toggle(image, next);
                    }} /> : <Label><Checkbox aria-label={`Enabled ${name} ${image.version ?? ""}`}
                    checked={intended ?? image.enabled} disabled={!image.etag || owner.busy[id]}
                    onCheckedChange={next => void owner.toggle(image, next === true)} /> Enabled</Label>}
                  {intended !== undefined && <Button onClick={() => void owner.toggle(image, intended)}
                    disabled={!image.etag || owner.busy[id] || (customImage && customUpdateDisabled)}>Save intended setting</Button>}
                  {!image.etag && <small>Version unavailable. Refresh before editing.</small>}
                  {customImage && image.state === "ready" && image.original_available === false &&
                    <small>The original image is unavailable.</small>}
                  {!imageActions && image.enabled && image.etag && intended === undefined && <Button
                    aria-haspopup="dialog" aria-label={`Disable ${name} ${image.version ?? ""}`.trim()}
                    disabled={owner.busy[id]}
                    onClick={event => { disableTrigger.current = event.currentTarget; owner.openDisable(image.id); }}>
                    Disable
                  </Button>}
                  {!imageActions && (image.linked_orbs > 0 || !image.enabled) && !owner.deniedRead && <Button aria-haspopup="dialog"
                    aria-label={`Delete ${title}`} onClick={event => {
                      deletionTrigger.current = event.currentTarget;
                      setDeletionId(image.id);
                    }}>Delete</Button>}
                </> : release && !owner.deniedEnable && <Button aria-haspopup="dialog"
                  onClick={event => { trigger.current = event.currentTarget; void owner.openEnable(release.id); }}
                  disabled={owner.busy[id] || release.retired}>
                  {owner.notice[id] && !owner.busy[id] ? "Retry enable" : "Enable"}
                </Button>}
                {owner.notice[id] && <small role="status">{owner.notice[id]}</small>}
              </td>
              {imageActions && <td className="images-row-actions" data-label="Actions">
                {image && !owner.deniedRead && imageActions(image)}
              </td>}
            </tr>;
          })}</tbody>
        </table>
        {!filtered.length && <p className="images-empty">{rows.length ? "No images match these filters." : "No images in the catalog."}</p>}
        <footer>
          <Label>Rows per page <Select value={perPage} onValueChange={next => { setPerPage(Number(next)); setPage(1); }}>
            {[10, 25, 50, 100].map(count => <SelectItem key={count} value={count}>{count}</SelectItem>)}
          </Select></Label>
          <span aria-live="polite">{filtered.length ? (current - 1) * perPage + 1 : 0}–{Math.min(current * perPage, filtered.length)} of {filtered.length}</span>
          <Button disabled={current === 1} onClick={() => setPage(current - 1)}>Previous</Button>
          <Button disabled={current * perPage >= filtered.length} onClick={() => setPage(current + 1)}>Next</Button>
        </footer>
      </section>
      {firstImage
        ? <p>No images downloaded yet. Enable a version or import your own image.</p>
        : <p>The catalog refreshes daily. A node drops its cached copy when its last linked disk is removed.</p>}
    </>}
    {owner.enableDraft && <EnableImage
      release={owner.enableRelease}
      sourceHost={sourceUrl(owner.enableRelease?.source_url)?.hostname}
      defaultUser={owner.enableRelease?.default_user}
      destinations={owner.enableDraft.destinations}
      destination={owner.enableDraft.destination}
      permitted={!owner.deniedRead && !owner.deniedEnable}
      pending={owner.enableDraft.pending}
      error={owner.enableDraft.error}
      onDestinationChange={owner.changeEnableDestination}
      onEnable={async () => { if (await owner.submitEnable()) closeDrawer(); }}
      onClose={closeDrawer} />}
    {details && <ImageDetails onClose={closeDrawer} copyFeedback={detailRow ? details.copyFeedback : undefined}
      details={detailRow && {
        title: detailRow.title,
        status: detailRow.status.progress == null ? detailRow.status.label
          : `${detailRow.status.label} ${detailRow.status.progress}%`,
        downloadSize: size(detailRow.release?.size_bytes ?? detailRow.image!.size_bytes),
        release: detailRow.release,
        image: detailRow.image,
        sourceHost: source?.hostname,
        checksumStatus: verified ? "Verified at download" : installedSha ? "Recorded checksum"
          : catalogSha ? "Catalog checksum" : "Unavailable",
      }}
      onViewSource={source ? () => { window.open(source.href, "_blank", "noopener,noreferrer"); } : undefined}
      onCopySha256={checksum ? copySha256 : undefined} />}
    {deletionId && <ImageInUse image={deletionImage} state={imageDeletion?.state} onClose={closeDeletion}
      displayName={deletionRelease && names[deletionRelease.family]}
      canRedownload={!!deletionRelease && !deletionRelease.retired}
      onDelete={owner.loading || owner.error ? undefined : imageDeletion?.onDelete} />}
    {urlImport && importOpen && <ImportImage {...urlImport} permitted={canOpenImport}
      onClose={closeImport} onReview={importedImage && canOpenImport ? () => reviewImportedImage(importedImage) : undefined} />}
    {upload && uploadOpen && <UploadImage {...upload} onClose={closeUpload} onUpload={async (metadata, file) => {
      if (await upload.onUpload(metadata, file)) closeUpload();
    }} />}
    {owner.disableDraft && owner.disableImage && <DisableImage
      target={{
        name: owner.disableImage.name,
        version: owner.disableImage.version,
        linkedOrbs: owner.disableImage.linked_orbs,
        storage: owner.disableImage.location === "node"
          ? owner.disableImage.node?.name ?? owner.disableImage.cached_on?.[0]?.name
          : "Shared image library",
      }}
      permitted={!owner.deniedRead && !owner.deniedDisable}
      pending={owner.disableDraft.pending}
      review={owner.disableDraft.review}
      failure={owner.disableDraft.failure}
      onCancel={closeDisableDialog}
      onDisable={async () => {
        if (await owner.submitDisable()) {
          requestAnimationFrame(() => (refreshButton.current ?? heading.current)?.focus());
        }
      }} />}
  </RouteShell>;
}
