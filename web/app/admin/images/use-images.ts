import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, createClient } from "../../../data/client";
import type { AdminImage, CatalogRelease, Operation } from "../../../data/contract";

const api = createClient();
export type Row = { release?: CatalogRelease; image?: AdminImage };
export function joinImages(releases: CatalogRelease[], images: AdminImage[]): Row[] {
  const grouped = new Map<string, AdminImage[]>();
  for (const image of images) if (image.release_id) grouped.set(image.release_id, [...(grouped.get(image.release_id) ?? []), image]);
  const seen = new Set<string>();
  const rows: Row[] = [];
  for (const release of releases) {
    if (seen.has(release.id)) continue;
    seen.add(release.id);
    const matches = grouped.get(release.id);
    if (matches?.length) matches.forEach(image => rows.push({ release, image }));
    else rows.push({ release });
  }
  images.filter(image => !image.release_id || !seen.has(image.release_id)).forEach(image => rows.push({ image }));
  return rows;
}
const message = (e: unknown) => e instanceof Error ? e.message : "Request failed.";
export function useImages() {
  const [releases, setReleases] = useState<CatalogRelease[]>();
  const [images, setImages] = useState<AdminImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState<Record<string, boolean>>({});
  const [operations, setOperations] = useState<Record<string, Operation>>({});
  const [deniedEnable, setDeniedEnable] = useState(false);
  const [deniedRefresh, setDeniedRefresh] = useState(false);
  const [deniedRead, setDeniedRead] = useState(false);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const controllers = useRef(new Map<string, AbortController>());
  const read = useRef<AbortController | null>(null);
  const keys = useRef<Record<string, string>>({});
  const inFlight = useRef(new Set<string>());
  const load = useCallback(async () => {
    read.current?.abort();
    controllers.current.forEach(c => c.abort()); controllers.current.clear(); setBusy({});
    const c = new AbortController(); read.current = c;
    setLoading(true); setError("");
    try {
      const allReleases: CatalogRelease[] = []; const allImages: AdminImage[] = [];
      let token: string | undefined;
      do { const page = await api.listCatalogReleases({ page_size: 100, page_token: token }, c.signal); allReleases.push(...page.items); token = page.next_page_token || undefined; } while (token);
      token = undefined;
      do { const page = await api.listAdminImages({ page_size: 100, page_token: token }, c.signal); allImages.push(...page.items); token = page.next_page_token || undefined; } while (token);
      if (!c.signal.aborted) { setReleases(allReleases); setImages(allImages); setOperations({}); }
      return allImages;
    } catch (e) {
      if (!c.signal.aborted) {
        const forbidden = e instanceof ApiError && e.status === 403;
        const expired = e instanceof ApiError && e.status === 401;
        setDeniedRead(forbidden || expired);
        if (forbidden || expired) {
          setReleases(undefined);
          setImages([]);
        }
        setError(forbidden ? "Only administrators can manage images." : message(e));
      }
      return undefined;
    }
    finally { if (!c.signal.aborted) setLoading(false); }
  }, []);
  useEffect(() => { void load(); const active = controllers.current; return () => { read.current?.abort(); active.forEach(c => c.abort()); }; }, [load]);
  const note = (id: string, text: string) => setNotice(old => ({ ...old, [id]: text }));
  const track = async (release: string, operation: Operation, c: AbortController) => {
    let op = operation;
    while (!c.signal.aborted) {
      setOperations(old => ({ ...old, [release]: op }));
      if (op.state === "succeeded") { Object.keys(keys.current).filter(k => k.startsWith(`${release}:`)).forEach(k => delete keys.current[k]); await load(); return; }
      if (op.state === "failed" || op.state === "cancelled") { Object.keys(keys.current).filter(k => k.startsWith(`${release}:`)).forEach(k => delete keys.current[k]); note(release, op.error?.detail || op.error?.title || `Download ${op.state}.`); return; }
      await new Promise<void>(resolve => { const timer = setTimeout(resolve, 1000); c.signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true }); });
      if (c.signal.aborted) return;
      try { op = await api.getOperation({ operation: op.id }, c.signal); }
      catch (e) { if (!c.signal.aborted) note(release, `Could not follow operation: ${message(e)}. Refresh to check its status.`); return; }
    }
  };
  const enable = async (release: string, nodeId?: string): Promise<string | null> => {
    if (inFlight.current.has(release)) return "Request already in progress.";
    inFlight.current.add(release); setBusy(old => ({ ...old, [release]: true })); note(release, "");
    const c = new AbortController(); controllers.current.get(release)?.abort(); controllers.current.set(release, c);
    const keyId = `${release}:${nodeId ?? "automatic"}`;
    const key = keys.current[keyId] ??= crypto.randomUUID();
    try {
      const op = await api.enableImageRelease({ release, idempotency_key: key, ...(nodeId ? { node_id: nodeId } : {}) }, c.signal);
      void track(release, op, c).finally(() => { inFlight.current.delete(release); if (!c.signal.aborted) setBusy(old => ({ ...old, [release]: false })); });
      return null;
    } catch (e) {
      inFlight.current.delete(release); if (!c.signal.aborted) setBusy(old => ({ ...old, [release]: false }));
      if (e instanceof ApiError && e.status === 403) { setDeniedEnable(true); return "Could not enable image: Request failed (HTTP 403)."; }
      return `Could not enable image: ${e instanceof ApiError && e.violations.length ? e.violations.map(v => v.message).join(" ") : message(e)}. Retry to use the same request.`;
    }
  };
  const toggle = async (image: AdminImage, enabled: boolean) => {
    if (!image.etag || inFlight.current.has(image.id)) return;
    inFlight.current.add(image.id); setBusy(old => ({ ...old, [image.id]: true })); note(image.id, ""); setDraft(old => ({ ...old, [image.id]: enabled }));
    try {
      const saved = await api.updateImage({ image: image.id, etag: image.etag, enabled });
      setImages(old => old.map(i => i.id === image.id ? { ...i, ...saved } : i));
      setDraft(old => { const next = { ...old }; delete next[image.id]; return next; });
      note(image.id, enabled ? "Enabled." : "Disabled. Existing Orbs keep running.");
    } catch (e) {
      if (e instanceof ApiError && e.status === 412) { const fresh = await load(); note(image.id, fresh?.some(i => i.id === image.id) ? "This image changed. Review the latest value and your intended setting before saving again." : "Could not refresh this image. Refresh before saving."); }
      else if (e instanceof ApiError && e.status === 422) note(image.id, e.violations.map(v => v.message).join(" ") || "The server rejected this setting.");
      else note(image.id, `Could not save: ${message(e)}`);
    } finally { inFlight.current.delete(image.id); setBusy(old => ({ ...old, [image.id]: false })); }
  };
  const refresh = async () => {
    if (!releases || deniedRefresh || loading || inFlight.current.has("refresh")) return;
    inFlight.current.add("refresh"); setBusy(old => ({ ...old, refresh: true })); note("refresh", "");
    const key = keys.current.refresh ??= crypto.randomUUID();
    try { await api.refreshImageCatalog({ idempotency_key: key }); delete keys.current.refresh; await load(); }
    catch (e) {
      if (e instanceof ApiError && e.status === 403) setDeniedRefresh(true);
      note("refresh", `Could not refresh catalog: ${message(e)}. Showing the last verified list.`);
    }
    finally { inFlight.current.delete("refresh"); setBusy(old => ({ ...old, refresh: false })); }
  };
  return { releases, images, loading, error, notice, draft, operations, busy, deniedEnable, deniedRefresh, deniedRead, load, enable, toggle, refresh };
}
