// Renders A1 health, alerts, capacity, storage pools and node allocations from a typed snapshot.
import { useRef } from "react";
import type { ReactNode } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state.tsx";
import { RouteShell } from "../../../components/route-shell.tsx";
import { Button } from "../../../components/ui/button.tsx";
import { StatusBadge } from "../../../components/ui/status-badge.tsx";
import type { ClusterOverview, ClusterStatus, Node, StoragePool } from "../../../data/contract";
import "./overview.css";

export type OverviewState = { kind: "loading" }
  | { kind: "failed"; title: string; instruction: string; requestId?: string }
  | { kind: "ready"; value: ClusterOverview };

const amount = new Intl.NumberFormat("en", { maximumFractionDigits: 3 });
const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });
const timestamp = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

const healthLabel = {
  healthy: "Healthy",
  degraded: "Degraded",
  read_only: "Read-only",
} as const;

const nodeHealth = {
  ready: { label: "Up", variant: "success" },
  unreachable: { label: "Down", variant: "error" },
  upgrading: { label: "Upgrading", variant: "warning" },
  joining: { label: "Joining", variant: "info" },
} as const;

const poolHealth = {
  healthy: { label: "Healthy", variant: "success" },
  warning: { label: "Warning", variant: "warning" },
  blocked: { label: "Blocked", variant: "error" },
  unknown: { label: "Unknown", variant: "neutral" },
} as const;

function Stat({ label, value, children, tone }: {
  label: string; value: ReactNode; children?: ReactNode; tone?: "warning" | "error";
}) {
  return <div className="overview-stat" data-tone={tone}>
    <dt>{label}</dt>
    <dd className="overview-stat-value">{value}</dd>
    {children && <dd className="overview-stat-detail">{children}</dd>}
  </div>;
}

function OverviewHealth({ status, incidents }: { status: ClusterStatus; incidents: ClusterOverview["open_incidents"] }) {
  const open = incidents?.filter(incident => incident.status !== "resolved");
  const quorumLost = status.quorum === "lost";
  const healthTone = status.status === "read_only" ? "error" : status.status === "degraded" ? "warning" : undefined;

  return <section aria-label="Health">
    {status.status === "read_only" && <Alert tone="warning" className="feedback-alert overview-read-only">
      <strong>Cluster is read-only.</strong> Changes are unavailable.
    </Alert>}
    <dl className="overview-stats">
      <Stat label="Quorum" value={quorumLost ? "Lost" : "Holds"} tone={quorumLost ? "error" : undefined}>
        <div>{status.voters_up} of {status.voters} voters up</div>
        {!!status.stand_ins?.length && <div>Stand-ins: {status.stand_ins.map(node => node.name).join(", ")}</div>}
      </Stat>
      <Stat label="Leader" value={status.leader?.name ?? "No leader"}>
        {status.leader && !quorumLost && "Holds the virtual IP"}
      </Stat>
      <Stat label="Nodes" value={status.nodes_up + " of " + status.nodes + " up"} tone={healthTone}>
        <div>{healthLabel[status.status]}</div>
        {status.down?.map(({ node, since }) => <div key={node.id}>
          {node.name} down since <time dateTime={since}>{timestamp.format(new Date(since))} UTC</time>
        </div>)}
      </Stat>
      <Stat label="Open alerts" value={open?.length ?? "No data"} tone={open?.length ? "warning" : undefined}>
        {open?.map(incident => <div key={incident.id}>{incident.message}</div>)}
      </Stat>
    </dl>
  </section>;
}

function allocation(used?: number, limit?: number, unit = "", divider = 1, separator = " of ") {
  const quantity = (value: number) => amount.format(value / divider);
  if (used === undefined) return limit === undefined ? "No data" : "Usage unavailable · limit " + quantity(limit) + unit;
  if (limit === undefined) return quantity(used) + unit + " · limit unavailable";
  return quantity(used) + separator + quantity(limit) + unit;
}

function UsageBar({ ratio, tone }: { ratio: number; tone?: StoragePool["state"] }) {
  return <span className="overview-meter" data-state={tone} aria-hidden="true">
    <span style={{ width: Math.max(0, Math.min(ratio, 1)) * 100 + "%" }} />
  </span>;
}

function Capacity({ capacity, poolCount }: { capacity: ClusterOverview["capacity"]; poolCount?: number }) {
  const diskInTib = (capacity.disk_limit_gib ?? capacity.disk_promised_gib ?? 0) >= 1024;
  const rows = [
    { label: "vCPU allocated", used: capacity.millivcpu_allocated, limit: capacity.millivcpu_limit,
      divisor: 1000, note: "sum of node limits" },
    { label: "RAM allocated", used: capacity.ram_allocated_mib, limit: capacity.ram_limit_mib,
      divisor: 1024, unit: " GiB", note: "never overcommitted" },
    { label: "Disk promised", used: capacity.disk_promised_gib, limit: capacity.disk_limit_gib,
      divisor: diskInTib ? 1024 : 1, unit: diskInTib ? " TiB" : " GiB",
      note: poolCount === undefined ? undefined : poolCount + (poolCount === 1 ? " pool" : " pools") },
    { label: "Pseudo public IPs", used: capacity.public_ips_used, limit: capacity.public_ips_total },
  ];

  return <section className="overview-panel overview-capacity" aria-labelledby="overview-capacity">
    <header className="overview-panel-header">
      <h2 id="overview-capacity">Capacity</h2>
      <span>Resources promised to workloads</span>
    </header>
    <dl>
      {rows.map(({ label, used, limit, unit, divisor, note }) => <div className="overview-capacity-row" key={label}>
        <dt>{label}</dt>
        <dd>
          {allocation(used, limit, unit, divisor)}{limit !== undefined && note && " · " + note}
          {used !== undefined && limit !== undefined && limit > 0 && <UsageBar ratio={used / limit} />}
        </dd>
      </div>)}
    </dl>
  </section>;
}

function Pools({ pools }: { pools: ClusterOverview["pools"] }) {
  return <section className="overview-panel" aria-labelledby="overview-pools">
    <header className="overview-panel-header">
      <h2 id="overview-pools">Storage pools</h2>
      <a href="/admin/pools/">All pools</a>
    </header>
    {!pools?.length ? <EmptyState message={pools ? "No storage pools." : "Storage pool data is unavailable."} /> :
      <table className="overview-pools-table" aria-labelledby="overview-pools">
        <thead><tr>
          <th scope="col">Pool</th><th scope="col">Node</th><th scope="col">Used</th><th scope="col">Status</th>
        </tr></thead>
        <tbody>{pools.map(pool => {
          const usage = pool.usage ?? (pool.size_bytes > 0 ? pool.used_bytes / pool.size_bytes : undefined);
          const state = poolHealth[pool.state];
          return <tr key={pool.id}>
            <th scope="row">{pool.name}</th>
            <td>{pool.node.name}</td>
            <td>{usage === undefined ? "No data" : <span className="overview-pool-usage">
              <UsageBar ratio={usage} tone={pool.state} />{percent.format(usage)}
            </span>}</td>
            <td><StatusBadge variant={state.variant}>{state.label}</StatusBadge></td>
          </tr>;
        })}</tbody>
      </table>}
  </section>;
}

function nodeRole(node: Node, standIns: ClusterStatus["stand_ins"]) {
  const role = node.role === "compute" ? "Compute" : "Control + compute";
  const details = [];
  if (node.is_leader) details.push("leader");
  if (node.role === "learner") details.push("learner");
  if (standIns?.some(standIn => standIn.id === node.id)) details.push("stand-in voter");
  return [role, ...details].join(" · ");
}

function Nodes({ nodes, standIns }: { nodes: ClusterOverview["nodes"]; standIns: ClusterStatus["stand_ins"] }) {
  return <section className="overview-panel" aria-labelledby="overview-nodes">
    <header className="overview-panel-header">
      <h2 id="overview-nodes">Nodes</h2>
      <a href="/admin/nodes/">Manage nodes</a>
    </header>
    {!!nodes?.length && <p className="overview-node-scroll-hint">Scroll to see all node columns.</p>}
    {!nodes?.length ? <EmptyState message={nodes ? "No nodes." : "Node data is unavailable."} /> :
      <div className="overview-node-scroll" tabIndex={0} role="region" aria-label="Node allocations and usage">
        <table className="overview-nodes-table" aria-labelledby="overview-nodes">
          <thead><tr>
            <th scope="col">Node</th><th scope="col">Role</th><th scope="col">Status</th>
            <th scope="col">vCPU allocated</th><th scope="col">RAM allocated</th>
            <th scope="col">CPU usage</th><th scope="col">RAM usage</th>
          </tr></thead>
          <tbody>{nodes.map(node => {
            const health = nodeHealth[node.health];
            return <tr key={node.id}>
              <th scope="row">{node.name}</th>
              <td>{nodeRole(node, standIns)}</td>
              <td><StatusBadge variant={health.variant}>{health.label}</StatusBadge></td>
              <td>{allocation(node.allocated?.millivcpu, node.allocated?.millivcpu_limit, "", 1000, " / ")}</td>
              <td>{allocation(node.allocated?.ram_mib, node.allocated?.ram_limit_mib, " GiB", 1024, " / ")}</td>
              {/* Live node utilization arrives with the metrics API. Allocations remain visible separately. */}
              <td className="overview-unavailable">No data</td>
              <td className="overview-unavailable">No data</td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
  </section>;
}

export function OverviewView({ state, onRefresh }: { state: OverviewState; onRefresh: () => void }) {
  const refreshButton = useRef<HTMLButtonElement>(null);

  return <RouteShell scope="public" className="overview-main">
    <p className="overview-crumb">Cluster <span aria-hidden="true">›</span> <span aria-current="page">Overview</span></p>
    <header className="overview-heading">
      <h1>Overview</h1>
      <Button ref={refreshButton} onClick={onRefresh} pending={state.kind === "loading"}>
        Refresh
      </Button>
    </header>
    <p className="overview-summary">Cluster health reported by Strata.</p>
    {state.kind === "loading" && <Skeleton label="Loading cluster overview…" />}
    {state.kind === "failed" && <ErrorState title={state.title} instruction={state.instruction}
      requestId={state.requestId} action={<Button onClick={() => {
        refreshButton.current?.focus();
        onRefresh();
      }}>Retry</Button>} />}
    {state.kind === "ready" && <>
      <OverviewHealth status={state.value.status} incidents={state.value.open_incidents} />
      <div className="overview-resources">
        <Capacity capacity={state.value.capacity} poolCount={state.value.pools?.length} />
        <Pools pools={state.value.pools} />
      </div>
      <Nodes nodes={state.value.nodes} standIns={state.value.status.stand_ins} />
    </>}
  </RouteShell>;
}
