// Owns the notification list, its read cursor and the lifetime of account event replay.
import { useCallback, useEffect, useRef, useState } from "react";
import { useToasts } from "../../../components/feedback/toast";
import { ApiError, createClient } from "../../../data/client";
import type { EventEnvelope, Notification, NotificationList } from "../../../data/contract";

const api = createClient();
const deadline = 20_000;
const firstView = "unread";
export type NotificationFilter = "unread" | "all";

type State = {
  filter: NotificationFilter;
  page?: NotificationList;
  loading: boolean;
  failure?: { title: string; instruction: string; requestId?: string };
};

function notificationFrom({ type, data, project_id }: EventEnvelope): Notification | undefined {
  if (type !== "notification.created" || !("id" in data) || typeof data.id !== "number"
      || !Number.isSafeInteger(data.id) || !("title" in data) || typeof data.title !== "string"
      || typeof data.body !== "string" || typeof data.read !== "boolean"
      || typeof data.created_at !== "string" || !Number.isFinite(Date.parse(data.created_at))) return;
  return { ...data, project_id: data.project_id ?? project_id };
}

function mergeRows(items: readonly Notification[], updates: readonly Notification[]) {
  const byId = new Map(items.map(item => [item.id, item]));
  for (const update of updates) {
    const existing = byId.get(update.id);
    byId.set(update.id, existing?.read ? { ...update, read: true } : update);
  }
  return [...byId.values()].sort((left, right) => right.id - left.id);
}

function readFailure(error: unknown) {
  return {
    title: "Couldn't load notifications.",
    instruction: "Retry to refresh your notifications.",
    requestId: error instanceof ApiError ? error.requestId : undefined,
  };
}

export function useNotifications() {
  const { show } = useToasts();
  const [state, setState] = useState<State>({ filter: firstView, loading: true });
  const [projects, setProjects] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [streamReady, setStreamReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [markFailed, setMarkFailed] = useState(false);
  const filter = useRef<NotificationFilter>(firstView);
  const request = useRef<{ controller: AbortController; events: Notification[] } | null>(null);
  const mutation = useRef<AbortController | null>(null);
  const session = useRef<ReturnType<typeof api.getSession> | null>(null);
  const lastSeen = useRef(0);
  const markedThrough = useRef(0);

  const load = useCallback(async (target: NotificationFilter, pageToken?: string) => {
    filter.current = target;
    request.current?.controller.abort();
    const active = { controller: new AbortController(), events: [] as Notification[] };
    request.current = active;
    const signal = AbortSignal.any([active.controller.signal, AbortSignal.timeout(deadline)]);
    setState(previous => ({ filter: target, page: pageToken ? previous.page : undefined, loading: true }));
    try {
      const page = await api.listNotifications({
        unread: target === "unread" ? true : undefined,
        order_by: "id desc",
        page_token: pageToken,
      }, signal);
      signal.throwIfAborted();
      lastSeen.current = Math.max(lastSeen.current, ...page.items.map(item => item.id));
      const through = markedThrough.current;
      const visible = (item: Notification) => target === "all" || (!item.read && item.id > through);
      const items = mergeRows(page.items, active.events);
      const additions = items.length - page.items.length;
      setState(previous => ({
        filter: target,
        loading: false,
        page: {
          ...page,
          items: mergeRows(pageToken ? previous.page?.items ?? [] : [], items)
            .map(item => item.id <= through ? { ...item, read: true } : item).filter(visible),
          total_size: Math.max(page.total_size + additions - items.filter(item => !visible(item)).length, 0),
        },
      }));
      setStreamReady(true);
    } catch (error) {
      if (!active.controller.signal.aborted) {
        setState(previous => ({ ...previous, loading: false, failure: readFailure(error) }));
      }
    } finally {
      if (request.current === active) request.current = null;
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(deadline)]);
    void load(firstView);
    void api.listProjects({ page_size: 100 }, signal).then(page => {
      if (!signal.aborted) setProjects(new Map(page.items.map(project => [project.id, project.name])));
    }).catch(() => { /* The project ID remains available if its name cannot be resolved. */ });
    return () => {
      controller.abort();
      request.current?.controller.abort();
      mutation.current?.abort();
    };
  }, [load]);

  useEffect(() => {
    if (!streamReady) return;
    const lifetime = new AbortController();
    let retry: ReturnType<typeof setTimeout>;
    let fresh = false;

    async function connect(delay = 1_000) {
      const connection = new AbortController();
      const signal = AbortSignal.any([lifetime.signal, connection.signal]);
      let resync = false;
      let received = false;
      try {
        const cursor = fresh && !lastSeen.current ? undefined : String(lastSeen.current);
        fresh = false;
        await api.streamEvents({ last_event_id: cursor }, event => {
          if (signal.aborted) return;
          received = true;
          if (event.type === "resync") {
            resync = true;
            connection.abort();
            return;
          }

          const item = notificationFrom(event);
          if (!item) return;
          // Ascending replay lets the newest displayed ID also deduplicate the replay boundary.
          if (item.id <= lastSeen.current) return;
          lastSeen.current = item.id;
          const row = item.id <= markedThrough.current ? { ...item, read: true } : item;
          if (filter.current === "unread" && row.read) return;
          request.current?.events.push(row);
          setState(previous => previous.page ? {
            ...previous,
            page: {
              ...previous.page,
              items: mergeRows(previous.page.items, [row]),
              total_size: previous.page.total_size + 1,
            },
          } : previous);
        }, signal);
      } catch (error) {
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          request.current?.controller.abort();
          setState({ filter: filter.current, loading: false, failure: readFailure(error) });
          setStreamReady(false);
          return;
        }
      }

      if (lifetime.signal.aborted) return;
      if (resync) {
        // An expired cursor must not cause every fresh connection to resync again.
        lastSeen.current = 0;
        fresh = true;
        await load(filter.current);
      }
      if (lifetime.signal.aborted) return;
      const wait = received ? 1_000 : delay;
      retry = setTimeout(() => void connect(Math.min(wait * 2, 30_000)), wait);
    }

    void connect();
    return () => {
      lifetime.abort();
      clearTimeout(retry);
    };
  }, [load, streamReady]);

  async function markAllRead(throughId: number) {
    if (mutation.current) return;
    const controller = new AbortController();
    mutation.current = controller;
    setPending(true);
    setMarkFailed(false);
    try {
      // The session read seeds the client's CSRF header for this panel's writes.
      session.current ??= api.getSession(AbortSignal.any([controller.signal, AbortSignal.timeout(deadline)]));
      await session.current.catch(() => { /* Let the write report its own failure. */ });
      controller.signal.throwIfAborted();
      await api.markNotificationsRead({ through_id: throughId },
        AbortSignal.any([controller.signal, AbortSignal.timeout(deadline)]));
      controller.signal.throwIfAborted();
      markedThrough.current = Math.max(markedThrough.current, throughId);
      show({ tone: "success", message: "Notifications marked as read." });
      await load(filter.current);
    } catch {
      if (!controller.signal.aborted) setMarkFailed(true);
    } finally {
      mutation.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return {
    ...state,
    projects,
    pending,
    markFailed,
    onFilter: (target: NotificationFilter) => {
      if (filter.current !== target) void load(target);
    },
    onRetry: () => void load(filter.current),
    onMore: () => {
      if (state.page?.next_page_token && !state.loading) void load(filter.current, state.page.next_page_token);
    },
    onMarkRead: (throughId: number) => void markAllRead(throughId),
  };
}
