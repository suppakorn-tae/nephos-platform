// Owns the A11 users read, cursor lifetime and every account mutation.
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, createClient } from "../../../data/client";
import type { AdminUser, ListUsersOutput } from "../../../data/contract";
import type {
  UserCreateDraft, UserDraftField, UserEditDraft, UsersKindFilter, UsersMutationAction, UsersMutationFailure,
  UsersNavigation, UsersPending, UsersReadFailure, UsersSort,
} from "./users-view";

const api = createClient();
const readDeadline = 20_000;
const firstNavigation: UsersNavigation = { filter: "", kind: "all", number: 1, pageSize: 25, sort: "name-asc" };

type State = { kind: "loading" } | { kind: "error"; error: unknown }
  | { kind: "ready"; isAdmin: boolean; page: ListUsersOutput; navigation: UsersNavigation;
      pending: UsersPending; mutationFailure: UsersMutationFailure };

// Mirrors the directory copy: timeouts and refusals each get their own retry guidance.
export function readFailure(error: unknown): UsersReadFailure {
  const status = error instanceof ApiError ? error.status : undefined;
  const requestId = error instanceof ApiError ? error.requestId : undefined;
  if ((error instanceof Error && error.name === "TimeoutError") || status === 408 || status === 504) return {
    title: "The user directory took too long to respond.",
    instruction: "Retry. If the request times out again, contact your administrator.", requestId,
  };
  if (status === 429) return { title: "Too many requests.", instruction: "Wait a moment before retrying.", requestId };
  if (status === 401) return { title: "Your session ended.", instruction: "Sign in again, then retry.", requestId };
  if (status === 403) return {
    title: "You don’t have access to the user directory.",
    instruction: "Ask an administrator to grant you access, then retry.", requestId,
  };
  if (status === 0) return {
    title: "Nephos returned an invalid user directory response.",
    instruction: "Retry. If the problem persists, contact your administrator.", requestId,
  };
  if (status) return {
    title: status >= 500 ? "The user directory is unavailable." : "Nephos rejected the directory request.",
    instruction: `Nephos returned HTTP ${status}. Retry shortly. If this continues, contact your administrator.`,
    requestId,
  };
  return {
    title: "Couldn’t reach the user directory.",
    instruction: "Check your connection to Nephos and retry.", requestId,
  };
}

// The API names fields in snake_case; the dialogs attach violations by their draft keys.
const violationFields: Record<string, UserDraftField> = {
  username: "username",
  display_name: "displayName",
  email: "email",
  password: "password",
  new_password: "password",
  max_projects: "maxProjects",
};

// Problem violations become dialog messages; field violations stay attached to their input.
function mutationFailureOf(error: unknown, action: UsersMutationAction, userId?: string): UsersMutationFailure {
  const violations = error instanceof ApiError ? error.violations : [];
  const fields: Partial<Record<UserDraftField, readonly string[]>> = {};
  for (const violation of violations) {
    const field = violation.field ? violationFields[violation.field] : undefined;
    if (!field) continue;
    fields[field] = [...(fields[field] ?? []), violation.message];
  }
  return {
    action,
    userId,
    messages: violations.length ? violations.map(violation => violation.message) : [readFailure(error).title],
    fields: Object.keys(fields).length ? fields : undefined,
  };
}

function numberOf(value: string): number | null {
  const parsed = Number(value);
  return value.trim() !== "" && Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

export function useUsers() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [navigation, setNavigation] = useState<UsersNavigation>(firstNavigation);
  const current = useRef<UsersNavigation>(firstNavigation);
  // Opaque cursors live in memory: tokens[i] opens page i + 2.
  const tokens = useRef<string[]>([]);
  const request = useRef<AbortController | null>(null);

  const load = useCallback(async (target: UsersNavigation) => {
    request.current?.abort();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    request.current = controller;
    setState({ kind: "loading" });
    try {
      const session = await api.getSession(signal);
      signal.throwIfAborted();
      const page = await api.listUsers({
        page_size: target.pageSize,
        page_token: tokens.current[target.number - 2],
        order_by: target.sort === "name-asc" ? "name asc" : "name desc",
        q: target.filter || undefined,
        kind: target.kind === "all" ? undefined : target.kind,
      }, signal);
      signal.throwIfAborted();
      current.current = target;
      setNavigation(target);
      setState({ kind: "ready", isAdmin: session.is_admin, page, navigation: target, pending: null, mutationFailure: null });
    } catch (error) {
      if (signal.aborted) return;
      setState({ kind: "error", error });
    }
  }, []);

  useEffect(() => { void load(firstNavigation); return () => request.current?.abort(); }, [load]);

  const changeQuery = useCallback((patch: Partial<UsersNavigation>) => {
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

  const mutate = useCallback(async (action: UsersMutationAction, userId: string | undefined,
    run: () => Promise<unknown>) => {
    setState(previous => previous.kind === "ready" ? { ...previous, pending: { action, userId }, mutationFailure: null } : previous);
    try {
      await run();
    } catch (error) {
      setState(previous => previous.kind === "ready"
        ? { ...previous, pending: null, mutationFailure: mutationFailureOf(error, action, userId) } : previous);
      return;
    }
    setState(previous => previous.kind === "ready" ? { ...previous, pending: null } : previous);
    void load(current.current);
  }, [load]);

  const create = useCallback((draft: UserCreateDraft) => mutate("create", undefined, () => api.createUser({
    idempotency_key: crypto.randomUUID(),
    username: draft.username,
    display_name: draft.displayName,
    email: draft.email || undefined,
    password: draft.password,
    is_admin: draft.isAdmin,
    max_projects: numberOf(draft.maxProjects),
  })), [mutate]);

  const edit = useCallback((user: AdminUser, draft: UserEditDraft) => mutate("edit", user.id, () => api.updateUser({
    user: user.id,
    display_name: draft.displayName,
    email: draft.email || null,
    max_projects: numberOf(draft.maxProjects),
  })), [mutate]);

  const resetPassword = useCallback((user: AdminUser, newPassword: string) => mutate("reset", user.id,
    () => api.resetUserPassword({ user: user.id, new_password: newPassword })), [mutate]);

  const setDisabled = useCallback((user: AdminUser, disabled: boolean) => mutate("disable", user.id,
    () => api.updateUser({ user: user.id, disabled })), [mutate]);

  const remove = useCallback((user: AdminUser) => mutate("delete", user.id,
    () => api.deleteUser({ user: user.id })), [mutate]);

  const ready = state.kind === "ready" ? state : undefined;
  return {
    navigation: ready?.navigation ?? navigation,
    page: ready?.page,
    isAdmin: ready?.isAdmin ?? false,
    loading: state.kind === "loading",
    failure: state.kind === "error" ? readFailure(state.error) : undefined,
    pending: ready?.pending ?? null,
    mutationFailure: ready?.mutationFailure ?? null,
    refresh: () => void load(current.current),
    setFilter: (value: string) => changeQuery({ filter: value }),
    setKind: (kind: UsersKindFilter) => changeQuery({ kind }),
    setSort: (sort: UsersSort) => changeQuery({ sort }),
    setPageSize: (pageSize: number) => changeQuery({ pageSize }),
    previousPage,
    nextPage,
    create,
    edit,
    resetPassword,
    setDisabled,
    remove,
  };
}
