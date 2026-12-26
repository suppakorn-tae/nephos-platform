// Owns the A55 quota-defaults read, the If-Match write and the 412 refresh-then-review flow.
// The view stays typed props and callbacks only; this hook owns the API and the etag.
import { useCallback, useEffect, useRef, useState } from "react";
import { useToasts } from "../../../components/feedback/toast";
import { createSubmitGuard } from "../../../components/forms/submit-guard";
import { mapProblem } from "../../../components/forms/validation";
import { ApiError, createClient } from "../../../data/client";
import type { QuotaDefaults, SetQuotaDefaultsInput } from "../../../data/contract";
import type { QuotaDraft, QuotaField, QuotaMutationFailure, QuotaReadFailure } from "./quota-defaults-view";

const api = createClient();
const readDeadline = 20_000;

type State = { kind: "loading" } | { kind: "error"; error: unknown }
  | { kind: "ready"; isAdmin: boolean; quotaDefaults: QuotaDefaults; pending: boolean;
      mutationFailure: QuotaMutationFailure; reviewNotice: boolean };

// Mirrors the directory copy: timeouts and refusals each get their own retry guidance.
export function readFailure(error: unknown): QuotaReadFailure {
  const status = error instanceof ApiError ? error.status : undefined;
  const requestId = error instanceof ApiError ? error.requestId : undefined;
  if ((error instanceof Error && error.name === "TimeoutError") || status === 408 || status === 504) return {
    title: "The default quotas took too long to respond.",
    instruction: "Retry. If the request times out again, contact your administrator.", requestId,
  };
  if (status === 429) return { title: "Too many requests.", instruction: "Wait a moment before retrying.", requestId };
  if (status === 401) return { title: "Your session ended.", instruction: "Sign in again, then retry.", requestId };
  if (status === 403) return {
    title: "You don’t have access to the default quotas.",
    instruction: "Ask an administrator to grant you access, then retry.", requestId,
  };
  if (status === 0) return {
    title: "Nephos returned an invalid quota-default response.",
    instruction: "Retry. If the problem persists, contact your administrator.", requestId,
  };
  if (status) return {
    title: status >= 500 ? "The default quotas are unavailable." : "Nephos rejected the quota-default request.",
    instruction: `Nephos returned HTTP ${status}. Retry shortly. If this continues, contact your administrator.`,
    requestId,
  };
  return {
    title: "Couldn’t reach the default quotas.",
    instruction: "Check your connection to Nephos and retry.", requestId,
  };
}

// Problem violations name fields as JSON pointers into the request body.
const quotaPointers: readonly string[] = ["/millivcpu", "/ram_mib", "/disk_gib", "/public_ip"];
const violationFields: Record<string, QuotaField> = {
  "/millivcpu": "millivcpu",
  "/ram_mib": "ram_mib",
  "/disk_gib": "disk_gib",
  "/public_ip": "public_ip",
};

function saveFallback(error: unknown) {
  const status = error instanceof ApiError ? error.status : undefined;
  if (status === 401) return "Your session ended. Sign in again, then retry.";
  if (status === 403) return "Only administrators can change default quotas.";
  if (status === 429) return "Too many attempts. Wait a moment and try again.";
  if (status === 503) return "Default quotas are temporarily unavailable. Try again shortly.";
  if (status !== undefined && status !== 400 && status !== 422) {
    return `Couldn’t save the default quotas. Nephos returned HTTP ${status}. Try again shortly.`;
  }
  return "Nephos rejected the default quotas.";
}

// Field violations attach to their draft key; everything else stays in the form alert.
function mutationFailureOf(error: unknown): Exclude<QuotaMutationFailure, null> {
  const { fieldErrors, formErrors } = mapProblem(error, quotaPointers, saveFallback(error));
  const fields: Partial<Record<QuotaField, readonly string[]>> = {};
  for (const pointer of quotaPointers) {
    const violation = fieldErrors.get(pointer);
    if (violation) fields[violationFields[pointer]] = violation;
  }
  return { messages: formErrors, fields: Object.keys(fields).length ? fields : undefined };
}

export function useQuotaDefaults() {
  const { show } = useToasts();
  const [state, setState] = useState<State>({ kind: "loading" });
  const request = useRef<AbortController | null>(null);
  // The concurrency tag for the If-Match write; refreshed on load, save and 412.
  const quotaEtag = useRef<string | undefined>(undefined);
  const [submit] = useState(() => createSubmitGuard(() => {}));

  const load = useCallback(async (review = false) => {
    request.current?.abort();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    request.current = controller;
    setState({ kind: "loading" });
    try {
      const [session, quotaDefaults] = await Promise.all([
        api.getSession(signal),
        api.getQuotaDefaults(signal),
      ]);
      signal.throwIfAborted();
      quotaEtag.current = quotaDefaults.etag;
      setState({
        kind: "ready", isAdmin: session.is_admin, quotaDefaults,
        pending: false, mutationFailure: null, reviewNotice: review,
      });
    } catch (error) {
      if (signal.aborted) return;
      setState({ kind: "error", error });
    }
  }, []);

  useEffect(() => { void load(); return () => request.current?.abort(); }, [load]);

  const save = useCallback((draft: QuotaDraft) => {
    void submit(async () => {
      const input: SetQuotaDefaultsInput = {
        ...(quotaEtag.current !== undefined ? { etag: quotaEtag.current } : {}),
        millivcpu: draft.millivcpu === "" ? null : Math.round(Number(draft.millivcpu) * 1000),
        ram_mib: draft.ram_mib === "" ? null : Math.round(Number(draft.ram_mib) * 1024),
        disk_gib: draft.disk_gib === "" ? null : Number(draft.disk_gib),
        public_ip: draft.public_ip === "" ? null : Number(draft.public_ip),
      };
      setState(previous => previous.kind === "ready"
        ? { ...previous, pending: true, mutationFailure: null } : previous);
      try {
        const saved = await api.setQuotaDefaults(input);
        quotaEtag.current = saved.etag;
        setState(previous => previous.kind === "ready"
          ? { ...previous, quotaDefaults: saved, pending: false, reviewNotice: false } : previous);
        show({ tone: "success", message: "Default quotas saved." });
      } catch (error) {
        // A 412 means another admin wrote since this draft loaded: refresh the read and
        // let the admin review the refreshed caps before the next write.
        if (error instanceof ApiError && error.status === 412) {
          await load(true);
          return;
        }
        const failure = mutationFailureOf(error);
        setState(previous => previous.kind === "ready"
          ? { ...previous, pending: false, mutationFailure: failure } : previous);
      }
    });
  }, [load, show, submit]);

  const ready = state.kind === "ready" ? state : undefined;
  return {
    quotaDefaults: ready?.quotaDefaults,
    isAdmin: ready?.isAdmin ?? false,
    loading: state.kind === "loading",
    failure: state.kind === "error" ? readFailure(state.error) : undefined,
    pending: ready?.pending ?? false,
    mutationFailure: ready?.mutationFailure ?? null,
    reviewNotice: ready?.reviewNotice ?? false,
    save,
    refresh: () => void load(),
    dismissReview: () => setState(previous => previous.kind === "ready"
      ? { ...previous, reviewNotice: false } : previous),
  };
}
