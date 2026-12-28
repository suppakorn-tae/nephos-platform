import { useRef, useState } from "react";
import { Alert } from "../../../components/feedback/alert";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import { joinImages, type useImages } from "./use-images";
import { EnableImage, names } from "./enable-image";
import type { CatalogRelease } from "../../../data/contract";
import "./images.css";

export const size = (bytes: number) => `${Math.round(bytes / 1048576)} MiB`;
export function ImagesView({ owner }: { owner: ReturnType<typeof useImages> }) {
  const [filter, setFilter] = useState(""); const [page, setPage] = useState(1); const [perPage, setPerPage] = useState(25);
  const [selected, setSelected] = useState<CatalogRelease | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const rows = joinImages(owner.releases ?? [], owner.images);
  const filtered = rows.filter(({ release, image }) => [image?.name, image?.family, image?.version, release?.family, release?.version, names[release?.family ?? ""]].some(x => x?.toLowerCase().includes(filter.toLowerCase())));
  const current = Math.min(page, Math.max(1, Math.ceil(filtered.length / perPage)));
  return <RouteShell scope="public" className="images-main">
    <nav aria-label="Breadcrumb"><a href="/admin/overview/">Cluster</a> › Images</nav>
    <div className="images-heading"><h1>Images</h1><div><Button disabled title="Image upload is not available yet">Upload image</Button> <Button disabled title="URL import is not available yet">Import URL</Button><small className="images-unavailable">Upload and URL import are not available yet.</small></div></div>
    <p>Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running.</p>
    {owner.loading && !owner.releases && <p role="status">Loading images…</p>}
    {owner.error && <Alert tone="error">{owner.error}</Alert>}
    {owner.releases && <>
      {owner.notice.refresh && <Alert tone="error">{owner.notice.refresh}</Alert>}
      <section className="images-panel" aria-labelledby="images-title">
        <header><h2 id="images-title">Images <span>({rows.length})</span></h2><Button onClick={() => void owner.refresh()} disabled={owner.busy.refresh}>Refresh catalog</Button></header>
        <div className="images-tools"><label>Filter images <input placeholder="Filter images" value={filter} onChange={e => { setFilter(e.target.value); setPage(1); }} /></label></div>
        <table><thead><tr>{["Image", "Version", "Size", "Cached on", "Orbs", "Status", "Enabled"].map(x => <th key={x} scope="col">{x}</th>)}</tr></thead><tbody>
          {filtered.slice((current - 1) * perPage, current * perPage).map(({ release, image }) => {
            const id = image?.id ?? release!.id; const op = release && owner.operations[release.id];
            const state = op && ["queued", "running"].includes(op.state) ? `${op.state === "queued" ? "Queued" : "Downloading"}${op.progress_pct == null ? "" : ` ${op.progress_pct}%`}` : op && ["failed", "cancelled"].includes(op.state) ? `Download ${op.state}` : image ? `${image.state[0].toUpperCase()}${image.state.slice(1)}${["copying", "uploading"].includes(image.state) && image.progress_pct != null ? ` ${image.progress_pct}%` : ""}` : "Available";
            const name = image?.name || names[release?.family ?? ""] || release?.family || "Image";
            const intended = image && owner.draft[image.id];
            return <tr key={id}><th scope="row" data-label="Image">{name}</th><td data-label="Version">{image?.version || release?.version || "—"}</td><td data-label="Size">{size(image?.size_bytes ?? release!.size_bytes)}</td><td data-label="Cached on">{image?.cached_on?.map(n => n.name).join(", ") || "—"}</td><td data-label="Orbs">{image?.linked_orbs ?? 0}</td><td data-label="Status"><StatusBadge variant={state === "Ready" ? "success" : state === "Failed" ? "error" : "warning"}>{state}</StatusBadge></td><td data-label="Enabled">
              {image ? <><label><input type="checkbox" aria-label={`Enabled ${name} ${image.version ?? ""}`} checked={intended ?? image.enabled} disabled={!image.etag || owner.busy[id]} onChange={e => void owner.toggle(image, e.target.checked)} /> Enabled</label>{intended !== undefined && <Button onClick={() => void owner.toggle(image, intended)} disabled={!image.etag || owner.busy[id]}>Save intended setting</Button>}{!image.etag && <small>Version unavailable; refresh before editing.</small>}</> : !owner.deniedEnable && <Button onClick={e => { trigger.current = e.currentTarget; setSelected(release!); }} disabled={owner.busy[id] || release?.retired}>{owner.notice[id] ? "Retry enable" : "Enable"}</Button>}
              {owner.notice[id] && <small role="status">{owner.notice[id]}</small>}
            </td></tr>;
          })}
        </tbody></table>
        {!filtered.length && <p className="images-empty">No images match this filter.</p>}
        <footer><label>Rows per page <select value={perPage} onChange={e => { setPerPage(Number(e.target.value)); setPage(1); }}>{[10, 25, 50, 100].map(n => <option key={n}>{n}</option>)}</select></label><span>{filtered.length ? (current - 1) * perPage + 1 : 0}–{Math.min(current * perPage, filtered.length)} of {filtered.length}</span><Button disabled={current === 1} onClick={() => setPage(current - 1)}>Previous</Button><Button disabled={current * perPage >= filtered.length} onClick={() => setPage(current + 1)}>Next</Button></footer>
      </section>
      {!owner.images.length && <p>No images downloaded yet. Enable a version or import your own image.</p>}
      <p>The catalog refreshes daily. A node drops its cached copy when its last linked disk is removed.</p>
    </>}
    {selected && <EnableImage release={selected} enable={owner.enable} denied={owner.deniedEnable} onClose={() => { setSelected(null); requestAnimationFrame(() => trigger.current?.focus()); }} />}
  </RouteShell>;
}
