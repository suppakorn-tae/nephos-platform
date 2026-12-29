// Owns the A29 draft, administrator checks and the two-stage image import.
import { useEffect, useRef, useState } from "react";
import { ApiError, createClient } from "../../../data/client";
import type { Operation } from "../../../data/contract";
import type { UploadDraft, UploadImageProps, UploadMetadata } from "./upload-image";

const api = createClient();
const emptyDraft: UploadDraft = { name: "", family: "", version: "", default_user: "", destination: "", file: null };
const denied = (error: unknown) => error instanceof ApiError && (error.status === 401 || error.status === 403);
const terminal = (operation: Operation) => operation.state !== "queued" && operation.state !== "running";
const detail = (error: unknown) => error instanceof ApiError
  ? error.violations.map(violation => violation.message).join(" ") || error.detail || error.message
  : error instanceof Error ? error.message : "Request failed.";

type Attempt = {
  fingerprint: string;
  key: string;
  created?: Awaited<ReturnType<typeof api.createImage>>;
  uploaded?: Operation;
};

export function useImageUpload(reloadImages: () => Promise<unknown>) {
  const [admin, setAdmin] = useState(false);
  const [draft, setDraft] = useState(emptyDraft);
  const [destinations, setDestinations] = useState<UploadImageProps["listImageDestinations"]>({ kind: "loading" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [nameErrors, setNameErrors] = useState<string[]>();
  const [metadataLocked, setMetadataLocked] = useState(false);
  const [submitBlocked, setSubmitBlocked] = useState(false);
  const [operation, setOperation] = useState<Operation>();
  const read = useRef<AbortController | null>(null);
  const write = useRef<AbortController | null>(null);
  const attempt = useRef<Attempt | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void api.getSession(controller.signal).then(session => {
      if (!controller.signal.aborted) setAdmin(session.is_admin);
    }).catch(() => {
      if (!controller.signal.aborted) setAdmin(false);
    });
    return () => {
      controller.abort();
      read.current?.abort();
      write.current?.abort();
    };
  }, []);

  function onClose() {
    read.current?.abort();
    attempt.current = null;
    setDraft(emptyDraft);
    setError(undefined);
    setNameErrors(undefined);
    setMetadataLocked(false);
    setSubmitBlocked(false);
    setOperation(undefined);
  }

  async function onOpen() {
    if (!admin) return;
    const controller = new AbortController();
    read.current = controller;
    setDestinations({ kind: "loading" });
    try {
      const items = [];
      let token: string | undefined;
      do {
        const page = await api.listImageDestinations({ page_size: 100, page_token: token }, controller.signal);
        items.push(...page.items);
        token = page.next_page_token || undefined;
      } while (token && !controller.signal.aborted);
      if (controller.signal.aborted) return;
      const nas = items.some(item => item.location === "nas" && item.available);
      const node = items.some(item => item.location === "node" && item.available && item.node?.id);
      setDraft(current => ({ ...current, destination: nas ? "nas" : node ? "auto" : "" }));
      setDestinations({ kind: "ready", result: { items, total_size: items.length } });
    } catch (error) {
      if (controller.signal.aborted) return;
      if (denied(error)) setAdmin(false);
      setDestinations({ kind: "error", message: `Could not load image destinations. ${detail(error)}` });
    }
  }

  function onDraftChange(next: UploadDraft) {
    if (next.name !== draft.name) setNameErrors(undefined);
    setDraft(next);
  }

  async function onUpload(metadata: UploadMetadata, file: File) {
    if (!admin || write.current || submitBlocked || destinations.kind !== "ready") return false;
    const fingerprint = JSON.stringify(metadata);
    // Reuse the create key on replay and the allocated image ID after a rejected transfer.
    if (attempt.current?.fingerprint !== fingerprint) {
      attempt.current = { fingerprint, key: crypto.randomUUID() };
    }
    const current = attempt.current;
    const controller = new AbortController();
    const { signal } = controller;
    write.current = controller;
    setPending(true);
    setError(undefined);
    setNameErrors(undefined);
    let phase: "access" | "create" | "upload" | "track" = "access";
    try {
      if (!(await api.getSession(signal)).is_admin) {
        setAdmin(false);
        setError("Administrator permission is required to upload images.");
        return false;
      }
      phase = "create";
      current.created ??= await api.createImage({ ...metadata, idempotency_key: current.key }, signal);
      setMetadataLocked(true);

      phase = "upload";
      const created = current.created;
      if (created.operation.state === "failed" || created.operation.state === "cancelled") {
        setOperation(created.operation);
        setSubmitBlocked(true);
        setError(created.operation.error?.detail || `Image creation ${created.operation.state}.`);
        return false;
      }
      current.uploaded ??= await api.uploadImageFile({ image: created.resource.id }, file, signal);

      phase = "track";
      setOperation(current.uploaded);
      let operations = created.operation.id === current.uploaded.id
        ? [current.uploaded] : [created.operation, current.uploaded];
      while (operations.some(operation => !terminal(operation))) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        signal.throwIfAborted();
        operations = await Promise.all(operations.map(operation => terminal(operation) ? operation
          : api.getOperation({ operation: operation.id }, signal)));
        signal.throwIfAborted();
        current.uploaded = operations[operations.length - 1];
        setOperation(current.uploaded);
      }
      const failure = operations.find(operation => operation.state !== "succeeded");
      if (failure) {
        setOperation(failure);
        setSubmitBlocked(true);
        setError(failure.error?.detail || failure.error?.title || `Image import ${failure.state}.`);
        return false;
      }
      await reloadImages();
      return !signal.aborted;
    } catch (error) {
      if (signal.aborted) return false;
      if (denied(error)) setAdmin(false);
      const invalidName = phase === "create" && error instanceof ApiError
        ? error.violations.filter(violation => violation.field === "/name" || violation.field === "name") : [];
      if (invalidName.length) setNameErrors(invalidName.map(violation => violation.message));
      else if (phase === "track") setError(`Could not check import status. ${detail(error)}`);
      else if (phase === "upload" && (!(error instanceof ApiError) || !error.status || error.status >= 500)) {
        setSubmitBlocked(true);
        setError(`Could not confirm the file transfer. ${detail(error)} Close and refresh Images to check its state.`);
      } else setError(`Could not upload image. ${detail(error)}`);
      return false;
    } finally {
      write.current = null;
      if (!signal.aborted) setPending(false);
    }
  }

  return {
    draft, listImageDestinations: destinations, canCreateImage: admin, canUploadImageFile: admin,
    pending, error, nameErrors, metadataLocked, submitBlocked, operation, onDraftChange, onOpen, onClose, onUpload,
  };
}
