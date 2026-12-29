// Owns the A30 draft, administrator checks and URL import operation.
import { useEffect, useRef, useState } from "react";
import { ApiError, createClient } from "../../../data/client";
import type { ImageCreate, ImageDestinationList, Operation } from "../../../data/contract";
import type { EnableDestinations } from "./enable-image";
import { automaticDestination, resolveDestination } from "./enable-image-storage";
import type { ImportDraft, ImportFieldErrors, ImportImageProps } from "./import-image";

const api = createClient();
const emptyDraft: ImportDraft = { source_url: "", name: "", family: "", version: "", default_user: "", destination: "" };
const pollInterval = 1000;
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

// A reload can recover the accepted job without storing the draft or replaying a write.
function savedOperation(key: string, value?: string | null) {
  try {
    if (value === undefined) return sessionStorage.getItem(key);
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    // The active page can still follow the operation when storage is unavailable.
  }
}

export function useImageImport(reloadImages: () => Promise<unknown>) {
  const [account, setAccount] = useState<string>();
  const [draft, setDraft] = useState(emptyDraft);
  const [destinations, setDestinations] = useState<EnableDestinations>({ kind: "loading" });
  const [pending, setPending] = useState(false);
  const [operationId, setOperationId] = useState<string>();
  const [operation, setOperation] = useState<Operation>();
  const [completedImage, setCompletedImage] = useState<string>();
  const [error, setError] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<ImportFieldErrors>();
  const read = useRef<AbortController | null>(null);
  const active = useRef<AbortController | null>(null);
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const body = imageImportBody(draft, destinations);

  async function track(id: string, storageKey: string, signal: AbortSignal, initial?: Operation, imageId?: string) {
    setOperationId(id);
    let current = initial;
    let delay = pollInterval;
    while (!signal.aborted) {
      if (current) setOperation(current);
      if (current?.state === "succeeded") {
        await reloadImages();
        if (!signal.aborted) setCompletedImage(imageId ?? current.target.id);
        break;
      }
      if (current?.state === "failed" || current?.state === "cancelled") {
        setError(current.error?.detail || current.error?.title || `Image import ${current.state}.`);
        break;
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
    if (!signal.aborted) savedOperation(storageKey, null);
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void api.getSession(signal).then(async session => {
      if (signal.aborted || !session.is_admin) return;
      setAccount(session.account.id);
      const key = `nephos.image-import.${session.account.id}`;
      const id = savedOperation(key);
      if (id) {
        active.current = controller;
        setPending(true);
        await track(id, key, signal);
        if (signal.aborted) return;
        active.current = null;
        setPending(false);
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
      setDraft(current => ({ ...current, destination: automaticDestination(items) ? "auto" : "" }));
    } catch (error) {
      if (signal.aborted) return;
      if (denied(error)) setAccount(undefined);
      setDestinations({ kind: "error", message: `Could not load image destinations. ${detail(error)}` });
    }
  }

  function onClose() {
    if (active.current) return;
    read.current?.abort();
    attempt.current = null;
    setDraft(emptyDraft);
    setDestinations({ kind: "loading" });
    setOperationId(undefined);
    setOperation(undefined);
    setCompletedImage(undefined);
    setError(undefined);
    setFieldErrors(undefined);
  }

  function onDraftChange(next: ImportDraft) {
    if (!account || active.current || operationId) return;
    if (fieldErrors) {
      setFieldErrors(Object.fromEntries(Object.entries(fieldErrors).filter(([field]) =>
        draft[field as keyof ImportDraft] === next[field as keyof ImportDraft])));
    }
    setDraft(next);
  }

  async function onImport() {
    if (!account || !body || active.current || operationId) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setPending(true);
    setError(undefined);
    setFieldErrors(undefined);
    try {
      const session = await api.getSession(signal);
      if (signal.aborted) return;
      if (!session.is_admin || session.account.id !== account) {
        setAccount(undefined);
        return;
      }
      const fingerprint = JSON.stringify(body);
      if (attempt.current?.fingerprint !== fingerprint) {
        attempt.current = { fingerprint, key: crypto.randomUUID() };
      }
      const accepted = await api.createImage({ ...body, idempotency_key: attempt.current.key }, signal);
      if (signal.aborted) return;
      const key = `nephos.image-import.${account}`;
      savedOperation(key, accepted.operation.id);
      await track(accepted.operation.id, key, signal, accepted.operation, accepted.resource.id);
    } catch (error) {
      if (signal.aborted) return;
      if (denied(error)) setAccount(undefined);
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

  return {
    draft, destinations, permitted: !!account, pending, operationId, operation,
    valid: !!body, error, fieldErrors, onDraftChange, onImport, onClose, onOpen, completedImage,
  } satisfies ImportImageProps & { onOpen: () => Promise<void>; completedImage?: string };
}
