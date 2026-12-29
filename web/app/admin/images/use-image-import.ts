// Owns the A30 draft, administrator checks and URL import operation.
import { useEffect, useRef, useState } from "react";
import { ApiError, createClient, validId } from "../../../data/client";
import type { AdminImage, ImageCreate, ImageDestinationList, Operation } from "../../../data/contract";
import type { EnableDestinations } from "./enable-image";
import { automaticDestination, resolveDestination } from "./enable-image-storage";
import type { ImportDraft, ImportFieldErrors, ImportImageProps } from "./import-image";

const api = createClient();
const emptyDraft: ImportDraft = { source_url: "", name: "", family: "", version: "", default_user: "", destination: "" };
const pollInterval = 1000;
// The API guarantees replay for 24 hours after commit. Measure from the first send.
const replayWindow = 24 * 60 * 60 * 1000;
type UnconfirmedImport = { key: string; body: ImageCreate; destination: string; submittedAt: number };
type AcceptedImport = { operationId: string; key?: string; imageId?: string };
type SavedImport = UnconfirmedImport | AcceptedImport;
const denied = (error: unknown) => error instanceof ApiError && (error.status === 401 || error.status === 403);
const detail = (error: unknown) => error instanceof ApiError
  ? error.detail || error.message : error instanceof Error ? error.message : "Request failed.";

function imageImportBody(draft: ImportDraft, destinations: EnableDestinations): ImageCreate | undefined {
  if (destinations.kind !== "ready" || !draft.name.trim()) return;
  const source = draft.source_url.trim();
  if (!URL.canParse(source)) return;
  const url = new URL(source);
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return;
  const selected = resolveDestination(destinations.result.items, draft.destination);
  if (!selected) return;

  const body: ImageCreate = { name: draft.name.trim(), source_url: source, location: selected.location };
  if (selected.location === "node" && draft.destination !== "auto") body.node_id = selected.node?.id;
  for (const field of ["family", "version", "default_user"] as const) {
    if (draft[field].trim()) body[field] = draft[field].trim();
  }
  return body;
}

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>(resolve => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });
}

const storageKey = (account: string) => `nephos.image-import.${account}`;

function readImport(account: string): SavedImport | undefined {
  try {
    const raw = sessionStorage.getItem(storageKey(account));
    if (!raw) return;
    // Earlier versions saved just the operation ID.
    if (validId(raw)) return { operationId: raw };
    const saved = JSON.parse(raw) as SavedImport;
    if ("operationId" in saved) {
      if (validId(saved.operationId)) return saved;
    } else if (validId(saved.key) && Number.isFinite(saved.submittedAt)
      && typeof saved.destination === "string" && typeof saved.body?.name === "string"
      && typeof saved.body.source_url === "string") {
      return saved;
    }
  } catch {
    // Storage can be unavailable or contain an invalid entry.
  }
}

function saveImport(account: string, value: SavedImport | null) {
  try {
    if (value === null) sessionStorage.removeItem(storageKey(account));
    else sessionStorage.setItem(storageKey(account), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function rejected(error: unknown, replay: boolean) {
  if (!(error instanceof ApiError) || error.code === "IDEMPOTENCY_KEY_REUSED") return false;
  // A denied or throttled replay may leave an earlier accepted request unresolved.
  return (replay ? [400, 422] : [400, 401, 403, 404, 409, 422, 429]).includes(error.status);
}

export function useImageImport(reloadImages: () => Promise<AdminImage[] | undefined>) {
  const [account, setAccount] = useState<string>();
  const [draft, setDraft] = useState(emptyDraft);
  const [destinations, setDestinations] = useState<EnableDestinations>({ kind: "loading" });
  const [pending, setPending] = useState(false);
  const [operationId, setOperationId] = useState<string>();
  const [operation, setOperation] = useState<Operation>();
  const [unconfirmed, setUnconfirmed] = useState<UnconfirmedImport>();
  const [replayTime, setReplayTime] = useState(0);
  const [completion, setCompletion] = useState<{ imageId: string; ready: boolean }>();
  const [error, setError] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<ImportFieldErrors>();
  const read = useRef<AbortController | null>(null);
  const active = useRef<AbortController | null>(null);
  const body = imageImportBody(draft, destinations);
  const replayDeadline = unconfirmed && unconfirmed.submittedAt + replayWindow;
  const replayExpired = replayDeadline !== undefined && Math.max(replayTime, Date.now()) >= replayDeadline;

  useEffect(() => {
    if (replayDeadline === undefined || replayTime >= replayDeadline) return;
    const delay = Math.max(0, Math.min(replayWindow, replayDeadline - Date.now()));
    const timer = setTimeout(() => setReplayTime(Date.now()), delay);
    return () => clearTimeout(timer);
  }, [replayDeadline, replayTime]);

  async function refreshCompletedImage(account: string, imageId: string, signal: AbortSignal) {
    const images = await reloadImages().catch(() => undefined);
    if (signal.aborted) return;
    const ready = !!images?.some(image => image.id === imageId);
    setCompletion({ imageId, ready });
    if (ready) saveImport(account, null);
  }

  async function track(account: string, accepted: AcceptedImport, signal: AbortSignal, initial?: Operation) {
    const { operationId: id, imageId } = accepted;
    setOperationId(id);
    let current = initial;
    let delay = pollInterval;
    while (!signal.aborted) {
      if (current) setOperation(current);
      if (current?.state === "succeeded") {
        await refreshCompletedImage(account, imageId ?? current.target.id, signal);
        return;
      }
      if (current?.state === "failed" || current?.state === "cancelled") {
        setError(current.error?.detail || current.error?.title || `Image import ${current.state}.`);
        saveImport(account, null);
        return;
      }
      await pause(delay, signal);
      if (signal.aborted) return;
      try {
        current = await api.getOperation({ operation: id }, signal);
        if (signal.aborted) return;
        setError(undefined);
        delay = pollInterval;
      } catch {
        if (signal.aborted) return;
        setError("Could not follow the import operation. Retrying automatically.");
        delay = Math.min(delay * 2, 30_000);
      }
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void api.getSession(signal).then(async session => {
      if (signal.aborted || !session.is_admin) return;
      setAccount(session.account.id);
      const saved = readImport(session.account.id);
      if (!saved) return;
      if ("operationId" in saved) {
        active.current = controller;
        setPending(true);
        await track(session.account.id, saved, signal);
        if (signal.aborted) return;
        active.current = null;
        setPending(false);
      } else {
        const { body, destination } = saved;
        setDraft({
          source_url: body.source_url ?? "", name: body.name, family: body.family ?? "",
          version: body.version ?? "", default_user: body.default_user ?? "", destination,
        });
        setUnconfirmed(saved);
      }
    }).catch(() => {
      if (!signal.aborted) setAccount(undefined);
    });
    return () => {
      controller.abort();
      read.current?.abort();
      active.current?.abort();
    };
  }, [reloadImages]);

  async function onOpen() {
    if (!account || active.current || operationId) return;
    read.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    read.current = controller;
    setDestinations({ kind: "loading" });
    try {
      const items: ImageDestinationList["items"] = [];
      let token: string | undefined;
      do {
        const page = await api.listImageDestinations({ page_size: 100, page_token: token }, signal);
        items.push(...page.items);
        token = page.next_page_token || undefined;
      } while (token && !signal.aborted);
      if (signal.aborted) return;
      setDestinations({ kind: "ready", result: { items, total_size: items.length } });
      setDraft(current => current.destination ? current :
        { ...current, destination: automaticDestination(items) ? "auto" : "" });
    } catch (error) {
      if (signal.aborted) return;
      if (denied(error)) setAccount(undefined);
      setDestinations({ kind: "error", message: `Could not load image destinations. ${detail(error)}` });
    }
  }

  function onClose() {
    if (active.current || unconfirmed || completion?.ready === false) return;
    read.current?.abort();
    setDraft(emptyDraft);
    setDestinations({ kind: "loading" });
    setOperationId(undefined);
    setOperation(undefined);
    setCompletion(undefined);
    setError(undefined);
    setFieldErrors(undefined);
  }

  function onDraftChange(next: ImportDraft) {
    if (!account || active.current || operationId || unconfirmed) return;
    if (fieldErrors) {
      setFieldErrors(Object.fromEntries(Object.entries(fieldErrors).filter(([field]) =>
        draft[field as keyof ImportDraft] === next[field as keyof ImportDraft])));
    }
    setDraft(next);
  }

  async function onRetryReview() {
    if (!account || !completion || completion.ready || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    try {
      await refreshCompletedImage(account, completion.imageId, controller.signal);
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  function onClearExpiredRequest() {
    if (!account || !unconfirmed || !replayExpired || active.current) return;
    if (!saveImport(account, null)) {
      setError("Could not clear the saved import request. Allow session storage and try again.");
      return;
    }
    setUnconfirmed(undefined);
    setDraft({ ...emptyDraft, destination: destinations.kind === "ready" &&
      automaticDestination(destinations.result.items) ? "auto" : "" });
    setError(undefined);
  }

  async function onImport() {
    if (!account || (!body && !unconfirmed) || active.current || operationId || replayExpired) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setPending(true);
    setError(undefined);
    setFieldErrors(undefined);
    let sent: UnconfirmedImport | undefined;
    try {
      const session = await api.getSession(signal);
      if (signal.aborted) return;
      if (!session.is_admin || session.account.id !== account) {
        setAccount(undefined);
        return;
      }
      const request = unconfirmed ?? (body && {
        key: crypto.randomUUID(), body, destination: draft.destination, submittedAt: Date.now(),
      });
      if (!request || Date.now() - request.submittedAt >= replayWindow) return;
      if (!unconfirmed && !saveImport(account, request)) {
        setError("Could not save this import request for recovery. Allow session storage and try again.");
        return;
      }
      sent = request;
      const accepted = await api.createImage({ ...request.body, idempotency_key: request.key }, signal);
      if (signal.aborted) return;
      const saved = { key: request.key, operationId: accepted.operation.id, imageId: accepted.resource.id };
      saveImport(account, saved);
      setUnconfirmed(undefined);
      sent = undefined;
      await track(account, saved, signal, accepted.operation);
    } catch (error) {
      if (signal.aborted) return;
      if (denied(error)) setAccount(undefined);
      if (sent) {
        if (!rejected(error, !!unconfirmed)) {
          setUnconfirmed(sent);
          return;
        }
        saveImport(account, null);
        setUnconfirmed(undefined);
      }
      const messages: ImportFieldErrors = {};
      if (error instanceof ApiError) {
        for (const violation of error.violations) {
          const field = violation.field?.replace(/^\//, "");
          if (field && ["source_url", "name", "family", "version", "default_user"].includes(field)) {
            (messages[field as keyof ImportFieldErrors] ??= []).push(violation.message);
          }
        }
      }
      if (Object.keys(messages).length) setFieldErrors(messages);
      else setError(`Could not import image. ${detail(error)}`);
    } finally {
      active.current = null;
      if (!signal.aborted) setPending(false);
    }
  }

  const recovery: ImportImageProps["recovery"] = unconfirmed
    ? (replayExpired ? { kind: "expired", clear: onClearExpiredRequest } : { kind: "submission", retry: onImport })
    : completion?.ready === false ? { kind: "review", retry: onRetryReview } : undefined;
  return {
    draft, destinations, permitted: !!account, pending, operationId, operation,
    valid: !!body, error, fieldErrors, recovery, onDraftChange, onImport, onClose, onOpen,
    completedImage: completion?.ready ? completion.imageId : undefined,
  } satisfies ImportImageProps & { onOpen: () => Promise<void>; completedImage?: string };
}
