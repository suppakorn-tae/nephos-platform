// Renders G17: the project dashboard in read-only mode. The owner supplies panel state and
// callbacks; this screen only renders typed props and emits them on interaction.
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state.tsx";
import { RouteShell } from "../../../components/route-shell.tsx";
import { Button } from "../../../components/ui/button.tsx";
import { StatusBadge } from "../../../components/ui/status-badge.tsx";
import type { AuditEvent, ClusterStatus, OperationList, ProjectSummary, QuotaLine } from "../../../data/contract.ts";
import "./dashboard.css";

export type DashboardRole = "owner" | "member" | "viewer";
export type DashboardPanelFailure = { title: string; instruction: string; requestId?: string };
/** Each panel loads, refreshes and fails on its own; stale keeps the last value plus a notice. */
export type DashboardPanel<T> =
  | { kind: "loading" }
  | { kind: "ready"; value: T }
  | { kind: "stale"; value: T; notice: string }
  | { kind: "failed"; failure: DashboardPanelFailure };
export type DashboardStream = { kind: "live" } | { kind: "down"; failure: DashboardPanelFailure };
export type DashboardSelection =
  | { kind: "selected"; projectId: string }
  | { kind: "missing" };

export type DashboardViewProps = {
  selection: DashboardSelection;
  projectName?: string;
  projectDescription?: string | null;
  role?: DashboardRole | null;
  /** True when the cluster refuses writes; the banner and disabled controls follow it. */
  readOnly: boolean;
  summary: DashboardPanel<ProjectSummary>;
  cluster: DashboardPanel<ClusterStatus>;
  activity: DashboardPanel<AuditEvent[]>;
  stream: DashboardStream;
  onRetrySummary: () => void;
  onRetryCluster: () => void;
  onRetryActivity: () => void;
  onRetryStream: () => void;
  onCreateOrb: () => void;
  onOpenOperations?: () => void;
};

// The list belongs to the dashboard; selected records use the existing operations drawer.
export function DashboardOperationsView({ projectName, filter, read, clearFilter, retry, more, onOpen, onClose, focusOperation }: {
  projectName?: string; filter?: string; read: DashboardPanel<OperationList>;
  focusOperation?: string;
  clearFilter: () => void; retry: () => void; more: (token: string) => void;
  onOpen: (id: string) => void; onClose: () => void;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const drawer = dialog.current!;
    drawer.showModal();
    const row = focusOperation && document.getElementById(titleId + "-" + focusOperation);
    (row || close.current)?.focus();
    return () => drawer.close();
  }, [focusOperation, titleId]);
  const page = hasValue(read) ? read.value : undefined;
  return <dialog ref={dialog} className="operations-drawer" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="operations-layout">
      <header className="operations-header">
        <div><h2 id={titleId}>{filter && page?.total_size === 0 ? "No active operations" : "Project operations"}</h2>
          <p>Project operations</p></div>
        <Button ref={close} className="operations-close" aria-label="Close project operations" onClick={onClose}>×</Button>
      </header>
      <div className="operations-body">
        <dl className="dashboard-operations-summary">
          <div><dt>Project</dt><dd><strong>{projectName ?? "—"}</strong></dd></div>
          <div><dt>State filter</dt><dd>{filter ? "Running" : "All states"}</dd>
            {filter && <Button variant="primary" onClick={() => { close.current?.focus(); clearFilter(); }}>Clear filter</Button>}</div>
          <div><dt>Matching jobs</dt><dd>{page ? page.total_size : "—"}</dd></div>
        </dl>
        <section className="dashboard-operation-history" aria-label="Operation history">
          <h3>Operation history</h3>
          <PanelState panel={read} label="project operations" onRetry={retry} />
          {page && (page.items.length ? <ul className="operation-list" aria-label="Operations">
            {page.items.map(row => <li key={row.id}>
              <Button id={titleId + "-" + row.id} className="operation-link" onClick={() => onOpen(row.id)}>
                {row.kind.replaceAll(".", " ").replaceAll("_", " ")} · {row.target.name || row.target.id}
              </Button><span className="operation-state">{row.state}</span>
            </li>)}
          </ul> : <p>{filter ? "Clear the state filter to review completed and failed operations."
            : "No operations for this project."}</p>)}
          {page?.next_page_token && <Button onClick={() => more(page.next_page_token!)}>Load more</Button>}
        </section>
      </div>
      <footer className="operations-footer"><Button onClick={onClose}>Close</Button></footer>
    </div>
  </dialog>;
}

// Card sublines read states in the design's order so fixtures stay comparable.
const orbStates = ["running", "unknown", "stopped", "failed"] as const;

function stateLine(byState: Record<string, number> | undefined, order: readonly string[]) {
  if (!byState) return undefined;
  const parts = order.filter(state => byState[state]).map(state => byState[state] + " " + state);
  return parts.length ? parts.join(", ") : undefined;
}

function quotaRow(line: QuotaLine) {
  switch (line.resource) {
    case "millivcpu":
      return { label: "vCPU", used: line.used / 1000, cap: line.cap === null ? null : line.cap / 1000, unit: "" };
    case "ram_mib":
      return { label: "RAM", used: line.used / 1024, cap: line.cap === null ? null : line.cap / 1024, unit: "GiB" };
    case "disk_gib":
      return { label: "Disk", used: line.used, cap: line.cap, unit: "GiB" };
    case "public_ip":
      return { label: "Pseudo public IPs", used: line.used, cap: line.cap, unit: "" };
    default:
      return { label: line.resource, used: line.used, cap: line.cap, unit: "" };
  }
}

// Counts and caps stay exact in text; the bar only visualises a capped reading.
function quotaValue(used: number, cap: number | null, unit: string) {
  const amount = (value: number) => (Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10));
  if (cap === null) return amount(used) + " " + unit + " · no cap";
  return amount(used) + " of " + amount(cap) + (unit ? " " + unit : "");
}

function sameLocalDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// Mirrors the design copy: "8 h ago", "10 h ago", "yesterday", then a dated label.
function agoLabel(at: string, now: Date) {
  const date = new Date(at);
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes + " min ago";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + " h ago";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameLocalDay(date, yesterday)) return "yesterday";
  const day = new Intl.DateTimeFormat("en", { day: "numeric" }).format(date);
  const month = new Intl.DateTimeFormat("en", { month: "short" }).format(date);
  return day + " " + month;
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2)
    .map(part => part.charAt(0).toUpperCase()).join("");
}

const roleLabels: Record<DashboardRole, string> = {
  owner: "you're an owner", member: "you're a member", viewer: "you're a viewer",
};

const statusVariants: Record<ClusterStatus["status"], "success" | "warning" | "error"> = {
  healthy: "success", degraded: "warning", read_only: "error",
};

const statusLabels: Record<ClusterStatus["status"], string> = {
  healthy: "Healthy", degraded: "Degraded", read_only: "Read-only",
};

// Loading, failed and stale feedback for one region; the retry belongs to that region's owner.
function PanelState({ panel, label, onRetry }: {
  panel: DashboardPanel<unknown>; label: string; onRetry: () => void;
}) {
  if (panel.kind === "loading") return <Skeleton label={"Loading " + label} />;
  if (panel.kind === "failed") return <ErrorState
    title={panel.failure.title} instruction={panel.failure.instruction}
    requestId={panel.failure.requestId}
    action={<Button onClick={onRetry}>Retry</Button>}
  />;
  if (panel.kind === "stale") return <Alert tone="warning" className="dashboard-stale"
    action={<Button onClick={onRetry}>Retry</Button>}>
    <p>{panel.notice}</p>
  </Alert>;
  return null;
}

function hasValue<T>(panel: DashboardPanel<T>): panel is Extract<DashboardPanel<T>, { value: T }> {
  return panel.kind === "ready" || panel.kind === "stale";
}

export function DashboardView(props: DashboardViewProps) {
  const { selection, summary, cluster, activity, stream, readOnly, role } = props;
  const now = new Date();
  const clusterValue = hasValue(cluster) ? cluster.value
    : hasValue(summary) ? summary.value.cluster : undefined;
  const subtitle = [props.projectName, props.projectDescription, role ? roleLabels[role] : undefined]
    .filter((part): part is string => !!part).join(" · ");
  const createBlocked = readOnly
    ? "The cluster is read-only, so Nephos pauses every change."
    : role === "viewer" ? "Your role is viewer; only members and owners create Orbs." : null;
  const summaryValue = hasValue(summary) ? summary.value : undefined;
  const counts = summaryValue?.counts;
  const diskLine = summaryValue?.quotas.lines.find(line => line.resource === "disk_gib");
  const scope = selection.kind === "selected" ? "?project=" + selection.projectId : "";

  return (
    <RouteShell className="dashboard-main">
      <header className="dashboard-header">
        <nav aria-label="Breadcrumb" className="dashboard-crumbs">
          <a href="/projects/">{props.projectName ?? "Project"}</a>
          <span aria-hidden="true">›</span>
          <span>Dashboard</span>
        </nav>
        <div className="dashboard-title-row">
          <div>
            <h1>Dashboard</h1>
            {subtitle && <p className="dashboard-subtitle">{subtitle}</p>}
          </div>
          <div className="dashboard-header-actions">
            <Button className="dashboard-create" onClick={props.onCreateOrb}
              aria-disabled={createBlocked ? true : undefined}
              title={createBlocked ?? undefined}>
              <span aria-hidden="true">+</span> Create Orb
            </Button>
            {selection.kind === "selected" && <a id="project-operations" className="dashboard-button"
              href={"/project/operations/" + scope} aria-haspopup="dialog" onClick={event => {
                if (!props.onOpenOperations || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                // Pointer clicks and keyboard activation have the same native dialog return target.
                event.currentTarget.focus();
                props.onOpenOperations();
              }}>Project operations</a>}
          </div>
        </div>
      </header>

      {stream.kind === "down" && (
        <Alert tone="info" className="dashboard-stream"
          action={<Button onClick={props.onRetryStream}>Retry</Button>}>
          <p><strong>{stream.failure.title}</strong> {stream.failure.instruction}</p>
        </Alert>
      )}

      {readOnly && clusterValue && (
        <Alert tone="warning" className="dashboard-banner"
          action={<a className="dashboard-link" href={"/admin/overview/"}>Cluster status</a>}>
          <p><strong>The cluster is read-only.</strong> Only {clusterValue.voters_up} of
            {" "}{clusterValue.voters} control nodes is up, so Nephos pauses every change.
            {" "}Your Orbs keep running.</p>
        </Alert>
      )}

      {selection.kind === "missing" ? (
        <EmptyState message="Select a project to open its dashboard."
          action={<a className="dashboard-link" href="/projects/">Projects</a>} />
      ) : (
        <>
          <section className="dashboard-counts" aria-label="Project counts">
            <PanelState panel={summary} label="the project summary" onRetry={props.onRetrySummary} />
            {summaryValue && (
              <ul className="dashboard-cards">
                <li className="dashboard-card">
                  <h2>Orbs</h2>
                  <p className="dashboard-stat">{counts?.orbs?.total ?? 0}</p>
                  <p className="dashboard-card-sub">{stateLine(counts?.orbs?.by_state, orbStates)}</p>
                </li>
                <li className="dashboard-card">
                  <h2>Volumes</h2>
                  <p className="dashboard-stat">{counts?.volumes?.total ?? 0}</p>
                  <p className="dashboard-card-sub">{diskLine ? diskLine.used + " GiB" : undefined}</p>
                </li>
                <li className="dashboard-card">
                  <h2>VPC</h2>
                  {/* The MVP 1 summary read carries no VPC count; unknown stays unknown. */}
                  <p className="dashboard-stat">—</p>
                  <p className="dashboard-card-sub">Not in this read.</p>
                </li>
                <li className="dashboard-card">
                  <h2>Backups</h2>
                  <p className="dashboard-stat">{counts?.backups?.total ?? 0} Orbs</p>
                  <p className="dashboard-card-sub">{stateLine(counts?.backups?.by_state, ["failed"])}</p>
                </li>
                <li className="dashboard-card dashboard-card-alert"
                  data-highlight={(counts?.alerts?.total ?? 0) > 0 ? "true" : undefined}>
                  <h2>Alerts</h2>
                  <p className="dashboard-stat">{counts?.alerts?.total ?? 0} open</p>
                </li>
              </ul>
            )}
          </section>

          <div className="dashboard-grid">
            <section className="dashboard-panel dashboard-chart-panel" aria-label="vCPU and RAM in use">
              <header className="dashboard-panel-header">
                <div>
                  <h2>vCPU and RAM in use</h2>
                  <p className="dashboard-panel-sub">Last 7 days · {summaryValue?.project.name}</p>
                </div>
                <a className="dashboard-link" href={"/project/metrics/" + scope}>
                  Open in Metrics explorer
                </a>
              </header>
              {/* queryMetrics is deferred to v0.6.0; the panel states the gap instead of faking a line. */}
              <EmptyState message="Usage charts arrive with the Metrics explorer; this read carries counts and quotas only." />
            </section>

            <section className="dashboard-panel" aria-label="Quota">
              <header className="dashboard-panel-header">
                <h2>Quota</h2>
                <a className="dashboard-link" href={"/project/quotas/" + scope}>Quotas</a>
              </header>
              {summary.kind === "loading" ? <Skeleton label="Loading the project quotas" />
                : summary.kind === "failed"
                  ? <EmptyState message="Quotas are unavailable for this read." />
                  : summaryValue && (
                    <ul className="dashboard-quotas">
                      {summaryValue.quotas.lines.map(line => {
                        const row = quotaRow(line);
                        const capped = row.cap !== null && row.cap > 0;
                        const percent = capped ? Math.min(100, (row.used / row.cap!) * 100) : 0;
                        return (
                          <li key={line.resource} className="dashboard-quota">
                            <div className="dashboard-quota-row">
                              <span>{row.label}</span>
                              <span>{quotaValue(row.used, row.cap, row.unit)}</span>
                            </div>
                            {capped && (
                              <div className="dashboard-bar" aria-hidden="true">
                                <span style={{ width: percent + "%" }} />
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
            </section>

            <section className="dashboard-panel" aria-label="Recent activity">
              <header className="dashboard-panel-header">
                <h2>Recent activity</h2>
                <a className="dashboard-link" href={"/project/activity/" + scope}>View all</a>
              </header>
              <PanelState panel={activity} label="recent activity" onRetry={props.onRetryActivity} />
              {hasValue(activity) && (activity.value.length === 0 ? (
                <EmptyState message="No recent activity for this project yet." />
              ) : (
                <ul className="dashboard-activity">
                  {activity.value.map(event => (
                    <li key={event.id} className="dashboard-activity-row">
                      <span className="dashboard-avatar" aria-hidden="true">
                        {initials(event.actor.name)}
                      </span>
                      <span className="dashboard-activity-text">
                        <strong>{event.actor.name}</strong> {event.summary}
                      </span>
                      <span className="dashboard-activity-time">{agoLabel(event.at, now)}</span>
                    </li>
                  ))}
                </ul>
              ))}
            </section>

            <section className="dashboard-panel" aria-label="Cluster">
              <header className="dashboard-panel-header">
                <h2>Cluster</h2>
                <a className="dashboard-link" href={"/admin/overview/"}>Status</a>
              </header>
              <PanelState panel={cluster} label="the cluster status" onRetry={props.onRetryCluster} />
              {hasValue(cluster) && (
                <dl className="dashboard-cluster">
                  <div className="dashboard-cluster-row">
                    <dt>Status</dt>
                    <dd><StatusBadge variant={statusVariants[cluster.value.status]}>
                      {statusLabels[cluster.value.status]}
                    </StatusBadge></dd>
                  </div>
                  <div className="dashboard-cluster-row">
                    <dt>Quorum</dt>
                    <dd>{cluster.value.quorum === "holds"
                      ? "Holds"
                      : "Lost · " + cluster.value.voters_up + " of " + cluster.value.voters + " up"}</dd>
                  </div>
                  <div className="dashboard-cluster-row">
                    <dt>Leader</dt>
                    <dd>{cluster.value.leader?.name ?? "—"}</dd>
                  </div>
                  <div className="dashboard-cluster-row">
                    <dt>Nodes</dt>
                    <dd>{cluster.value.nodes_up} of {cluster.value.nodes} up
                      {cluster.value.down?.length
                        ? " · " + cluster.value.down.map(entry => entry.node.name + " down").join(", ")
                        : null}
                    </dd>
                  </div>
                  <div className="dashboard-cluster-row">
                    <dt>Version</dt>
                    <dd>{cluster.value.nephos_version ?? "—"}</dd>
                  </div>
                </dl>
              )}
            </section>
          </div>
        </>
      )}
    </RouteShell>
  );
}
