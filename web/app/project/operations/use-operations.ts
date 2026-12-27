// Owns the scoped G23 collection, selected operation and cancellation requests.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, createClient } from "../../../data/client";
import type { Operation, OperationList } from "../../../data/contract";

const api = createClient();
const deadline = 20_000;

export type OperationsFailure = { title: string; instruction: string; requestId?: string };
export type OperationRead<T> =
  | { kind: "loading" }
  | { kind: "ready"; value: T }
  | { kind: "failed"; failure: OperationsFailure };

function failure(error: unknown, title: string): OperationsFailure {
  const status = error instanceof ApiError ? error.status : undefined;
  const requestId = error instanceof ApiError ? error.requestId : undefined;
  if (status === 401) return { title: "Your session ended.", instruction: "Sign in again to continue.", requestId };
  if (status === 403 || status === 404) {
    return { title, instruction: "Check that you still have access to this project and operation.", requestId };
  }
  return { title, instruction: "Try again shortly.", requestId };
}

function requestSignal(controller: AbortController) {
  return AbortSignal.any([controller.signal, AbortSignal.timeout(deadline)]);
}

function inProject(operation: Operation, projectId: string) {
  return operation.project_id === undefined || operation.project_id === projectId;
}

export function useOperations(projectId: string | undefined, ownerMayCancel: boolean) {
  const [ownerRevoked, setOwnerRevoked] = useState(false);
  const canCancel = ownerMayCancel && !ownerRevoked;
  const [stateFilter, setStateFilter] = useState<Operation["state"] | "">("");
  const [list, setList] = useState<OperationRead<OperationList>>({ kind: "loading" });
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailure, setMoreFailure] = useState<OperationsFailure>();
  const [detail, setDetail] = useState<{ id: string; read: OperationRead<Operation> }>();
  const [cancelPending, setCancelPending] = useState(false);
  const [cancelFailure, setCancelFailure] = useState<OperationsFailure>();
  const [cancelRefused, setCancelRefused] = useState(false);
  const listRequest = useRef<AbortController | null>(null);
  const detailRequest = useRef<AbortController | null>(null);
  const cancelRequest = useRef<AbortController | null>(null);

  const loadList = useCallback(async (token?: string) => {
    if (!projectId || listRequest.current) return;
    const controller = new AbortController();
    listRequest.current = controller;
    if (token) {
      setLoadingMore(true);
      setMoreFailure(undefined);
    } else {
      setList({ kind: "loading" });
    }
    const signal = requestSignal(controller);
    try {
      const page = await api.listOperations({ project: projectId, page_token: token, state: stateFilter || undefined }, signal);
      signal.throwIfAborted();
      if (!page.items.every(operation => inProject(operation, projectId))) throw new ApiError(0);
      setList(previous => {
        if (!token || previous.kind !== "ready") return { kind: "ready", value: page };
        const items = new Map(previous.value.items.map(operation => [operation.id, operation]));
        for (const operation of page.items) if (!items.has(operation.id)) items.set(operation.id, operation);
        return { kind: "ready", value: { ...page, items: [...items.values()] } };
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      const issue = failure(error, "Couldn’t load project operations.");
      if (token) setMoreFailure(issue);
      else setList({ kind: "failed", failure: issue });
    } finally {
      if (listRequest.current === controller) {
        listRequest.current = null;
        setLoadingMore(false);
      }
    }
  }, [projectId, stateFilter]);

  useEffect(() => {
    void loadList();
    return () => {
      listRequest.current?.abort();
      listRequest.current = null;
    };
  }, [loadList]);

  useEffect(() => () => {
    detailRequest.current?.abort();
    cancelRequest.current?.abort();
  }, []);

  function updateRow(operation: Operation) {
    setList(previous => previous.kind === "ready" ? {
      kind: "ready",
      value: { ...previous.value, items: previous.value.items.map(row => row.id === operation.id ? operation : row) },
    } : previous);
  }

  async function loadDetail(id: string) {
    if (!projectId) return;
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setDetail({ id, read: { kind: "loading" } });
    const signal = requestSignal(controller);
    try {
      const operation = await api.getOperation({ operation: id }, signal);
      signal.throwIfAborted();
      if (operation.id !== id || !inProject(operation, projectId)) throw new ApiError(404);
      updateRow(operation);
      setDetail({ id, read: { kind: "ready", value: operation } });
      return true;
    } catch (error) {
      if (controller.signal.aborted) return false;
      setDetail({ id, read: { kind: "failed", failure: failure(error, "Couldn’t load this operation.") } });
    }
  }

  async function cancelOperation() {
    if (!projectId || !canCancel || cancelRequest.current || detail?.read.kind !== "ready"
      || detail.read.value.state !== "queued") return;
    const id = detail.id;
    const controller = new AbortController();
    cancelRequest.current = controller;
    setCancelPending(true);
    setCancelFailure(undefined);
    let submitted = false;
    try {
      const signal = requestSignal(controller);
      // Recheck the owner role and seed the generated client's CSRF header.
      const [, summary] = await Promise.all([
        api.getSession(signal),
        api.getProjectSummary({ project: projectId }, signal),
      ]);
      signal.throwIfAborted();
      if (summary.project.id !== projectId || summary.project.my_role !== "owner") {
        setOwnerRevoked(true);
        throw new ApiError(403);
      }
      submitted = true;
      const operation = await api.cancelOperation({ operation: id }, signal);
      signal.throwIfAborted();
      if (operation.id !== id || !inProject(operation, projectId) || operation.state !== "cancelled") {
        throw new ApiError(0);
      }
      updateRow(operation);
      setDetail({ id, read: { kind: "ready", value: operation } });
    } catch (error) {
      if (controller.signal.aborted) return;
      const refused = submitted && error instanceof ApiError && error.status === 409;
      if (!refused) setCancelFailure(failure(error, "Couldn’t cancel the operation."));
      if (submitted) {
        const refreshed = await loadDetail(id);
        if (refused && refreshed && !controller.signal.aborted) setCancelRefused(true);
      }
    } finally {
      if (!controller.signal.aborted) {
        cancelRequest.current = null;
        setCancelPending(false);
      }
    }
  }

  const nextToken = list.kind === "ready" ? list.value.next_page_token : undefined;
  return {
    list, loadingMore, moreFailure, detail, canCancel, cancelPending, cancelFailure, cancelRefused, stateFilter,
    onStateFilter: (state: Operation["state"] | "") => {
      if (state === stateFilter) return;
      listRequest.current?.abort();
      listRequest.current = null;
      setLoadingMore(false);
      setMoreFailure(undefined);
      setList({ kind: "loading" });
      setStateFilter(state);
    },
    onDismissRefusal: () => setCancelRefused(false),
    onRetryList: () => void loadList(),
    onMore: nextToken ? () => void loadList(nextToken) : undefined,
    onOpen: (id: string) => {
      setCancelFailure(undefined);
      setCancelRefused(false);
      void loadDetail(id);
    },
    onBack: () => {
      if (cancelRequest.current) return;
      detailRequest.current?.abort();
      setCancelRefused(false);
      setDetail(undefined);
    },
    onCancelOperation: cancelOperation,
  };
}
