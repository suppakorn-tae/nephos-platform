import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, createClient } from "../../../data/client";
import type { AdminImage, CatalogRelease, ImageDestinationList, Operation } from "../../../data/contract";
import type { EnableDestinations } from "./enable-image";
import { automaticDestination, destinationValue, resolveDestination } from "./enable-image-storage";

const api = createClient();
const pollInterval = 1000;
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
  const [deniedDisable, setDeniedDisable] = useState(false);
  const [deniedRefresh, setDeniedRefresh] = useState(false);
  const [deniedRead, setDeniedRead] = useState(false);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [enableDraft, setEnableDraft] = useState<{
    releaseId: string;
    destinations: EnableDestinations;
    destination: string;
    pending: boolean;
    error?: string;
  }>();
  const [disableDraft, setDisableDraft] = useState<{
    imageId: string;
    pending: boolean;
    review: boolean;
    failure?: string;
  }>();
  const controllers = useRef(new Map<string, AbortController>());
  const read = useRef<AbortController | null>(null);
  const placementRead = useRef<AbortController | null>(null);
  const keys = useRef<Record<string, string>>({});
  const inFlight = useRef(new Set<string>());
  const load = useCallback(async () => {
    read.current?.abort();
    const c = new AbortController(); read.current = c;
    setLoading(true); setError("");
    try {
      const allReleases: CatalogRelease[] = []; const allImages: AdminImage[] = [];
      let token: string | undefined;
      do { const page = await api.listCatalogReleases({ page_size: 100, page_token: token }, c.signal); allReleases.push(...page.items); token = page.next_page_token || undefined; } while (token);
      token = undefined;
      do { const page = await api.listAdminImages({ page_size: 100, page_token: token }, c.signal); allImages.push(...page.items); token = page.next_page_token || undefined; } while (token);
      if (c.signal.aborted) return;
      setReleases(allReleases); setImages(allImages); setDeniedRead(false);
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
  useEffect(() => {
    void load();
    const active = controllers.current;
    return () => {
      read.current?.abort();
      placementRead.current?.abort();
      active.forEach(c => c.abort());
    };
  }, [load]);
  const note = (id: string, text: string) => setNotice(old => ({ ...old, [id]: text }));
  const track = async (release: string, operation: Operation, c: AbortController) => {
    let op = operation;
    let delay = pollInterval;
    setOperations(old => ({ ...old, [release]: operation }));
    while (!c.signal.aborted) {
      if (op.state === "succeeded") { Object.keys(keys.current).filter(k => k.startsWith(`${release}:`)).forEach(k => delete keys.current[k]); await load(); return; }
      if (op.state === "failed" || op.state === "cancelled") { Object.keys(keys.current).filter(k => k.startsWith(`${release}:`)).forEach(k => delete keys.current[k]); note(release, op.error?.detail || op.error?.title || `Download ${op.state}.`); return; }
      await new Promise<void>(resolve => {
        const done = () => {
          clearTimeout(timer);
          c.signal.removeEventListener("abort", done);
          resolve();
        };
        const timer = setTimeout(done, delay);
        c.signal.addEventListener("abort", done, { once: true });
      });
      if (c.signal.aborted) return;
      try {
        const next = await api.getOperation({ operation: operation.id }, c.signal);
        if (c.signal.aborted) return;
        op = next;
        setOperations(old => ({ ...old, [release]: next }));
        if (delay > pollInterval) note(release, "");
        delay = pollInterval;
      } catch (e) {
        if (c.signal.aborted) return;
        delay = Math.min(delay * 2, 30_000);
        note(release, `Could not follow operation: ${message(e)}. Retrying automatically.`);
      }
    }
  };
  const enable = async (release: string, nodeId?: string): Promise<string | null> => {
    if (inFlight.current.has(release)) return "Request already in progress.";
    inFlight.current.add(release); setBusy(old => ({ ...old, [release]: true })); note(release, "");
    const c = new AbortController(); controllers.current.get(release)?.abort(); controllers.current.set(release, c);
    const keyId = `${release}:${nodeId ?? "automatic"}`;
    const key = keys.current[keyId] ??= crypto.randomUUID();
    let accepted = false;
    const finish = () => {
      controllers.current.delete(release);
      inFlight.current.delete(release);
      if (!c.signal.aborted) setBusy(old => ({ ...old, [release]: false }));
    };
    try {
      if (!(await api.getSession(c.signal)).is_admin) {
        setDeniedEnable(true);
        return "Only administrators can enable images.";
      }
      const op = await api.enableImageRelease({ release, idempotency_key: key, ...(nodeId ? { node_id: nodeId } : {}) }, c.signal);
      accepted = true;
      void track(release, op, c).finally(finish);
      return null;
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        setDeniedEnable(true);
        return `Could not enable image: ${message(e)}.`;
      }
      return `Could not enable image: ${e instanceof ApiError && e.violations.length ? e.violations.map(v => v.message).join(" ") : message(e)}. Retry to use the same request.`;
    } finally {
      if (!accepted) finish();
    }
  };
  const enableRelease = releases?.find(release => release.id === enableDraft?.releaseId);
  const canEnableRelease = !deniedRead && !deniedEnable;

  async function openEnable(releaseId: string) {
    if (!canEnableRelease || inFlight.current.has(releaseId)
      || !releases?.some(release => release.id === releaseId && !release.retired)) return;
    placementRead.current?.abort();
    const controller = new AbortController();
    placementRead.current = controller;
    setEnableDraft({ releaseId, destinations: { kind: "loading" }, destination: "", pending: false });
    try {
      const items: ImageDestinationList["items"] = [];
      let token: string | undefined;
      do {
        const page = await api.listImageDestinations({ page_size: 100, page_token: token }, controller.signal);
        items.push(...page.items);
        token = page.next_page_token || undefined;
      } while (token && !controller.signal.aborted);
      if (controller.signal.aborted) return;
      const preferred = automaticDestination(items);
      setEnableDraft({
        releaseId, destinations: { kind: "ready", result: { items, total_size: items.length } },
        destination: preferred?.location === "nas" ? "nas" : preferred ? "auto" : "", pending: false,
      });
    } catch (e) {
      if (controller.signal.aborted) return;
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) setDeniedEnable(true);
      setEnableDraft({
        releaseId, destinations: { kind: "error", message: `Could not load image destinations: ${message(e)}.` },
        destination: "", pending: false,
      });
    }
  }

  function changeEnableDestination(destination: string) {
    setEnableDraft(current => current && !current.pending && current.destinations.kind === "ready"
      && resolveDestination(current.destinations.result.items, destination)
      ? { ...current, destination, error: undefined } : current);
  }

  function closeEnable() {
    placementRead.current?.abort();
    setEnableDraft(undefined);
  }

  async function submitEnable() {
    if (!canEnableRelease || !enableRelease || enableRelease.retired || !enableDraft || enableDraft.pending
      || enableDraft.destinations.kind !== "ready" || inFlight.current.has(enableRelease.id)) return false;
    const { destination, destinations } = enableDraft;
    const selected = resolveDestination(destinations.result.items, destination);
    if (!selected) return false;
    setEnableDraft({ ...enableDraft, pending: true, error: undefined });
    const rejection = await enable(enableRelease.id, destination !== "auto" && selected.location === "node"
      ? destinationValue(selected) : undefined);
    if (rejection) {
      setEnableDraft(current => current && { ...current, pending: false, error: rejection });
      return false;
    }
    return true;
  }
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
  const disableImage = images.find(image => image.id === disableDraft?.imageId);

  function openDisable(imageId: string) {
    if (deniedRead || inFlight.current.has(imageId)) return;
    const image = images.find(item => item.id === imageId);
    if (!image || !image.enabled || !image.etag) return;
    setDisableDraft({ imageId, pending: false, review: false, failure: undefined });
  }

  function closeDisable() {
    setDisableDraft(undefined);
  }

  // A31 submits the disable through updateImage with If-Match; a 412 refreshes the
  // catalog and keeps the dialog open for an explicit, reviewed retry.
  async function submitDisable(): Promise<boolean> {
    const image = disableImage;
    if (!disableDraft || disableDraft.pending || deniedRead || deniedDisable || !image || !image.etag
      || inFlight.current.has(image.id)) return false;
    inFlight.current.add(image.id);
    setDisableDraft(current => current && { ...current, pending: true, failure: undefined });
    try {
      if (!(await api.getSession()).is_admin) {
        setDeniedDisable(true);
        return false;
      }
      const saved = await api.updateImage({ image: image.id, etag: image.etag, enabled: false });
      setDisableDraft(undefined);
      setImages(old => old.map(item => item.id === image.id ? { ...item, ...saved } : item));
      note(image.id, "Disabled. Existing Orbs keep running.");
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 412) {
        const fresh = await load();
        if (fresh?.some(item => item.id === image.id)) {
          setDisableDraft(current => current && current.imageId === image.id
            ? { ...current, review: true, failure: undefined } : current);
        } else {
          setDisableDraft(undefined);
          note(image.id, "Could not refresh this image. Refresh before disabling again.");
        }
        return false;
      }
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        setDeniedDisable(true);
        return false;
      }
      setDisableDraft(current => current && current.imageId === image.id
        ? { ...current, failure: `Could not disable image: ${e instanceof ApiError && e.violations.length ? e.violations.map(v => v.message).join(" ") : message(e)}.` }
        : current);
      return false;
    } finally {
      inFlight.current.delete(image.id);
      setDisableDraft(current => current && current.imageId === image.id && current.pending
        ? { ...current, pending: false } : current);
    }
  }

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
  return { releases, images, loading, error, notice, draft, operations, busy, deniedEnable, deniedDisable, deniedRefresh, deniedRead,
    load, toggle, refresh, enableDraft, enableRelease, openEnable, closeEnable, changeEnableDestination, submitEnable,
    disableDraft, disableImage, openDisable, closeDisable, submitDisable };
}
