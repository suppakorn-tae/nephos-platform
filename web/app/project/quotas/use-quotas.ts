// Loads the scoped quota lines and resolves edit permission from project membership.
import { useEffect, useState } from "react";
import { ApiError, createClient } from "../../../data/client";
import type { Project, QuotaLine } from "../../../data/contract";

const api = createClient();
const readDeadline = 20_000;

type ReadFailure = { title: string; instruction: string; requestId?: string };
export type QuotasState =
  | { kind: "loading" }
  | { kind: "failed"; failure: ReadFailure }
  | {
    kind: "ready";
    project: Pick<Project, "name" | "my_role">;
    lines: readonly QuotaLine[];
    readOnly: boolean;
  };

function readFailure(error: unknown): ReadFailure {
  const status = error instanceof ApiError ? error.status : undefined;
  const requestId = error instanceof ApiError ? error.requestId : undefined;
  if (status === 403 || status === 404) return {
    title: "Project quotas aren’t available to you.",
    instruction: "Check that you have access to this project or return to Projects.",
    requestId,
  };
  if (status === 401) return {
    title: "Your session ended.", instruction: "Sign in again, then retry.", requestId,
  };
  if ((error instanceof Error && error.name === "TimeoutError") || status === 408 || status === 504) return {
    title: "Project quotas took too long to respond.", instruction: "Wait a moment and retry.", requestId,
  };
  if (status === 429) return {
    title: "Too many requests.", instruction: "Wait a moment before retrying.", requestId,
  };
  return {
    title: "Couldn’t load project quotas.",
    instruction: "Retry. If the problem persists, contact your administrator.",
    requestId,
  };
}

export function useQuotas(projectId?: string) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<QuotasState>({ kind: "loading" });

  useEffect(() => {
    if (!projectId) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    const input = { project: projectId };
    void Promise.all([api.getQuotas(input, signal), api.getProjectSummary(input, signal)])
      .then(([quotas, { project, cluster }]) => {
        signal.throwIfAborted();
        if (quotas.project_id.toLowerCase() !== projectId || project.id.toLowerCase() !== projectId) {
          throw new Error("Quota response does not match the selected project");
        }
        setState({ kind: "ready", project, lines: quotas.lines, readOnly: cluster?.status === "read_only" });
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        setState({ kind: "failed", failure: readFailure(error) });
        controller.abort();
      });
    return () => controller.abort();
  }, [projectId, attempt]);

  function retry() {
    setState({ kind: "loading" });
    setAttempt(previous => previous + 1);
  }

  return { state, retry };
}
