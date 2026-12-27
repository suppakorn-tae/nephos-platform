// Owns the G17 reads (project summary, cluster status), the live event stream and the
// per-panel retry and stale bookkeeping. The view stays typed props and callbacks only.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ApiError, createClient, validId } from "../../../data/client";
import type { AuditEvent, ClusterStatus, EventEnvelope, ProjectSummary } from "../../../data/contract";
import type {
  DashboardPanel, DashboardPanelFailure, DashboardRole, DashboardSelection, DashboardStream,
} from "./dashboard-view";

const api = createClient();
const readDeadline = 20_000;

// Mirrors the screen copy: timeouts, refusals and connection failures each get retry guidance.
export function readFailure(error: unknown, subject: string): DashboardPanelFailure {
  const status = error instanceof ApiError ? error.status : undefined;
  const requestId = error instanceof ApiError ? error.requestId : undefined;
  if ((error instanceof Error && error.name === "TimeoutError") || status === 408 || status === 504) return {
    title: "The " + subject + " took too long to respond.",
    instruction: "Retry. If the request times out again, contact your administrator.", requestId,
  };
  if (status === 429) return { title: "Too many requests.", instruction: "Wait a moment before retrying.", requestId };
  if (status === 401) return { title: "Your session ended.", instruction: "Sign in again, then retry.", requestId };
  if (status === 403) return {
    title: "You don't have access to the " + subject + ".",
    instruction: "Ask a project owner or administrator to grant access, then retry.", requestId,
  };
  if (status === 0) return {
    title: "Nephos returned an invalid " + subject + " response.",
    instruction: "Retry. If the problem persists, contact your administrator.", requestId,
  };
  if (status) return {
    title: status >= 500 ? "The " + subject + " is unavailable." : "Nephos rejected the " + subject + " request.",
    instruction: "Nephos returned HTTP " + status + ". Retry shortly. If this continues, contact your administrator.",
    requestId,
  };
  return {
    title: "Couldn't reach the " + subject + ".",
    instruction: "Check your connection to Nephos and retry.", requestId,
  };
}

// Owns the dashboard's filtered operation history and discards obsolete reads.
export function useDashboardOperations(projectId: string) {
  const [filter, setFilter] = useState<string | undefined>("running");
  const [read, setRead] = useState<Loaded<import("../../../data/contract").OperationList>>({ kind: "loading" });
  const [revision, setRevision] = useState(0);
  const [token, setToken] = useState<string | undefined>();
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    if (!token) setRead({ kind: "loading" });
    api.listOperations({ project: projectId, state: filter, page_token: token }, signal).then(page => {
      signal.throwIfAborted();
      if (!page.items.every(item => item.project_id == null || item.project_id === projectId)) throw new ApiError(0);
      setRead(previous => token && previous.kind === "value"
        ? { kind: "value", value: { ...page, items: [...previous.value.items, ...page.items] } }
        : { kind: "value", value: page });
    }).catch(error => {
      if (!controller.signal.aborted) setRead({ kind: "failed", failure: readFailure(error, "project operations") });
    });
    return () => controller.abort();
  }, [projectId, filter, token, revision]);
  return {
    filter, read: panelOf(read),
    clearFilter: () => { setRead({ kind: "loading" }); setToken(undefined); setFilter(undefined); },
    retry: () => setRevision(value => value + 1),
    more: (next: string) => setToken(next),
  };
}

type Loaded<T> = { kind: "loading" } | { kind: "value"; value: T; notice?: string }
  | { kind: "failed"; failure: DashboardPanelFailure };

function panelOf<T>(load: Loaded<T>): DashboardPanel<T> {
  if (load.kind === "loading") return { kind: "loading" };
  if (load.kind === "failed") return { kind: "failed", failure: load.failure };
  return load.notice === undefined
    ? { kind: "ready", value: load.value }
    : { kind: "stale", value: load.value, notice: load.notice };
}

function isClusterStatusEvent(value: unknown): value is ClusterStatus {
  return typeof value === "object" && value !== null
    && "status" in value && "quorum" in value && "voters_up" in value && "nodes_up" in value;
}

export function useProjectDashboard() {
  const router = useRouter();
  const projectId = useSearchParams().get("project") ?? "";
  const selected = validId(projectId);
  const selection: DashboardSelection = selected ? { kind: "selected", projectId } : { kind: "missing" };
  const [summary, setSummary] = useState<Loaded<ProjectSummary>>({ kind: "loading" });
  const [cluster, setCluster] = useState<Loaded<ClusterStatus>>({ kind: "loading" });
  const [activity, setActivity] = useState<Loaded<AuditEvent[]>>({ kind: "loading" });
  const [stream, setStream] = useState<DashboardStream>({ kind: "live" });
  const summaryRequest = useRef<AbortController | null>(null);
  const clusterRequest = useRef<AbortController | null>(null);
  const streamRequest = useRef<AbortController | null>(null);
  // A cluster.status frame outranks an in-flight initial read that started before it.
  const lastClusterEventAt = useRef<number | null>(null);
  // A change frame marks reads stale; a read started before the frame must not wipe it.
  const changeNoticeAt = useRef<number | null>(null);

  // The summary read also carries the first recent-activity page; both fail together.
  const loadSummary = useCallback(async () => {
    if (!validId(projectId)) return;
    summaryRequest.current?.abort();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    summaryRequest.current = controller;
    const startedAt = Date.now();
    setSummary({ kind: "loading" });
    try {
      const value = await api.getProjectSummary({ project: projectId }, signal);
      signal.throwIfAborted();
      // A change frame newer than this read's start keeps its stale notice alive.
      const notice = changeNoticeAt.current !== null && changeNoticeAt.current >= startedAt
        ? "A change arrived while this page was open. Refresh to update the counts." : undefined;
      setSummary(notice ? { kind: "value", value, notice } : { kind: "value", value });
      setActivity(notice ? { kind: "value", value: value.recent_activity ?? [], notice } : { kind: "value", value: value.recent_activity ?? [] });
    } catch (error) {
      if (signal.aborted) return;
      const failure = readFailure(error, "project summary");
      setSummary({ kind: "failed", failure });
      setActivity({ kind: "failed", failure });
    }
  }, [projectId]);

  const loadCluster = useCallback(async () => {
    if (!validId(projectId)) return;
    clusterRequest.current?.abort();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    clusterRequest.current = controller;
    const startedAt = Date.now();
    setCluster({ kind: "loading" });
    try {
      const value = await api.getClusterStatus(signal);
      signal.throwIfAborted();
      // Keep the panel on a streamed frame that is newer than this read's start.
      if (lastClusterEventAt.current !== null && lastClusterEventAt.current >= startedAt) return;
      setCluster({ kind: "value", value });
    } catch (error) {
      if (signal.aborted) return;
      setCluster({ kind: "failed", failure: readFailure(error, "cluster status") });
    }
  }, [projectId]);

  // cluster.status frames refresh the cluster panel live; change frames mark reads stale
  // so the user decides when to refetch instead of the stream driving writes or loops.
  const openStream = useCallback(() => {
    if (!validId(projectId)) return;
    streamRequest.current?.abort();
    const controller = new AbortController();
    const signal = controller.signal;
    streamRequest.current = controller;
    setStream({ kind: "live" });
    const onEvent = (event: EventEnvelope) => {
      if (event.type === "cluster.status") {
        if (isClusterStatusEvent(event.data)) {
          lastClusterEventAt.current = Date.parse(event.at);
          setCluster({ kind: "value", value: event.data });
        }
        return;
      }
      if (event.type === "resource.changed" || event.type === "operation.updated") {
        const notice = "A change arrived while this page was open. Refresh to update the counts.";
        changeNoticeAt.current = Date.parse(event.at);
        setSummary(previous => previous.kind === "value" ? { ...previous, notice } : previous);
        setActivity(previous => previous.kind === "value" ? { ...previous, notice } : previous);
      }
    };
    api.streamEvents({ project: projectId }, onEvent, signal).then(() => {
      if (signal.aborted) return;
      setStream({
        kind: "down",
        failure: { title: "Live updates ended.", instruction: "Retry to reopen the event stream." },
      });
    }).catch(error => {
      if (signal.aborted) return;
      setStream({ kind: "down", failure: readFailure(error, "event stream") });
    });
  }, [projectId]);

  useEffect(() => {
    if (!validId(projectId)) return;
    void loadSummary();
    void loadCluster();
    openStream();
    return () => {
      summaryRequest.current?.abort();
      clusterRequest.current?.abort();
      streamRequest.current?.abort();
    };
  }, [projectId, loadSummary, loadCluster, openStream]);

  const summaryValue = summary.kind === "value" ? summary.value : undefined;
  const clusterValue = cluster.kind === "value" ? cluster.value : summaryValue?.cluster;
  const readOnly = clusterValue?.status === "read_only";
  const role: DashboardRole | null = summaryValue?.project.my_role ?? null;

  // Create Orb navigates to the create form; it never mutates from this read-only screen.
  const onCreateOrb = useCallback(() => {
    if (!validId(projectId) || readOnly || role === "viewer") return;
    router.push("/project/orbs/?view=create&project=" + projectId);
  }, [projectId, readOnly, role, router]);

  return {
    selection,
    projectName: summaryValue?.project.name,
    projectDescription: summaryValue?.project.description,
    role,
    readOnly,
    summary: panelOf(summary),
    cluster: panelOf(cluster),
    activity: panelOf(activity),
    stream,
    onRetrySummary: () => void loadSummary(),
    onRetryCluster: () => void loadCluster(),
    // Recent activity has no read of its own in MVP 1; its retry re-reads the summary.
    onRetryActivity: () => void loadSummary(),
    onRetryStream: openStream,
    onCreateOrb,
  };
}
