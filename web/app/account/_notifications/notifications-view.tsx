// Renders G11 from authorized rows and emits the visible read boundary to its owner.
import { Alert } from "../../../components/feedback/alert.tsx";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state.tsx";
import { Button } from "../../../components/ui/button.tsx";
import type { NotificationList } from "../../../data/contract.ts";
import type { NotificationFilter } from "./use-notifications.ts";
import "./notifications.css";

type Props = {
  titleId: string;
  filter: NotificationFilter;
  page?: NotificationList;
  projects: ReadonlyMap<string, string>;
  projectId?: string;
  loading: boolean;
  failure?: { title: string; instruction: string; requestId?: string };
  pending: boolean;
  markFailed: boolean;
  now: Date;
  onFilter: (filter: NotificationFilter) => void;
  onRetry: () => void;
  onMore: () => void;
  onMarkRead: (throughId: number) => void;
};

function timeLabel(value: string, now: Date) {
  const date = new Date(value);
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return minutes + " min";
  if (minutes < 1_440) return Math.floor(minutes / 60) + " h";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function dashboardLink(link?: string | null) {
  return link && /^\/(?!\/)/.test(link) && !/[\\\s]/.test(link) ? link : undefined;
}

export function NotificationsView({
  titleId, filter, page, projects, projectId, loading, failure, pending, markFailed,
  now, onFilter, onRetry, onMore, onMarkRead,
}: Props) {
  const items = page?.items ?? [];
  const highest = items.reduce<number | undefined>((max, item) =>
    max === undefined ? item.id : Math.max(max, item.id), undefined);
  const canMark = highest !== undefined && items.some(item => !item.read) && !loading;

  return <>
    <header className="notifications-heading">
      <h2 id={titleId}>Notifications</h2>
      <Button className="notifications-mark" aria-disabled={!canMark}
        pending={pending} pendingLabel="Marking as read…"
        onClick={() => { if (canMark) onMarkRead(highest); }}>Mark all read</Button>
    </header>
    <div className="notifications-filters" role="group" aria-label="Show notifications">
      <Button aria-pressed={filter === "unread"} onClick={() => onFilter("unread")}>
        Unread{filter === "unread" && page && <>{" "}<span className="notifications-count">{page.total_size}</span></>}
      </Button>
      <Button aria-pressed={filter === "all"} onClick={() => onFilter("all")}>All</Button>
    </div>
    <div className="notifications-content">
      {markFailed && <Alert tone="error">Couldn't mark notifications as read. Try again.</Alert>}
      {failure && <ErrorState {...failure} action={<Button onClick={onRetry}>Retry</Button>} />}
      {loading && !page && <Skeleton label="Loading notifications…" />}
      {page && (items.length ? <ul className="notifications-list" role="list" aria-label="Notifications">
        {items.map(item => {
          const href = dashboardLink(item.link);
          const project = item.project_id ? projects.get(item.project_id) : undefined;
          return <li key={item.id} className="notifications-row" data-unread={!item.read || undefined}>
            <div className="notifications-row-heading">
              <span className="notifications-title">
                {!item.read && <span className="visually-hidden">Unread: </span>}
                {href ? <a href={href}>{item.title}</a> : item.title}
              </span>
              <time dateTime={item.created_at} title={new Date(item.created_at).toLocaleString()}>
                {timeLabel(item.created_at, now)}
              </time>
            </div>
            <p>{item.body}</p>
            <p className="notifications-project">{item.project_id
              ? <>Project · {project ?? <code>{item.project_id}</code>}</> : "Cluster"}</p>
          </li>;
        })}
      </ul> : !failure && <EmptyState message={filter === "unread" ? "No unread notifications." : "No notifications yet."} />)}
      {page?.next_page_token && <Button className="notifications-more" pending={loading}
        pendingLabel="Loading…" onClick={onMore}>Load more</Button>}
    </div>
    <footer className="notifications-footer">
      <p>Only the bell gets alerts for now. Email, Discord, ntfy and webhooks come later.</p>
      {projectId && <a href={"/project/alerts/?" + new URLSearchParams({ project: projectId })}>View all alerts</a>}
    </footer>
  </>;
}
