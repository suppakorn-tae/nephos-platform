// Owns the G15 SSH key list, the G16 add-key create, the G20 detail read, cursor lifetime and the
// conditional delete.
import { useCallback, useEffect, useRef, useState } from "react";
import { useToasts } from "../../../components/feedback/toast";
import { createSubmitGuard } from "../../../components/forms/submit-guard";
import { mapProblem } from "../../../components/forms/validation";
import { ApiError, createClient } from "../../../data/client";
import type { SshKey, SshKeyList } from "../../../data/contract";
import type { SshKeyAddDraft, SshKeyAddField, SshKeyAddFailure } from "./add-ssh-key-view";
import type {
  SshKeyDetailState, SshKeysMutationFailure, SshKeysNavigation, SshKeysPending, SshKeysReadFailure,
} from "./ssh-keys-view";

const api = createClient();
const readDeadline = 20_000;
const firstNavigation: SshKeysNavigation = { filter: "", number: 1, pageSize: 25, sort: "name-asc" };

type State = { kind: "loading" } | { kind: "error"; error: unknown }
  | { kind: "ready"; page: SshKeyList; navigation: SshKeysNavigation;
      pending: SshKeysPending; mutationFailure: SshKeysMutationFailure };

/** G16 drawer state owned by the owner: open flag, create pending flag and mapped failures. */
type SshKeyAddState = { open: boolean; pending: boolean; failure: SshKeyAddFailure };

// Mirrors the directory copy: timeouts, refusals and connection failures each get retry guidance.
export function readFailure(error: unknown, target: "list" | "details" = "list"): SshKeysReadFailure {
  const status = error instanceof ApiError ? error.status : undefined;
  const requestId = error instanceof ApiError ? error.requestId : undefined;
  if ((error instanceof Error && error.name === "TimeoutError") || status === 408 || status === 504) return {
    title: `The SSH key ${target} took too long to respond.`,
    instruction: "Retry. If the request times out again, contact your administrator.", requestId,
  };
  if (status === 429) return { title: "Too many requests.", instruction: "Wait a moment before retrying.", requestId };
  if (status === 401) return { title: "Your session ended.", instruction: "Sign in again, then retry.", requestId };
  if (status === 0) return {
    title: "Nephos returned an invalid SSH key response.",
    instruction: "Retry. If the problem persists, contact your administrator.", requestId,
  };
  if (status) return {
    title: status >= 500
      ? target === "list" ? "The SSH key list is unavailable." : "Couldn’t load SSH key details."
      : "Nephos rejected the SSH key request.",
    instruction: `Nephos returned HTTP ${status}. Retry shortly. If this continues, contact your administrator.`,
    requestId,
  };
  return {
    title: "Couldn't reach Nephos.",
    instruction: "Check your connection to Nephos and retry.", requestId,
  };
}

// listSshKeys has no q parameter, so the filter narrows each loaded page in the owner.
function matchesFilter(key: SshKey, filter: string) {
  const needle = filter.trim().toLowerCase();
  if (!needle) return true;
  return [key.name, key.type ?? "", key.fingerprint].some(value => value.toLowerCase().includes(needle));
}

// Without a filter the server page stays untouched so the range keeps the server total;
// a filter narrows the loaded page and reports the rows it keeps.
function applyFilter(page: SshKeyList, filter: string): SshKeyList {
  if (!filter.trim()) return page;
  const items = page.items.filter(key => matchesFilter(key, filter));
  return { ...page, items, total_size: items.length };
}

// Delete problems become confirmation messages; a fieldless refusal keeps its safe title.
function deleteFailure(error: unknown, keyId: string): NonNullable<SshKeysMutationFailure> {
  const violations = error instanceof ApiError ? error.violations : [];
  const status = error instanceof ApiError ? error.status : undefined;
  const forbidden = status === 403;
  const message = status && status >= 500
    ? "The SSH key could not be removed. Try again."
    : readFailure(error).title;
  return {
    action: "delete",
    keyId,
    forbidden,
    messages: forbidden ? ["You don’t have permission to remove this SSH key."]
      : violations.length ? violations.map(violation => violation.message) : [message],
  };
}

// Mirrors the directory copy for the G16 create: refusals keep their violations, while timeouts,
// server errors and connection failures each get create-specific guidance.
export function createFailureTitle(error: unknown): string {
  const status = error instanceof ApiError ? error.status : undefined;
  if ((error instanceof Error && error.name === "TimeoutError") || status === 408 || status === 504) {
    return "Adding the SSH key took too long to respond.";
  }
  if (status === 429) return "Too many requests.";
  if (status === 401) return "Your session ended.";
  if (status === 0) return "Nephos returned an invalid SSH key response.";
  if (status) {
    return status >= 500
      ? "The SSH key could not be saved."
      : "Nephos rejected the SSH key request.";
  }
  return "Couldn't reach Nephos.";
}

// Problem violations name fields as JSON pointers into the request body.
const createPointers: readonly string[] = ["/name", "/public_key"];
const violationFields: Record<string, SshKeyAddField> = { "/name": "name", "/public_key": "public_key" };

// A create refusal keeps its draft: violations route to the field they name and the rest to the
// form, so a duplicate key lands beside the public key instead of replacing the dialog.
function createFailure(error: unknown): SshKeyAddFailure {
  const { fieldErrors, formErrors } = mapProblem(error, createPointers, createFailureTitle(error));
  const fields: Partial<Record<SshKeyAddField, readonly string[]>> = {};
  for (const pointer of createPointers) {
    const violation = fieldErrors.get(pointer);
    if (violation) fields[violationFields[pointer]] = violation;
  }
  return { messages: formErrors, fields: Object.keys(fields).length ? fields : undefined };
}

export function useSshKeys() {
  const { show } = useToasts();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [navigation, setNavigation] = useState<SshKeysNavigation>(firstNavigation);
  const [detail, setDetail] = useState<SshKeyDetailState>({ kind: "closed" });
  const [reviewNotice, setReviewNotice] = useState(false);
  const current = useRef<SshKeysNavigation>(firstNavigation);
  // Opaque cursors live in memory: tokens[i] opens page i + 2.
  const tokens = useRef<string[]>([]);
  const request = useRef<AbortController | null>(null);
  const detailRequest = useRef<AbortController | null>(null);
  const detailId = useRef<string | null>(null);
  const [submitRemove] = useState(() => createSubmitGuard(() => {}));

  const load = useCallback(async (target: SshKeysNavigation) => {
    request.current?.abort();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    request.current = controller;
    setState({ kind: "loading" });
    try {
      const page = await api.listSshKeys({
        page_size: target.pageSize,
        page_token: tokens.current[target.number - 2],
        order_by: target.sort === "name-asc" ? "name asc" : "name desc",
      }, signal);
      signal.throwIfAborted();
      current.current = target;
      setNavigation(target);
      setState({ kind: "ready", page: applyFilter(page, target.filter), navigation: target,
        pending: null, mutationFailure: null });
    } catch (error) {
      if (signal.aborted) return;
      setState({ kind: "error", error });
    }
  }, []);

  useEffect(() => { void load(firstNavigation); return () => request.current?.abort(); }, [load]);
  useEffect(() => () => detailRequest.current?.abort(), []);

  const changeQuery = useCallback((patch: Partial<SshKeysNavigation>) => {
    tokens.current = [];
    void load({ ...current.current, ...patch, number: 1 });
  }, [load]);

  const previousPage = useCallback(() => {
    if (state.kind !== "ready" || state.navigation.number <= 1) return;
    tokens.current.pop();
    void load({ ...state.navigation, number: state.navigation.number - 1 });
  }, [state, load]);

  const nextPage = useCallback(() => {
    if (state.kind !== "ready" || !state.page.next_page_token) return;
    tokens.current.push(state.page.next_page_token);
    void load({ ...state.navigation, number: state.navigation.number + 1 });
  }, [state, load]);

  // G20: one read per opened drawer; a late result from a closed drawer is discarded.
  const openDetail = useCallback((key: SshKey) => {
    detailRequest.current?.abort();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    detailRequest.current = controller;
    detailId.current = key.id;
    setDetail({ kind: "loading" });
    void (async () => {
      try {
        const fresh = await api.getSshKey({ key: key.id }, signal);
        signal.throwIfAborted();
        if (fresh.id !== key.id) throw new ApiError(0);
        setDetail({ kind: "ready", key: fresh });
      } catch (error) {
        if (controller.signal.aborted) return;
        const status = error instanceof ApiError ? error.status : undefined;
        const requestId = error instanceof ApiError ? error.requestId : undefined;
        if (status === 403 || status === 404) {
          setDetail({ kind: "denied", failure: {
            title: "This SSH key is unavailable.",
            instruction: "Close the details and return to your SSH keys.",
            requestId,
          } });
          return;
        }
        setDetail({ kind: "error", key, failure: readFailure(error, "details") });
      }
    })();
  }, []);

  const closeDetail = useCallback(() => {
    detailRequest.current?.abort();
    detailId.current = null;
    setDetail({ kind: "closed" });
  }, []);

  // Read and copy are scoped to the current self list. The detail API rechecks access.
  const canView = (key: SshKey) => state.kind === "ready" && state.page.items.some(row => row.id === key.id);
  const canCopy = canView;

  // The public key is safe to disclose, but the clipboard can still refuse; announce only a
  // settled write and keep the drawer available for a manual retry.
  const copyKey = (key: SshKey) => {
    if (!canCopy(key)) return;
    void (async () => {
      try {
        await navigator.clipboard.writeText(key.public_key);
        show({ tone: "success", message: "Public key copied." });
      } catch {
        show({
          tone: "error",
          message: "Couldn't copy the public key.",
          reason: "Your browser refused clipboard access. Try Copy again.",
        });
      }
    })();
  };

  // This directory reads only the signed-in user's keys. Recheck the selected row and its
  // current tag before sending the self-scoped write. The API enforces access on each request.
  const canRemove = (key: SshKey) => state.kind === "ready" && !!key.etag
    && state.page.items.some(row => row.id === key.id && row.etag === key.etag)
    && !(state.mutationFailure?.forbidden && state.mutationFailure.keyId === key.id);

  // The conditional delete carries the row's etag; a 412 refreshes the list and asks for a
  // review before the next attempt instead of resubmitting automatically.
  async function remove(key: SshKey) {
    if (!canRemove(key)) return true;
    let close = false;
    await submitRemove(async () => {
      setState(previous => previous.kind === "ready"
        ? { ...previous, pending: { action: "delete", keyId: key.id }, mutationFailure: null } : previous);
      try {
        await api.deleteSshKey({ key: key.id, etag: key.etag });
        close = true;
        show({ tone: "success", message: "SSH key removed." });
        if (detailId.current === key.id) closeDetail();
        void load(current.current);
      } catch (error) {
        if (error instanceof ApiError && error.status === 412) {
          close = true;
          setReviewNotice(true);
          void load(current.current);
          return;
        }
        const failure = deleteFailure(error, key.id);
        close = failure.forbidden;
        setState(previous => previous.kind === "ready"
          ? { ...previous, pending: null, mutationFailure: failure } : previous);
      }
    });
    return close;
  }

  // G16: the add-key drawer state. The create keeps the drawer open on refusal so the mapped
  // violations stay beside the fields; success closes it and refreshes the directory.
  const [add, setAdd] = useState<SshKeyAddState>({ open: false, pending: false, failure: null });
  const [submitAdd] = useState(() => createSubmitGuard(() => {}));

  const openAdd = useCallback(() => {
    setAdd({ open: true, pending: false, failure: null });
  }, []);

  const closeAdd = useCallback(() => {
    setAdd(previous => previous.pending ? previous : { open: false, pending: false, failure: null });
  }, []);

  const createKey = useCallback((draft: SshKeyAddDraft) => {
    void submitAdd(async () => {
      setAdd(previous => ({ ...previous, pending: true, failure: null }));
      try {
        await api.createSshKey({
          idempotency_key: crypto.randomUUID(),
          name: draft.name,
          public_key: draft.public_key,
        });
        show({ tone: "success", message: "SSH key added." });
        setAdd({ open: false, pending: false, failure: null });
        void load(current.current);
      } catch (error) {
        setAdd(previous => ({ ...previous, pending: false, failure: createFailure(error) }));
      }
    });
  }, [load, show, submitAdd]);

  const ready = state.kind === "ready" ? state : undefined;
  return {
    page: ready?.page,
    navigation: ready?.navigation ?? navigation,
    loading: state.kind === "loading",
    failure: state.kind === "error" ? readFailure(state.error) : null,
    reviewNotice,
    pending: ready?.pending ?? null,
    mutationFailure: ready?.mutationFailure ?? null,
    detail,
    addOpen: add.open,
    addPending: add.pending,
    addFailure: add.failure,
    onOpenAdd: openAdd,
    onCloseAdd: closeAdd,
    onCreateKey: createKey,
    canView,
    canCopy,
    onViewKey: (key: SshKey) => { if (canView(key)) openDetail(key); },
    onCloseDetail: closeDetail,
    onCopyKey: copyKey,
    canRemove,
    onRemove: remove,
    onRefresh: () => void load(current.current),
    onFilter: (value: string) => changeQuery({ filter: value }),
    onSortChange: (sort: SshKeysNavigation["sort"]) => changeQuery({ sort }),
    onPageSize: (pageSize: number) => changeQuery({ pageSize }),
    onPreviousPage: previousPage,
    onNextPage: nextPage,
    onDismissReview: () => setReviewNotice(false),
  };
}
