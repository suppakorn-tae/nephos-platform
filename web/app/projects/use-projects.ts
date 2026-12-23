// Owns project reads, cursor lifetime, and account-scoped browser history.
import { useCallback, useEffect, useRef, useState } from "react";
import { useToasts } from "../../components/feedback/toast";
import { ApiError, createClient, validId } from "../../data/client";
import type { Project, ProjectList } from "../../data/contract";

const api = createClient();
const firstPage = { number: 1, filter: "", selected: "" };
const filterLimit = 256;
const maxRestoreReads = 10;
const readDeadline = 20_000;
type Navigation = typeof firstPage & { accountId?: string };
type State = { kind: "loading" } | { kind: "error"; error: unknown }
  | { kind: "ready"; accountId: string; page: ProjectList; number: number; pending: boolean };

function readHistory(): Navigation {
  const saved = history.state?.projects;
  if (!saved || !validId(saved.accountId)) return firstPage;
  return {
    accountId: saved.accountId,
    number: Number.isSafeInteger(saved.number) && saved.number > 0 ? saved.number : 1,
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
  const request = useRef<AbortController | null>(null);

  const load = useCallback(async (target: Navigation, reason: "navigate" | "refresh" | "check", restarted = false) => {
    request.current?.abort();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    request.current = controller;
    const startingScope = target;
    if (reason === "navigate") clear();
    setState(previous => previous.kind === "ready" && target.number === previous.number && target.accountId === previous.accountId
      ? { ...previous, pending: true } : { kind: "loading" });

    try {
      const session = await api.getSession(signal);
      signal.throwIfAborted();
      const accountId = session.account.id;
      if (current.current.accountId !== accountId) cursors.current = [];
      if (target.accountId !== accountId) {
        clear();
        cursors.current = [];
        target = { ...firstPage, accountId };
        current.current = target;
        writeHistory(target);
        setNavigation(target);
        setState({ kind: "loading" });
      }

      // Opaque cursors live only in memory. Bound reconstruction on cold navigation.
      const destination = target.number <= cursors.current.length + maxRestoreReads ? target.number : 1;
      const path = cursors.current.slice(0, destination - 1);
      let number = path.length + 1;
      let page = await api.listProjects({ page_size: 25, page_token: path.at(-1) }, signal);
      while (!signal.aborted && number < destination && page.next_page_token) {
        if (path.includes(page.next_page_token)) break;
        path.push(page.next_page_token);
        number++;
        page = await api.listProjects({ page_size: 25, page_token: path.at(-1) }, signal);
      }
      // A cookie can change while the collection request is in flight.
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

      // A same-page refresh may finish after the user has changed its filter or selection.
      const latest = reason !== "navigate" && current.current.accountId === accountId ? current.current : target;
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
      setState({ kind: "ready", accountId, page, number, pending: false });
      if (reason === "refresh" && startingScope.accountId === accountId && startingScope.selected === selected) {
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
      setState({ kind: "error", error });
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
    setFilter(filter: string) { apply({ ...current.current, filter }); },
    select(project: Project) {
      if (current.current.selected === project.id) return;
      clear();
      const filter = matchesProject(project, current.current.filter) ? current.current.filter : "";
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
