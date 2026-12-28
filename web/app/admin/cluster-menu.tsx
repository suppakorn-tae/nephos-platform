// Shows cluster health in F6 and adds the authorized A2 summary and destinations.
"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { ErrorState } from "../../components/feedback/read-state.tsx";
import { Button } from "../../components/ui/button.tsx";
import { StatusBadge } from "../../components/ui/status-badge.tsx";
import { ApiError, createClient } from "../../data/client.ts";
import type { ClusterOverview, ClusterStatus } from "../../data/contract.ts";
import { ControlPlaneRecovery } from "./settings/control-plane-recovery.tsx";
import "./cluster-menu.css";

const api = createClient();
const readDeadline = 20_000;
const healthLabels = {
  healthy: { label: "Healthy", tone: "success" },
  degraded: { label: "Degraded", tone: "warning" },
  read_only: { label: "Read-only", tone: "error" },
} as const;

export type ClusterRead<T> = { kind: "loading" } | { kind: "ready"; value: T } |
  { kind: "failed"; status?: number; requestId?: string };

type Destination = { label: string; href?: string };
const destinations: readonly { label: string; rows: readonly Destination[] }[] = [
  { label: "Cluster", rows: [
    { label: "Overview", href: "/admin/overview/" },
    { label: "Nodes", href: "/admin/nodes/" },
    { label: "Storage pools", href: "/admin/pools/" },
    { label: "Cluster settings", href: "/admin/settings/" },
    { label: "Placement", href: "/admin/placement/" },
    { label: "Devices", href: "/admin/devices/" },
  ] },
  { label: "Administration", rows: [
    { label: "Users", href: "/admin/users/" },
    { label: "Sign-in", href: "/admin/sign-in/" },
    { label: "Projects", href: "/admin/projects/" },
    { label: "Images", href: "/admin/images/" },
    { label: "Sizes", href: "/admin/sizes/" },
    { label: "Recipes", href: "/admin/recipes/" },
    { label: "Network settings", href: "/admin/network/" },
    { label: "Backups", href: "/admin/backups/" },
    { label: "Audit log", href: "/admin/audit/" },
  ] },
  { label: "Later releases", rows: [
    { label: "Tailscale" }, { label: "Cloudflare" }, { label: "IAM accounts" },
  ] },
];

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 3 });
const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });

function allocation(used?: number, limit?: number, divisor = 1, unit = "") {
  const quantity = (value: number) => number.format(value / divisor) + unit;
  if (limit === undefined) return used === undefined ? "Unavailable" : quantity(used);
  return used === undefined ? "Limit " + quantity(limit)
    : number.format(used / divisor) + " of " + quantity(limit);
}

function ClusterSummary({ overview }: { overview: ClusterOverview }) {
  const { status, capacity, nodes, pools, open_incidents } = overview;
  const incidents = open_incidents?.filter(incident => incident.status !== "resolved");
  const down = status.down?.map(({ node }) => node)
    ?? nodes?.filter(node => node.health === "unreachable");
  const voters = nodes?.filter(node => node.role === "voter");
  const leader = status.leader === undefined ? nodes?.find(node => node.is_leader) : status.leader;
  const diskInTib = (capacity.disk_limit_gib ?? capacity.disk_promised_gib ?? 0) >= 1024;

  return <>
    <dl className="cluster-menu-stats" aria-label="Cluster health details">
      <div>
        <dt>Quorum</dt>
        <dd><strong>{status.quorum === "holds" ? "Holds" : "Lost"}</strong> · {status.voters_up} of {status.voters} voters up</dd>
        {!!voters?.length && <dd>Voters · {voters.map(node => node.name).join(", ")}</dd>}
        {!!status.stand_ins?.length && <dd>Stand-ins · {status.stand_ins.map(node => node.name).join(", ")}</dd>}
      </div>
      <div>
        <dt>Leader</dt>
        <dd><strong>{leader === null ? "No leader" : leader?.name ?? "Unavailable"}</strong></dd>
      </div>
      <div>
        <dt>Nodes</dt>
        <dd><strong>{status.nodes_up} of {status.nodes} up</strong></dd>
        {down?.map(node => <dd key={node.id}>{node.name} down</dd>)}
      </div>
      <div>
        <dt>Open alerts</dt>
        <dd><strong>{incidents?.length ?? "Unavailable"}</strong></dd>
        {incidents?.map(incident => <dd key={incident.id}>
          {incident.policy && incident.policy.name + " · "}{incident.message}
        </dd>)}
      </div>
    </dl>
    <section className="cluster-menu-resources" aria-label="Capacity">
      <h3>Capacity</h3>
      <dl>
        <div><dt>vCPU allocated</dt><dd>{allocation(capacity.millivcpu_allocated, capacity.millivcpu_limit, 1000)}</dd></div>
        <div><dt>RAM allocated</dt><dd>{allocation(capacity.ram_allocated_mib, capacity.ram_limit_mib, 1024, " GiB")}</dd></div>
        <div><dt>Disk promised</dt><dd>{allocation(capacity.disk_promised_gib, capacity.disk_limit_gib,
          diskInTib ? 1024 : 1, diskInTib ? " TiB" : " GiB")}</dd></div>
        <div><dt>Pseudo public IPs</dt><dd>{allocation(capacity.public_ips_used, capacity.public_ips_total)}</dd></div>
      </dl>
    </section>
    <section className="cluster-menu-resources" aria-label="Storage pools">
      <h3>Storage pools</h3>
      {pools?.length ? <ul>{pools.map(pool => {
        const usage = pool.usage ?? (pool.size_bytes > 0 ? pool.used_bytes / pool.size_bytes : undefined);
        return <li key={pool.id}>
          <span><strong>{pool.name}</strong><small>{pool.node.name}</small></span>
          <span>{usage === undefined ? "Unavailable" : percent.format(usage) + " used"}</span>
        </li>;
      })}</ul> : <p>{pools ? "No storage pools." : "Storage pool data is unavailable."}</p>}
    </section>
  </>;
}

export function ClusterMenu({ status, overview, restrictedView = !overview, canRecover = false, refusal,
  retryStatus, retryOverview }: {
  status: ClusterRead<ClusterStatus>;
  overview?: ClusterRead<ClusterOverview>;
  restrictedView?: boolean;
  canRecover?: boolean;
  refusal?: { requestId?: string };
  retryStatus: () => void;
  retryOverview: () => void;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const recoveryEntry = useRef<HTMLButtonElement>(null);
  const restoreRecoveryFocus = useRef(false);
  const value = status.kind === "ready" ? status.value : undefined;
  const health = value ? healthLabels[value.status] : undefined;
  const down = value?.down?.length ?? 0;
  const showDown = down > 0 && value?.status === "degraded";
  const label = showDown ? `${down} ${down === 1 ? "node" : "nodes"} down`
    : health?.label ?? (status.kind === "loading" ? "Checking health" : "Health unavailable");
  const shortLabel = showDown ? `${down} down` : health?.label ?? "Status";

  function onPanelKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      panel.current?.hidePopover();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const rows = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[data-cluster-action]"));
    const current = rows.indexOf(event.target as HTMLElement);
    const next = event.key === "ArrowDown" ? (current + 1) % rows.length
      : event.key === "ArrowUp" ? (current <= 0 ? rows.length - 1 : current - 1)
      : event.key === "Home" ? 0 : rows.length - 1;
    event.preventDefault();
    rows[next]?.focus();
  }

  function close() {
    panel.current?.hidePopover();
  }

  function closeRecovery() {
    setRecoveryOpen(false);
    if (canRecover) {
      restoreRecoveryFocus.current = true;
      panel.current?.showPopover();
    } else {
      trigger.current?.focus();
    }
  }

  return <>
    <Button ref={trigger} className="cluster-menu-trigger" data-tone={health?.tone} title={`Cluster status, ${label}`}
      aria-label={`Cluster status, ${label}`} aria-expanded={open} aria-controls={panelId} popoverTarget={panelId}
      onKeyDown={event => {
        if (event.key !== "ArrowDown") return;
        event.preventDefault();
        if (!open) panel.current?.showPopover();
        else panel.current?.querySelector<HTMLElement>("[data-cluster-action]")?.focus();
      }}>
      <span className="cluster-menu-dot" aria-hidden="true" />
      <span className="cluster-menu-label">{label}</span>
      <span className="cluster-menu-short-label" aria-hidden="true">{shortLabel}</span>
    </Button>
    <div id={panelId} ref={panel} className="cluster-menu-panel" data-admin={!!overview}
      role="group" aria-label="Cluster menu" popover="auto" onKeyDown={onPanelKeyDown} onToggle={event => {
        const opened = event.newState === "open";
        setOpen(opened);
        if (opened) {
          const target = restoreRecoveryFocus.current ? recoveryEntry.current : heading.current;
          restoreRecoveryFocus.current = false;
          (target ?? heading.current)?.focus();
        } else trigger.current?.focus();
      }}>
      {/* A plain div, not <header>: a banner landmark inside the bar's popover would
          register as a second banner next to the app bar. */}
      <div className="cluster-menu-header">
        <h2 ref={heading} tabIndex={-1}>Cluster</h2>
        {health && <p className="cluster-menu-health">
          <StatusBadge variant={health.tone}>{health.label}</StatusBadge>
          {showDown && <span>{label}</span>}
        </p>}
      </div>
      <div className="cluster-menu-summary">
        {value && <p>Nephos · {value.nephos_version ?? "Unavailable"}</p>}
        {status.kind === "loading" && <p role="status">Checking cluster health…</p>}
        {refusal && <ErrorState title="Access to control plane recovery was refused."
          instruction="Contact a cluster administrator if you need access." requestId={refusal.requestId} />}
        {status.kind === "failed" && status.status !== 403 && <ErrorState title="Cluster health is unavailable."
          instruction="Try again to check the cluster status." requestId={status.requestId}
          action={<Button data-cluster-action onClick={() => {
            heading.current?.focus();
            retryStatus();
          }}>Retry health</Button>} />}
        {overview?.kind === "loading" && <p role="status">Loading cluster overview…</p>}
        {overview?.kind === "failed" && <ErrorState title="Cluster overview is unavailable."
          instruction="Try again to load the cluster summary." requestId={overview.requestId}
          action={<Button data-cluster-action onClick={() => {
            heading.current?.focus();
            retryOverview();
          }}>Retry overview</Button>} />}
        {overview?.kind === "ready" && <ClusterSummary overview={overview.value} />}
        {canRecover && <Button ref={recoveryEntry} className="cluster-recovery-entry" data-cluster-action
          aria-haspopup="dialog" onClick={() => {
            close();
            setRecoveryOpen(true);
          }}>Control plane recovery</Button>}
      </div>
      {overview ? <nav className="cluster-menu-nav" aria-label="Cluster pages">
        {destinations.map(group => <section key={group.label} aria-label={group.label}>
          <h3>{group.label === "Cluster" ? "Cluster pages" : group.label}</h3>
          <ul>{group.rows.map(({ label, href }) => <li key={label}>
            {href ? <a href={href} data-cluster-action onClick={close}>{label}</a>
              : <span role="link" aria-disabled="true">{label}<small>Unavailable</small></span>}
          </li>)}</ul>
        </section>)}
      </nav> : restrictedView && <div className="cluster-menu-nav">Admins see more on the Cluster pages.</div>}
      <footer>
        <a href="/projects/" data-cluster-action onClick={close}><span aria-hidden="true">←</span> Back to projects</a>
      </footer>
    </div>
    {recoveryOpen && (canRecover || refusal) && <ControlPlaneRecovery status={status} refusal={refusal}
      onRetry={retryStatus} onClose={closeRecovery} />}
  </>;
}

function useClusterRead<T>(read: (signal: AbortSignal) => Promise<T>, enabled: boolean) {
  const [state, setState] = useState<ClusterRead<T>>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(readDeadline)]);
    void read(signal).then(value => {
      signal.throwIfAborted();
      setState({ kind: "ready", value });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setState(error instanceof ApiError
        ? { kind: "failed", status: error.status, requestId: error.requestId }
        : { kind: "failed" });
    });
    return () => controller.abort();
  }, [read, enabled, attempt]);

  return { state, retry: () => {
    setState({ kind: "loading" });
    setAttempt(count => count + 1);
  } };
}

export function ProjectClusterMenu({ isAdmin }: { isAdmin: boolean }) {
  const status = useClusterRead(api.getClusterStatus, true);
  const overview = useClusterRead(api.getClusterOverview, isAdmin);
  const statusDenied = status.state.kind === "failed" && status.state.status === 403 ? status.state : undefined;
  const overviewDenied = isAdmin && overview.state.kind === "failed" && overview.state.status === 403
    ? overview.state : undefined;
  const refusal = statusDenied ?? overviewDenied;

  return <ClusterMenu key={isAdmin ? "admin" : "self"} status={status.state}
    overview={isAdmin && !overviewDenied ? overview.state : undefined}
    restrictedView={!isAdmin} canRecover={isAdmin && !refusal} refusal={refusal}
    retryStatus={status.retry} retryOverview={overview.retry} />;
}
