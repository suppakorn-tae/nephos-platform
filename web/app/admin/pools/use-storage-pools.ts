// Owns the A8 admin read and cursor. A45 commands receive rows from this read.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, createClient } from "../../../data/client";
import type { ListStoragePoolsOutput, StoragePool } from "../../../data/contract";

type Read =
  | { kind: "loading" }
  | { kind: "ready"; page: ListStoragePoolsOutput }
  | { kind: "failed"; status?: number; requestId?: string };

const api = createClient();
const readTimeout = 20_000;

export function useStoragePools() {
  const [read, setRead] = useState<Read>({ kind: "loading" });
  const [size, setSize] = useState(25);
  const [tokens, setTokens] = useState<(string | undefined)[]>([undefined]);
  const token = tokens.at(-1);
  const request = useRef<AbortController>(null);

  const readPage = useCallback(async (keepPageOnFailure: boolean) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readTimeout)]);
    try {
      const session = await api.getSession(signal);
      if (!session.is_admin) throw new ApiError(403);
      const page = await api.listStoragePools({ page_size: size, order_by: "name asc", page_token: token }, signal);
      signal.throwIfAborted();
      setRead({ kind: "ready", page });
      return page;
    } catch (error) {
      if (controller.signal.aborted) return;
      const refused = error instanceof ApiError && [401, 403].includes(error.status);
      // The drawer reports transient refresh failures. Keep its entry action mounted for focus return.
      if (keepPageOnFailure && !refused) return;
      setRead(error instanceof ApiError
        ? { kind: "failed", status: error.status, requestId: error.requestId }
        : { kind: "failed" });
    }
  }, [size, token]);

  const refresh = useCallback(() => readPage(false), [readPage]);

  useEffect(() => {
    void refresh();
    return () => request.current?.abort();
  }, [refresh]);

  function replace(pool: StoragePool) {
    request.current?.abort();
    setRead(current => current.kind === "ready" ? { ...current, page: {
      ...current.page, items: current.page.items.map(item => item.id === pool.id ? pool : item),
    } } : current);
  }

  return {
    read, size, pageNumber: tokens.length,
    refresh, refreshForReview: () => readPage(true), replace,
    resize: (size: number) => {
      setRead({ kind: "loading" });
      setTokens([undefined]);
      setSize(size);
    },
    previous: () => {
      if (tokens.length === 1) return;
      setRead({ kind: "loading" });
      setTokens(tokens.slice(0, -1));
    },
    next: () => {
      if (read.kind !== "ready") return;
      const next = read.page.next_page_token;
      if (!next || tokens.includes(next)) return;
      setRead({ kind: "loading" });
      setTokens([...tokens, next]);
    },
  };
}
