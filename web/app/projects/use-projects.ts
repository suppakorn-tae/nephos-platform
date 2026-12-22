// Keep each project page tied to the request that selected it.
import { useEffect, useState } from "react";
import { ApiError, createClient } from "../../data/client";
import type { ProjectList } from "../../data/contract";

const api = createClient();
type State = { kind: "loading" } | { kind: "error"; status: number }
  | { kind: "ready"; accountId: string; page: ProjectList };

export function useProjects() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [tokens, setTokens] = useState<string[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([
      api.getSession(signal),
      api.listProjects({ page_size: 25, page_token: tokens.at(-1) }, signal),
    ]).then(
      ([session, page]) => {
        if (!signal.aborted) setState({ kind: "ready", accountId: session.account.id, page });
      },
      error => {
        if (!signal.aborted) setState({ kind: "error", status: error instanceof ApiError ? error.status : 0 });
      },
    );
    return () => controller.abort();
  }, [tokens]);

  function load(path: string[]) {
    setState({ kind: "loading" });
    setTokens(path);
  }

  return {
    state, number: tokens.length + 1,
    refresh: () => load([]),
    previous: () => load(tokens.slice(0, -1)),
    next: (token: string) => load([...tokens, token]),
  };
}
