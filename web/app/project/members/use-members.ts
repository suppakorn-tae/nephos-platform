// Owns scoped member reads, cursor navigation and O12 writes.
import { useCallback, useEffect, useRef, useState } from "react";
import { useToasts } from "../../../components/feedback/toast";
import { ApiError, createClient, validId } from "../../../data/client";
import type { Member, MemberList, Role } from "../../../data/contract";
import type {
  MemberAction, MemberDraft, MembersActions, MembersNavigation, MembersReadFailure,
  MembersRoleFilter, MembersSelection, MembersSort,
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

function writeFailure(error: unknown, action: MemberAction) {
  const status = error instanceof ApiError ? error.status : undefined;
  if (status === 422) return action === "role"
    ? "Promote another member to owner before changing the role of the last owner."
    : "Promote another member to owner before removing the last owner.";
  if (status === 401) return "Your session ended. Sign in again, then retry.";
  if (status === 403) return "Only project owners can change roles or remove members.";
  if (status === 404) return "This membership is unavailable. Refresh the member list.";
  return action === "role" ? "Couldn’t change the role. Try again shortly."
    : "Couldn’t remove the member. Try again shortly.";
}

async function findMember(project: string, account: string, signal: AbortSignal) {
  let token: string | undefined;
  do {
    const page = await api.listMembers({ project, page_size: 100, page_token: token }, signal);
    const member = page.items.find(item => item.account.id === account);
    if (member) return member;
    token = page.next_page_token ?? undefined;
  } while (token);
}

export function useMembers(projectId: string) {
  const selection: MembersSelection = validId(projectId)
    ? { kind: "selected", projectId } : { kind: "missing" };
  const { show } = useToasts();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [navigation, setNavigation] = useState<MembersNavigation>(firstNavigation);
  const [projectName, setProjectName] = useState<string | undefined>(undefined);
  const [canManage, setCanManage] = useState(false);
  const [draft, setDraft] = useState<MemberDraft>();
  const [lastOwner, setLastOwner] = useState<{ owner?: Member; role: Role }>();
  const [pending, setPending] = useState(false);
  const [messages, setMessages] = useState<string[]>([]);
  const current = useRef<MembersNavigation>(firstNavigation);
  // Opaque cursors live in memory: tokens[i] opens page i + 2.
  const tokens = useRef<string[]>([]);
  const request = useRef<AbortController | null>(null);
  const identityRequest = useRef<AbortController | null>(null);
  const mutation = useRef<AbortController | null>(null);
  const session = useRef<ReturnType<typeof api.getSession> | null>(null);

  const load = useCallback(async (target: MembersNavigation, keepPage = false) => {
    if (!validId(projectId)) return;
    request.current?.abort();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    request.current = controller;
    if (!keepPage) setState({ kind: "loading" });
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
      setState({ kind: "ready", page, navigation: target });
      return page;
    } catch (error) {
      if (!controller.signal.aborted && !keepPage) setState({ kind: "error", error });
    }
  }, [projectId]);

  // The summary supplies both the project name and the current user's role.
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
      setCanManage(summary.project.id === projectId && summary.project.my_role === "owner");
    } catch {
      if (!controller.signal.aborted) setCanManage(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (validId(projectId)) {
      void load(firstNavigation);
      void loadIdentity();
    }
    return () => {
      request.current?.abort();
      identityRequest.current?.abort();
      mutation.current?.abort();
    };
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

  function openRemove(member: Member) {
    if (!canManage || mutation.current) return;
    setMessages([]);
    setDraft({ kind: "remove", member, role: member.role });
  }

  function closeAction() {
    if (!mutation.current) setDraft(undefined);
  }

  const canSubmit = canManage && !!draft && (draft.kind === "remove"
    || (!!draft.member.etag && draft.role !== draft.member.role));

  async function submitAction(draft: MemberDraft) {
    if (!canManage || state.kind !== "ready" || mutation.current) return;
    const { kind, member, role } = draft;
    const account = member.account.id;
    const controller = new AbortController();
    const signal = () => AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    request.current?.abort();
    mutation.current = controller;
    setPending(true);
    if (kind === "remove") setMessages([]);
    try {
      // The session read seeds the client's CSRF header for this mount's writes.
      session.current ??= api.getSession(signal());
      const signedIn = await session.current.catch(() => undefined);
      controller.signal.throwIfAborted();
      let saved: Member | undefined;
      if (kind === "role" && member.etag) {
        saved = await api.changeMemberRole({ project: projectId, account, role, etag: member.etag }, signal());
      } else if (kind === "remove") {
        await api.removeMember({ project: projectId, account }, signal());
      }
      controller.signal.throwIfAborted();

      const replacement = saved && (state.navigation.role === "all" || saved.role === state.navigation.role)
        ? [saved] : [];
      const items = state.page.items.flatMap(item => item.account.id === account ? replacement : [item]);
      setState({ ...state, page: { ...state.page, items,
        total_size: state.page.total_size - (state.page.items.length - items.length) } });
      setDraft(undefined);
      show({ tone: "success", message: saved ? `Role changed for ${saved.account.display_name}.`
        : `${member.account.display_name} was removed from ${projectName ?? "the project"}.` });

      if (!signedIn || signedIn.account.id === account) {
        setCanManage(false);
        void loadIdentity();
      }
      if (!saved && signedIn?.account.id === account) {
        void load(firstNavigation);
      } else if (items.length < state.page.items.length && state.page.next_page_token) {
        // A row leaving this page can change the next cursor and free room for another row.
        void load(state.navigation, true);
      } else if (!items.length && state.navigation.number > 1) {
        previousPage();
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 403) setCanManage(false);
      if (kind === "role" && error instanceof ApiError && error.status === 422) {
        const refreshed = await load(current.current, true);
        if (controller.signal.aborted) return;
        let owner = refreshed?.items.find(item => item.account.id === account);
        if (refreshed && !owner) owner = await findMember(projectId, account, signal()).catch(() => undefined);
        if (controller.signal.aborted) return;
        setDraft(undefined);
        setMessages([]);
        setLastOwner({ owner: owner?.role === "owner" ? owner : undefined, role });
        return;
      }
      let message = writeFailure(error, kind);
      if (kind === "role" && error instanceof ApiError && error.status === 412) {
        const refreshed = await load(current.current, true);
        if (controller.signal.aborted) return;
        let latest = refreshed?.items.find(item => item.account.id === account);
        if (refreshed && !latest) {
          // A concurrent role change can move the member out of the current filtered page.
          latest = await findMember(projectId, account, signal()).catch(() => undefined);
          if (controller.signal.aborted) return;
        }
        setDraft({ ...draft, member: latest ?? { ...member, etag: undefined } });
        message = latest?.etag
          ? "This membership changed. Review the current role before trying again."
          : "Couldn’t refresh this membership. Refresh the member list.";
      }
      setMessages(error instanceof ApiError && error.requestId ? [message, `Request ID ${error.requestId}`] : [message]);
    } finally {
      mutation.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  function changeRole(member: Member, role: Role) {
    if (!canManage || state.kind !== "ready" || mutation.current || !member.etag || role === member.role) return;
    const change: MemberDraft = { kind: "role", member, role };
    setMessages([]);
    setDraft(change);
    void submitAction(change);
  }

  async function confirmAction() {
    if (canSubmit && draft) await submitAction(draft);
  }

  const actions: MembersActions = {
    canManage, draft, pending, canSubmit, messages, lastOwner,
    onCloseLastOwner: () => setLastOwner(undefined),
    onOpenRemove: openRemove, onClose: closeAction, onChangeRole: changeRole, onConfirm: confirmAction,
  };

  const ready = state.kind === "ready" ? state : undefined;
  return {
    selection,
    projectName,
    page: ready && applyFilter(ready.page, ready.navigation.filter),
    actions,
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
