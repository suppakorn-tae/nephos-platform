// Owns the admin overview snapshot and the lifetime of its read.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, createClient } from "../../../data/client";
import type { OverviewState } from "./overview-view";

const api = createClient();
const readDeadline = 20_000;

function readFailure(error: unknown): Extract<OverviewState, { kind: "failed" }> {
  const status = error instanceof ApiError ? error.status : undefined;
  const requestId = error instanceof ApiError ? error.requestId : undefined;
  let title = "Couldn’t load the cluster overview.";
  let instruction = "Check your connection to Nephos and retry.";
  if (status === 401) {
    title = "Your session ended.";
    instruction = "Sign in again, then retry.";
  } else if (status === 403) {
    title = "Only administrators can view the cluster overview.";
    instruction = "Ask an administrator for access, then retry.";
  } else if (status === 429) {
    instruction = "Wait a moment before retrying.";
  } else if (status === 408 || status === 504 || (error instanceof Error && error.name === "TimeoutError")) {
    instruction = "The request timed out. Retry in a moment.";
  } else if (status === 0) {
    instruction = "Nephos returned an invalid response. Retry in a moment.";
  } else if (status) {
    instruction = "Nephos returned HTTP " + status + ". Retry in a moment.";
  }
  return { kind: "failed", title, instruction, requestId };
}

export function useOverview() {
  const [state, setState] = useState<OverviewState>({ kind: "loading" });
  const request = useRef<AbortController | null>(null);

  const onRefresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    setState({ kind: "loading" });
    try {
      // The admin endpoint authorizes the read and supplies one consistent snapshot.
      const value = await api.getClusterOverview(signal);
      signal.throwIfAborted();
      setState({ kind: "ready", value });
    } catch (error) {
      if (!controller.signal.aborted) setState(readFailure(error));
    }
  }, []);

  useEffect(() => {
    void onRefresh();
    return () => request.current?.abort();
  }, [onRefresh]);

  return { state, onRefresh };
}
