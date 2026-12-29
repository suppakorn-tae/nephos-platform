// Owns the A8 admin read and cursor. A45 commands receive rows from this read.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, createClient } from "../../../data/client";
import type { ListStoragePoolsOutput, StoragePool } from "../../../data/contract";

type Read =
  | { kind: "loading" }
  | { kind: "ready"; page: ListStoragePoolsOutput }
  | { kind: "failed"; status?: number; requestId?: string };

type Cursor = { token?: string; offset: number };
const firstPage: Cursor = { offset: 0 };
const api = createClient();
const readTimeout = 20_000;

async function requireAdmin(signal: AbortSignal) {
  const session = await api.getSession(signal);
  if (!session.is_admin) throw new ApiError(403);
}

export function useStoragePools() {
  const [read, setRead] = useState<Read>({ kind: "loading" });
  const [size, setSize] = useState(25);
  const [pages, setPages] = useState<Cursor[]>([firstPage]);
  const [filter, setFilter] = useState("");
  const [node, setNode] = useState("");
  const { token, offset } = pages.at(-1) ?? firstPage;
  const request = useRef<AbortController>(null);

  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readTimeout)]);
    try {
      await requireAdmin(signal);
      const page = await api.listStoragePools({ page_size: size, order_by: "name asc", page_token: token }, signal);
      signal.throwIfAborted();
      setRead({ kind: "ready", page });
      return page;
    } catch (error) {
      if (controller.signal.aborted) return;
      setRead(error instanceof ApiError
        ? { kind: "failed", status: error.status, requestId: error.requestId }
        : { kind: "failed" });
    }
  }, [size, token]);

  useEffect(() => {
    void refresh();
    return () => request.current?.abort();
  }, [refresh]);

  async function refreshForReview(pool: StoragePool, signal: AbortSignal, requireNewVersion: boolean) {
    try {
      await requireAdmin(signal);
      const seen = new Set<string | undefined>();
      // Start from a fresh first page since the pool can move in either direction.
      let pageToken: string | undefined;
      while (!seen.has(pageToken)) {
        seen.add(pageToken);
        const page = await api.listStoragePools({ page_size: size, order_by: "name asc", page_token: pageToken }, signal);
        signal.throwIfAborted();
        const fresh = page.items.find(item => item.id === pool.id && item.etag &&
          (!requireNewVersion || item.etag !== pool.etag));
        if (fresh) {
          if (pageToken === token) setRead({ kind: "ready", page });
          return fresh;
        }
        pageToken = page.next_page_token || undefined;
      }
    } catch (error) {
      // Keep the entry action available for focus return after a transient failure.
      if (!signal.aborted && error instanceof ApiError && [401, 403].includes(error.status)) {
        setRead({ kind: "failed", status: error.status, requestId: error.requestId });
      }
      throw error;
    }
  }

  function replace(pool: StoragePool) {
    request.current?.abort();
    setRead(current => current.kind === "ready" ? { ...current, page: {
      ...current.page, items: current.page.items.map(item => item.id === pool.id ? pool : item),
    } } : current);
  }

  const page = read.kind === "ready" ? read.page : undefined;
  const nodes = new Map(page?.items.map(pool => [pool.node.id, pool.node.name]));
  const activeNode = nodes.has(node) ? node : "";
  const query = filter.trim().toLowerCase();
  const rows = page?.items.filter(pool => pool.name.toLowerCase().includes(query) &&
    (!activeNode || pool.node.id === activeNode)) ?? [];
  const nextToken = page?.next_page_token || undefined;
  const hasNext = !!nextToken && !pages.some(cursor => cursor.token === nextToken);

  return {
    read, rows, filters: { text: filter, node: activeNode, nodes: [...nodes], active: !!(query || activeNode) },
    cursor: { size, offset, pageNumber: pages.length, hasNext },
    setFilter, setNode,
    refresh, refreshForReview, replace,
    resize: (size: number) => {
      setNode("");
      setRead({ kind: "loading" });
      setPages([firstPage]);
      setSize(size);
    },
    previous: () => {
      if (pages.length === 1) return;
      setNode("");
      setRead({ kind: "loading" });
      setPages(pages.slice(0, -1));
    },
    next: () => {
      if (!hasNext || !page) return;
      setNode("");
      setRead({ kind: "loading" });
      setPages([...pages, { token: nextToken, offset: offset + page.items.length }]);
    },
  };
}
