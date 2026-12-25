// Owns project reads, cursor lifetime, and account-scoped browser history.
import { useCallback, useEffect, useRef, useState } from "react";
import { useToasts } from "../../components/feedback/toast";
import { ApiError, createClient, validId } from "../../data/client";
import type { Me, Project, ProjectList, Session } from "../../data/contract";

const api = createClient();
export const sortOptions = {
  "created_at desc": "Newest first",
  "created_at asc": "Oldest first",
  "name asc": "Name A–Z",
  "name desc": "Name Z–A",
};
type Sort = keyof typeof sortOptions;
export const pageSizes = [10, 25, 50] as const;
const firstPage = { number: 1, pageSize: 25, filter: "", selected: "", sort: "created_at desc" as Sort };
const filterLimit = 256;
const maxRestoreReads = 10;
const readDeadline = 20_000;
type Navigation = typeof firstPage & { accountId?: string };
type State = { kind: "loading" } | { kind: "error"; error: unknown }
  | { kind: "ready"; accountId: string; isAdmin: Session["is_admin"]; policy?: Me; page: ProjectList; number: number; pending: boolean };

function readHistory(): Navigation {
  const saved = history.state?.projects;
  if (!saved || !validId(saved.accountId)) return firstPage;
  return {
    accountId: saved.accountId,
    sort: typeof saved.sort === "string" && Object.hasOwn(sortOptions, saved.sort) ? saved.sort : firstPage.sort,
    number: Number.isSafeInteger(saved.number) && saved.number > 0 ? saved.number : 1,
    pageSize: pageSizes.includes(saved.pageSize) ? saved.pageSize : firstPage.pageSize,
    filter: typeof saved.filter === "string" ? saved.filter.slice(0, filterLimit) : "",
    selected: validId(saved.selected) ? saved.selected : "",
  };
}

function writeHistory(navigation: Navigation, push = false) {
  const next = { ...history.state, projects: navigation };
  if (push) history.pushState(next, "");
  else history.replaceState(next, "");
}

export function matchesProject(project: Project, filter: string) {
  const query = filter.trim().toLowerCase();
  return project.name.includes(query) || project.my_role?.includes(query)
    || project.created_by?.name.toLowerCase().includes(query);
}

export function useProjects() {
  const { clear, show } = useToasts();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [navigation, setNavigation] = useState<Navigation>(firstPage);
  const current = useRef<Navigation>(firstPage);
  const cursors = useRef<string[]>([]);
  const editedFilter = useRef<string | undefined>(undefined);
  const request = useRef<AbortController | null>(null);
  const projectScopeVersion = useRef(0);

  const load = useCallback(async (target: Navigation, reason: "navigate" | "refresh" | "check", restarted = false) => {
    request.current?.abort();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    request.current = controller;
    editedFilter.current = undefined;
    const sameQuery = target.sort === current.current.sort && target.pageSize === current.current.pageSize;
    if (!sameQuery) cursors.current = [];
    const startingScope = target;
    const startingProjectVersion = projectScopeVersion.current;
    if (reason === "navigate") clear();
    setState(previous => previous.kind === "ready" && sameQuery
      && target.number === previous.number && target.accountId === previous.accountId
      ? { ...previous, pending: true } : { kind: "loading" });

    try {
      const session = await api.getSession(signal);
      signal.throwIfAborted();
      const accountId = session.account.id;
      if (current.current.accountId !== accountId) cursors.current = [];
      if (target.accountId !== accountId) {
        clear();
        cursors.current = [];
        if (target.accountId || current.current.accountId) editedFilter.current = undefined;
        target = { ...firstPage, accountId, filter: editedFilter.current ?? "" };
        current.current = target;
        writeHistory(target);
        setNavigation(target);
        setState({ kind: "loading" });
      } else if (reason === "navigate" && current.current !== target) {
        current.current = { ...target, filter: editedFilter.current ?? target.filter };
        setNavigation(current.current);
      }

      // Opaque cursors live only in memory. Bound reconstruction on cold navigation.
      const destination = target.number <= cursors.current.length + maxRestoreReads ? target.number : 1;
      const path = cursors.current.slice(0, destination - 1);
      let number = path.length + 1;
      const readPage = () => api.listProjects({ page_size: target.pageSize, order_by: target.sort, page_token: path.at(-1) }, signal);
      let page = await readPage();
      while (!signal.aborted && number < destination && page.next_page_token) {
        if (path.includes(page.next_page_token)) break;
        path.push(page.next_page_token);
        number++;
        page = await readPage();
      }
      // A policy read can fail independently of the directory. Creation stays unavailable.
      const policy = await api.getMe(signal).catch(() => undefined);
      // A cookie can change while the directory and account requests are in flight.
      signal.throwIfAborted();
      const verified = await api.getSession(signal);
      signal.throwIfAborted();
      if (verified.account.id !== accountId) {
        clear();
        cursors.current = [];
        current.current = firstPage;
        writeHistory(firstPage);
        setNavigation(firstPage);
        if (restarted) {
          setState({ kind: "error", error: new ApiError(401) });
          return;
        }
        setState({ kind: "loading" });
        void load(firstPage, "check", true);
        return;
      }

      // Keep edits made while the page or its final session check was in flight.
      const latest = current.current;
      const selected = page.items.some(project => project.id === latest.selected) ? latest.selected : "";
      if (selected !== latest.selected) clear();
      const next = { ...latest, accountId, number, selected };
      const knownNext = cursors.current[number - 1];
      if (cursors.current.length < path.length || knownNext !== page.next_page_token) {
        cursors.current = page.next_page_token ? [...path, page.next_page_token] : path;
      }
      current.current = next;
      writeHistory(next);
      setNavigation(next);
      setState({
        kind: "ready", accountId, isAdmin: verified.is_admin,
        policy: policy?.account.id === accountId ? policy : undefined, page, number, pending: false,
      });
      if (startingProjectVersion !== projectScopeVersion.current) return;
      if (number !== target.number) {
        show({ tone: "info", message: `Couldn’t restore page ${target.number}. Showing page ${number}.` });
      } else if (reason === "refresh" && startingScope.accountId === accountId && startingScope.selected === selected) {
        show({ tone: "success", message: "Projects refreshed." });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      clear();
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        cursors.current = [];
        current.current = firstPage;
        writeHistory(firstPage);
        setNavigation(firstPage);
      }
      setState({ kind: "error", error: signal.aborted ? signal.reason : error });
    } finally {
      if (request.current === controller) request.current = null;
    }
  }, [clear, show]);

  useEffect(() => {
    const restore = () => { void load(readHistory(), "navigate"); };
    const revalidate = () => {
      if (document.visibilityState === "visible" && !request.current) void load(current.current, "check");
    };
    const resume = (event: PageTransitionEvent) => {
      if (event.persisted) restore();
    };
    restore();
    window.addEventListener("popstate", restore);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", revalidate);
    return () => {
      request.current?.abort();
      request.current = null;
      clear();
      window.removeEventListener("popstate", restore);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", revalidate);
    };
  }, [clear, load]);

  function apply(next: Navigation, push = false) {
    current.current = next;
    writeHistory(next, push);
    setNavigation(next);
  }

  return {
    state, navigation, filterLimit,
    refresh() { if (!request.current) void load(current.current, state.kind === "ready" ? "refresh" : "check"); },
    setFilter(filter: string) {
      if (request.current) editedFilter.current = filter;
      apply({ ...current.current, filter });
    },
    setSort(sort: string) {
      if (request.current || !Object.hasOwn(sortOptions, sort) || sort === current.current.sort) return;
      const next = { ...current.current, number: 1, sort: sort as Sort };
      void load(next, "navigate");
      apply(next, true);
    },
    setPageSize(pageSize: number) {
      if (request.current || !pageSizes.some(size => size === pageSize) || pageSize === current.current.pageSize) return;
      const next = { ...current.current, number: 1, pageSize };
      void load(next, "navigate");
      apply(next, true);
    },
    select(project: Project) {
      const filter = matchesProject(project, current.current.filter) ? current.current.filter : "";
      if (current.current.selected === project.id && filter === current.current.filter) return;
      if (current.current.selected !== project.id) projectScopeVersion.current++;
      clear();
      apply({ ...current.current, filter, selected: project.id }, true);
    },
    changePage(number: number, token?: string) {
      if (request.current || number === current.current.number) return;
      if (token && cursors.current[number - 2] !== token) {
        cursors.current = [...cursors.current.slice(0, number - 2), token];
      }
      const next = { ...current.current, number, selected: "" };
      apply(next, true);
      void load(next, "navigate");
    },
  };
}
