// Owns the pool draft, administrator checks, conditional save and stale-version review.
import { useEffect, useMemo, useRef, useState } from "react";
import { createSubmitGuard } from "../../../components/forms/submit-guard";
import { ApiError, createClient } from "../../../data/client";
import type { Settings, StoragePool, StoragePoolList, StoragePoolUpdate } from "../../../data/contract";

const api = createClient();
const timeout = 20_000;
const fields = ["warn_pct", "block_pct", "disk_overcommit"] as const;
export type Field = typeof fields[number];
export type Draft = Record<Field, string>;
export type PoolLimitsFailure =
  | { kind: "order" }
  | { kind: "threshold"; detail: string }
  | { kind: "conflict"; detail?: string }
  | { kind: "permission" };
type Defaults = Record<Field, number | undefined>;
type Messages = Partial<Record<Field, string[]>>;

function draftFor(pool: StoragePool): Draft {
  return {
    warn_pct: pool.warn_pct?.toString() ?? "",
    block_pct: pool.block_pct?.toString() ?? "",
    disk_overcommit: pool.disk_overcommit?.toString() ?? "",
  };
}

function defaultsFor(pool: StoragePool, settings: Settings): Defaults {
  return {
    warn_pct: settings.pools?.warn_pct ?? (pool.warn_pct == null ? pool.effective_warn_pct : undefined),
    block_pct: settings.pools?.block_pct ?? (pool.block_pct == null ? pool.effective_block_pct : undefined),
    disk_overcommit: settings.placement?.disk_overcommit ?? (pool.disk_overcommit == null ? pool.effective_disk_overcommit : undefined),
  };
}

function proposal(pool: StoragePool, draft: Draft, defaults?: Defaults) {
  const patch: StoragePoolUpdate = {};
  const messages: Messages = {};
  const effective: Defaults = { warn_pct: undefined, block_pct: undefined, disk_overcommit: undefined };

  for (const field of fields) {
    const text = draft[field].trim();
    const ratio = field === "disk_overcommit";
    const value = text ? Number(text) : null;
    if (value !== null && (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text) ||
      !Number.isFinite(value) || value < 1 || (!ratio && (!Number.isInteger(value) || value > 100)))) {
      messages[field] = [ratio ? "Enter a disk ratio of at least 1." : "Enter a whole percentage from 1 to 100."];
      continue;
    }
    if (value !== (pool[field] ?? null)) patch[field] = value;
    effective[field] = value ?? defaults?.[field];
  }
  const thresholdsChanged = "warn_pct" in patch || "block_pct" in patch;
  for (const field of fields) {
    if (defaults && !messages[field] && effective[field] === undefined &&
      (field in patch || (field !== "disk_overcommit" && thresholdsChanged))) {
      messages[field] = ["The cluster default is unavailable."];
    }
  }
  const outOfOrder = effective.warn_pct !== undefined && effective.block_pct !== undefined &&
    effective.warn_pct >= effective.block_pct;
  if (outOfOrder) {
    messages.block_pct = ["The warning level must be lower than the block level."];
  }
  return { patch, messages, effective, outOfOrder, changed: Object.keys(patch).length > 0 };
}

type Editor = {
  pool: StoragePool;
  draft: Draft;
  defaults?: Defaults;
  notice?: string;
  requestId?: string;
  refused?: boolean;
  review?: boolean;
  refreshRequired?: "version" | "capacity";
  failure?: PoolLimitsFailure;
};

type Refresh = () => Promise<StoragePoolList | undefined>;
type RefreshForReview = (pool: StoragePool, signal: AbortSignal, requireNewVersion: boolean) => Promise<StoragePool | undefined>;

export function usePoolLimits(refresh: Refresh, refreshForReview: RefreshForReview, onSaved: (pool: StoragePool) => void) {
  const [editor, setEditor] = useState<Editor>();
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [serverMessages, setServerMessages] = useState<Messages>({});
  const runSubmit = useMemo(() => createSubmitGuard(setPending), []);
  const request = useRef<AbortController>(null);

  useEffect(() => () => request.current?.abort(), []);

  function beginRequest() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    return { controller, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(timeout)]) };
  }

  async function loadDefaults(pool: StoragePool) {
    const { controller, signal } = beginRequest();
    setLoading(true);
    try {
      const settings = await api.getSettings(signal);
      signal.throwIfAborted();
      setEditor(current => current && { ...current, defaults: defaultsFor(pool, settings) });
    } catch (error) {
      if (!controller.signal.aborted) setEditor(current => current && { ...current,
        notice: "Pool defaults could not be loaded. Retry to continue with your draft.",
        requestId: error instanceof ApiError ? error.requestId : undefined,
      });
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  function open(pool: StoragePool) {
    if (!pool.etag || editor) return;
    setEditor({ pool, draft: draftFor(pool) });
    setServerMessages({});
    void loadDefaults(pool);
  }

  function retryDefaults() {
    if (!editor || editor.defaults || loading) return;
    setEditor(current => current && { ...current, notice: undefined, requestId: undefined });
    void loadDefaults(editor.pool);
  }

  function close() {
    if (pending) return;
    request.current?.abort();
    setEditor(undefined);
    setLoading(false);
  }

  function edit(field: Field, value: string) {
    setEditor(current => current && { ...current, draft: { ...current.draft, [field]: value } });
    setServerMessages(current => ({ ...current, [field]: undefined }));
  }

  async function refreshLimits(stale: Editor) {
    const { controller, signal } = beginRequest();
    const { pool, draft } = stale;
    const refreshRequired = stale.refreshRequired ?? "version";
    const refreshing = { ...stale, refreshRequired, review: false };
    setEditor({ ...refreshing, notice: "Refreshing the pool’s current limits…" });
    try {
      const fresh = await refreshForReview(pool, signal, refreshRequired === "version");
      signal.throwIfAborted();
      if (!fresh) throw new Error("Pool version unavailable");
      const settings = await api.getSettings(signal);
      signal.throwIfAborted();
      const { patch, messages } = proposal(pool, draft);
      const original = draftFor(pool);
      const rebased = draftFor(fresh);
      // Keep edited fields and adopt current values for untouched fields.
      for (const field of fields) {
        if (field in patch || (messages[field] && draft[field] !== original[field])) rebased[field] = draft[field];
      }
      setEditor({ pool: fresh, draft: rebased, defaults: defaultsFor(fresh, settings), review: true,
        notice: refreshRequired === "capacity"
          ? "Review the current limits, capacity and your draft before saving again."
          : "This pool changed. Review the current limits and your draft before saving again." });
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && [401, 403].includes(error.status)) {
        setEditor({ ...refreshing, refused: true, failure: { kind: "permission" }, requestId: error.requestId });
        void refresh();
        return;
      }
      setEditor({ ...refreshing,
        notice: "Current pool limits could not be refreshed. Refresh to review them before saving.",
      });
    }
  }

  function retryRefresh() {
    if (editor?.refreshRequired) void runSubmit(() => refreshLimits(editor));
  }

  const proposed = editor && proposal(editor.pool, editor.draft, editor.defaults);
  const canSave = !!(editor?.pool.etag && editor.defaults && !editor.refused && !editor.refreshRequired &&
    !editor.failure && proposed?.changed && !Object.keys(proposed.messages).length);

  function reviewInvalid() {
    if (!loading && !pending && proposed?.outOfOrder) {
      setEditor(current => current && { ...current, failure: { kind: "order" } });
    }
  }

  function returnToDraft() {
    if (!editor?.failure || editor.refused || pending) return;
    if (editor.failure.kind === "conflict") {
      void runSubmit(() => refreshLimits({ ...editor, failure: undefined, refreshRequired: "capacity" }));
    } else {
      setEditor({ ...editor, failure: undefined });
    }
  }

  function submit() {
    const etag = editor?.pool.etag;
    if (!editor || !etag || !proposed || !canSave) return;
    const { pool } = editor;
    void runSubmit(async () => {
      const { controller, signal } = beginRequest();
      setEditor({ ...editor, notice: undefined, requestId: undefined, review: false });
      setServerMessages({});
      try {
        const session = await api.getSession(signal);
        if (!session.is_admin) throw new ApiError(403);
        const saved = await api.updateStoragePool({ pool: pool.id, etag, ...proposed.patch }, signal);
        signal.throwIfAborted();
        onSaved(saved);
        setEditor(undefined);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 412) {
          await refreshLimits({ ...editor, requestId: error.requestId });
          return;
        }
        const refused = error instanceof ApiError && [401, 403].includes(error.status);
        let failure: PoolLimitsFailure | undefined;
        if (error instanceof ApiError) {
          const messages: Messages = {};
          for (const violation of error.violations) {
            const field = fields.find(field => field === violation.field?.replace(/^\//, ""));
            if (field) (messages[field] ??= []).push(violation.message);
          }
          setServerMessages(messages);
          if (refused) failure = { kind: "permission" };
          else if (error.status === 409) failure = { kind: "conflict", detail: error.detail };
          else if ([400, 422].includes(error.status) && (messages.warn_pct || messages.block_pct)) {
            failure = { kind: "threshold", detail: [...(messages.warn_pct ?? []), ...(messages.block_pct ?? [])].join(" ") };
          }
        }
        setEditor({ ...editor, review: false, refused, failure,
          notice: refused ? "Administrator access is required to save pool limits."
            : (error instanceof ApiError && error.detail) || "Pool limits could not be saved. Your draft is preserved.",
          requestId: error instanceof ApiError ? error.requestId : undefined,
        });
        if (refused) void refresh();
      }
    });
  }

  return { editor, open, close, edit, submit, retryDefaults, retryRefresh, loading, pending, canSave,
    reviewInvalid: proposed?.outOfOrder && !loading && !pending && !editor?.refreshRequired && !editor?.refused
      ? reviewInvalid : undefined,
    returnToDraft, effective: proposed?.effective, messages: { ...serverMessages, ...proposed?.messages } };
}
