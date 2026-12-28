// Owns the A8 admin read and cursor. A45 commands receive rows from this read.
import { useEffect, useState } from "react";
import { ApiError, createClient } from "../../../data/client";
import type { ListStoragePoolsOutput } from "../../../data/contract";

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
  const [attempt, setAttempt] = useState(0);
  const token = tokens.at(-1);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readTimeout)]);
    void (async () => {
      try {
        const session = await api.getSession(signal);
        if (!session.is_admin) throw new ApiError(403);
        const page = await api.listStoragePools({ page_size: size, order_by: "name asc", page_token: token }, signal);
        signal.throwIfAborted();
        setRead({ kind: "ready", page });
      } catch (error) {
        if (controller.signal.aborted) return;
        setRead(error instanceof ApiError
          ? { kind: "failed", status: error.status, requestId: error.requestId }
          : { kind: "failed" });
      }
    })();
    return () => controller.abort();
  }, [attempt, size, token]);

  return {
    read, size, pageNumber: tokens.length,
    refresh: () => { setAttempt(value => value + 1); },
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
