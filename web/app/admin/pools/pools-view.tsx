// The A8 host renders the list response and passes permitted commands to A45.
import { useState, type ReactNode } from "react";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state.tsx";
import { RouteShell } from "../../../components/route-shell.tsx";
import { Button } from "../../../components/ui/button.tsx";
import { StatusBadge } from "../../../components/ui/status-badge.tsx";
import type { StoragePool } from "../../../data/contract";
import { PoolActions, type PoolCommands } from "./pool-actions.tsx";
import type { useStoragePools } from "./use-storage-pools";
import "./pools.css";

const gib = 1024 ** 3;
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });
const statuses = {
  healthy: { label: "Healthy", tone: "success" },
  warning: { label: "Warning", tone: "warning" },
  blocked: { label: "Blocked", tone: "error" },
  unknown: { label: "Unknown", tone: "neutral" },
} as const;

function capacity(used?: number, limit?: number) {
  if (used === undefined || limit === undefined) return "Unknown";
  const divisor = limit >= gib * 1024 ? gib * 1024 : gib;
  return `${number.format(used / divisor)} of ${number.format(limit / divisor)} ${divisor === gib ? "GiB" : "TiB"}`;
}

function setting(override: number | null | undefined, effective: number | undefined, suffix: string) {
  const value = override ?? effective;
  if (value === undefined) return "Unknown";
  const label = number.format(value) + suffix;
  return override == null ? label : <strong>{label}</strong>;
}

function PoolRow({ pool, permitted }: { pool: StoragePool; permitted: PoolCommands }) {
  const status = statuses[pool.state] ?? statuses.unknown;
  const used = pool.state === "unknown" ? undefined
    : pool.usage ?? (pool.size_bytes > 0 ? pool.used_bytes / pool.size_bytes : undefined);
  return <tr role="row">
    <th scope="row" role="rowheader">{pool.name}</th>
    <td role="cell" data-label="Node">{pool.node.name}</td>
    <td role="cell" data-label="Used">
      <span className="pool-usage" data-tone={status.tone}>
        {used === undefined ? "Unknown" : <>
          <span className="pool-usage-track" aria-hidden="true">
            <span style={{ width: percent.format(Math.max(0, Math.min(1, used))) }} />
          </span>
          {percent.format(used)}
        </>}
      </span>
    </td>
    <td role="cell" data-label="Size">{capacity(used === undefined ? undefined : pool.used_bytes, pool.size_bytes)}</td>
    <td role="cell" data-label="Promised · ratio">
      <span>{capacity(pool.promised_bytes, pool.disk_limit_gib === undefined ? undefined : pool.disk_limit_gib * gib)}
        {" · "}{setting(pool.disk_overcommit, pool.effective_disk_overcommit, "×")}</span>
    </td>
    <td role="cell" data-label="Warn at">{setting(pool.warn_pct, pool.effective_warn_pct, "%")}</td>
    <td role="cell" data-label="Block at">{setting(pool.block_pct, pool.effective_block_pct, "%")}</td>
    <td role="cell" data-label="Status"><StatusBadge variant={status.tone}>{status.label}</StatusBadge></td>
    <td role="cell" className="pool-action-cell"><PoolActions pool={pool} permitted={permitted} /></td>
  </tr>;
}

export function PoolsView({ owner, commandsFor, children }: {
  owner: ReturnType<typeof useStoragePools>;
  commandsFor: (pool: StoragePool) => PoolCommands;
  children?: ReactNode;
}) {
  const { read, size, pageNumber, refresh, resize, previous, next } = owner;
  const [filter, setFilter] = useState("");
  const [node, setNode] = useState("");
  const page = read.kind === "ready" ? read.page : undefined;
  const nodes = new Map(page?.items.map(pool => [pool.node.id, pool.node.name]));
  const activeNode = nodes.has(node) ? node : "";
  const query = filter.trim().toLowerCase();
  const rows = page?.items.filter(pool => pool.name.toLowerCase().includes(query) && (!activeNode || pool.node.id === activeNode)) ?? [];
  const offset = (pageNumber - 1) * size;

  return <RouteShell scope="public" className="pools-main">
    <nav aria-label="Breadcrumb"><a href="/admin/overview/">Cluster</a><span aria-hidden="true">›</span>Storage pools</nav>
    <header className="pools-title">
      <h1>Storage pools</h1>
      {page && <a className="dashboard-button pools-defaults" href="/admin/placement/">Edit defaults</a>}
    </header>
    <p>Each disk must fit in one pool. The block threshold applies even when promised space remains.</p>
    {read.kind === "loading" && <Skeleton label="Loading storage pools…" />}
    {read.kind === "failed" && (read.status === 403 || read.status === 401
      ? <ErrorState title="Storage pool access was refused." instruction="Sign in with a cluster administrator account."
        requestId={read.requestId} />
      : <ErrorState title="Storage pools could not be loaded." instruction="Try again to refresh the list."
        requestId={read.requestId} action={<Button onClick={refresh}>Retry</Button>} />)}
    {page && <>
      <section className="pools-panel" aria-labelledby="pools-heading">
        <header className="pools-panel-header">
          <div className="pools-toolbar">
            <h2 id="pools-heading">Pools <span>({page.total_size})</span></h2>
            <Button className="pool-icon-button pools-refresh" onClick={refresh} aria-label="Refresh storage pools">
              <span aria-hidden="true">↻</span>
            </Button>
          </div>
          <div className="pools-filters">
            <input aria-label="Filter pools on this page" placeholder="Filter pools" type="search"
              value={filter} onChange={event => setFilter(event.target.value)} />
            <select aria-label="Filter by node on this page" value={activeNode} onChange={event => setNode(event.target.value)}>
              <option value="">Node</option>
              {[...nodes].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </div>
        </header>
        <table role="table" aria-label="Storage pools">
          <thead role="rowgroup"><tr role="row">
            {["Pool", "Node", "Used", "Size", "Promised · ratio", "Warn at", "Block at", "Status", "Actions"].map(label =>
              <th key={label} role="columnheader" scope="col" aria-sort={label === "Pool" ? "ascending" : undefined}>
                {label === "Actions" ? <span className="visually-hidden">{label}</span> : label}
                {label === "Pool" && <span aria-hidden="true"> ↑</span>}
              </th>)}
          </tr></thead>
          <tbody role="rowgroup">{rows.map(pool => <PoolRow key={pool.id} pool={pool} permitted={commandsFor(pool)} />)}</tbody>
        </table>
        {!rows.length && <EmptyState message={query || activeNode ? "No pools match these filters on this page." : "No storage pools."} />}
        <footer className="pools-footer">
          <label>Rows per page <select value={size} onChange={event => { setNode(""); resize(Number(event.target.value)); }}>
            {[10, 25, 50, 100].map(choice => <option key={choice}>{choice}</option>)}
          </select></label>
          <div>
            <span>{page.items.length ? `${offset + 1}–${offset + page.items.length} of ${page.total_size}` : `0 of ${page.total_size}`}</span>
            <Button className="pool-icon-button" aria-label="Previous page" disabled={pageNumber === 1}
              onClick={() => { setNode(""); previous(); }}>‹</Button>
            <span aria-current="page">{pageNumber}</span>
            <Button className="pool-icon-button" aria-label="Next page" disabled={!page.next_page_token}
              onClick={() => { setNode(""); next(); }}>›</Button>
          </div>
        </footer>
      </section>
      <p className="pools-note">Bold values override cluster defaults. Existing workloads continue running when a pool reaches its limit.</p>
    </>}
    {children}
  </RouteShell>;
}
