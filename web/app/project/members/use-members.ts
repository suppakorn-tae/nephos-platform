// Owns the O10 member list read, its cursor lifetime and the optional project identity
// copy. The screen stays viewer-only: no member mutation lives here.
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ApiError, createClient, validId } from "../../../data/client";
import type { MemberList } from "../../../data/contract";
import type {
  MembersNavigation, MembersReadFailure, MembersRoleFilter, MembersSelection, MembersSort,
} from "./members-view";

const api = createClient();
const readDeadline = 20_000;
const firstNavigation: MembersNavigation = { filter: "", role: "all", number: 1, pageSize: 25, sort: "name-asc" };

type State = { kind: "loading" } | { kind: "error"; error: unknown }
  | { kind: "ready"; page: MemberList; navigation: MembersNavigation };

// Mirrors the directory copy: timeouts, refusals and connection failures each get retry guidance.
export function readFailure(error: unknown): MembersReadFailure {
  const status = error instanceof ApiError ? error.status : undefined;
  const requestId = error instanceof ApiError ? error.requestId : undefined;
  if ((error instanceof Error && error.name === "TimeoutError") || status === 408 || status === 504) return {
    title: "The member list took too long to respond.",
    instruction: "Retry. If the request times out again, contact your administrator.", requestId,
  };
  if (status === 429) return { title: "Too many requests.", instruction: "Wait a moment before retrying.", requestId };
  if (status === 401) return { title: "Your session ended.", instruction: "Sign in again, then retry.", requestId };
  if (status === 403) return {
    title: "You don’t have access to the project members.",
    instruction: "Ask a project owner or administrator to grant access, then retry.", requestId,
  };
  if (status === 0) return {
    title: "Nephos returned an invalid member response.",
    instruction: "Retry. If the problem persists, contact your administrator.", requestId,
  };
  if (status) return {
    title: status >= 500 ? "The member list is unavailable." : "Nephos rejected the member request.",
    instruction: `Nephos returned HTTP ${status}. Retry shortly. If this continues, contact your administrator.`,
    requestId,
  };
  return {
    title: "Couldn’t reach the member list.",
    instruction: "Check your connection to Nephos and retry.", requestId,
  };
}

// listMembers has no q parameter, so the text filter narrows each loaded page in the owner.
function matchesFilter(member: MemberList["items"][number], filter: string) {
  const needle = filter.trim().toLowerCase();
  if (!needle) return true;
  const { account } = member;
  return account.display_name.toLowerCase().includes(needle) || account.username.toLowerCase().includes(needle);
}

// Without a filter the server page stays untouched so the range keeps the server total;
// a filter narrows the loaded page and reports the rows it keeps.
function applyFilter(page: MemberList, filter: string): MemberList {
  if (!filter.trim()) return page;
  const items = page.items.filter(member => matchesFilter(member, filter));
  return { ...page, items, total_size: items.length };
}

export function useMembers() {
  const projectId = useSearchParams().get("project") ?? "";
  const selection: MembersSelection = validId(projectId)
    ? { kind: "selected", projectId } : { kind: "missing" };
  const [state, setState] = useState<State>({ kind: "loading" });
  const [navigation, setNavigation] = useState<MembersNavigation>(firstNavigation);
  const [projectName, setProjectName] = useState<string | undefined>(undefined);
  const current = useRef<MembersNavigation>(firstNavigation);
  // Opaque cursors live in memory: tokens[i] opens page i + 2.
  const tokens = useRef<string[]>([]);
  const request = useRef<AbortController | null>(null);
  const identityRequest = useRef<AbortController | null>(null);

  const load = useCallback(async (target: MembersNavigation) => {
    if (!validId(projectId)) return;
    request.current?.abort();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    request.current = controller;
    setState({ kind: "loading" });
    try {
      const page = await api.listMembers({
        project: projectId,
        page_size: target.pageSize,
        page_token: tokens.current[target.number - 2],
        order_by: target.sort === "name-asc" ? "name asc" : "name desc",
        role: target.role === "all" ? undefined : target.role,
      }, signal);
      signal.throwIfAborted();
      current.current = target;
      setNavigation(target);
      setState({ kind: "ready", page: applyFilter(page, target.filter), navigation: target });
    } catch (error) {
      if (signal.aborted) return;
      setState({ kind: "error", error });
    }
  }, [projectId]);

  // The project name is copy only: a failed identity read leaves the table independent.
  const loadIdentity = useCallback(async () => {
    if (!validId(projectId)) return;
    identityRequest.current?.abort();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    identityRequest.current = controller;
    try {
      const summary = await api.getProjectSummary({ project: projectId }, signal);
      signal.throwIfAborted();
      setProjectName(summary.project.name);
    } catch {
      if (!signal.aborted) setProjectName(undefined);
    }
  }, [projectId]);

  useEffect(() => {
    setProjectName(undefined);
    tokens.current = [];
    setState({ kind: "loading" });
    if (validId(projectId)) {
      void load(firstNavigation);
      void loadIdentity();
    }
    return () => { request.current?.abort(); identityRequest.current?.abort(); };
  }, [projectId, load, loadIdentity]);

  const changeQuery = useCallback((patch: Partial<MembersNavigation>) => {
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

  const ready = state.kind === "ready" ? state : undefined;
  return {
    selection,
    projectName,
    page: ready?.page,
    navigation: ready?.navigation ?? navigation,
    loading: state.kind === "loading" && selection.kind === "selected",
    failure: state.kind === "error" ? readFailure(state.error) : null,
    onRefresh: () => void load(current.current),
    onFilter: (value: string) => changeQuery({ filter: value }),
    onRoleChange: (role: MembersRoleFilter) => changeQuery({ role }),
    onSortChange: (sort: MembersSort) => changeQuery({ sort }),
    onPageSize: (pageSize: number) => changeQuery({ pageSize }),
    onPreviousPage: previousPage,
    onNextPage: nextPage,
  };
}
