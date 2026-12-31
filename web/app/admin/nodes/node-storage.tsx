// A76 renders node-scoped read results and delegates navigation and reads to the owner.
import { ArrowRight } from "lucide-react";
import { useId, useRef } from "react";
import type { ReactNode, RefObject } from "react";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import type {
  GetNodeInput, GetNodeOutput, ListStoragePoolsInput, ListStoragePoolsOutput, Page, Problem, Ref, StoragePool,
} from "../../../data/contract";
import "./node-storage.css";

// listNodeVolumes, NodeVolumeList and NodeVolume are in OpenAPI but absent
// from the generated dashboard bindings.
export type ListNodeVolumesInput = GetNodeInput & {
  page_size?: number;
  page_token?: string;
  order_by?: string;
};

type NodeVolume = {
  id: string;
  name: string;
  project: Ref;
  pool: Ref;
  size_gib: number;
  workload: Ref | null;
  attachment: "in_use" | "detached";
};

export type ListNodeVolumesOutput = Page & { items: NodeVolume[] };

type CollectionRead<Output> =
  | { kind: "loading"; expectedRows?: number; total_size?: number }
  | { kind: "ready"; page: Output }
  | { kind: "denied" | "error"; problem?: Pick<Problem, "request_id"> };

type CollectionInput<Query, Output> = {
  read: CollectionRead<Output>;
  query?: Omit<Query, "node">;
  // Null returns to the first page. Undefined means there is no previous page.
  previousPageToken?: string | null;
  onRead?: (input: Query) => void;
};

export type NodeStorageInput = {
  pools: CollectionInput<ListStoragePoolsInput, ListStoragePoolsOutput>;
  volumes: CollectionInput<ListNodeVolumesInput, ListNodeVolumesOutput> & { offset?: number };
  onOverview: (nodeId: GetNodeInput["node"]) => void;
};

const poolColumns = ["Pool", "Device", "Used", "Promised", "Ratio", "Warn / block", "Status"];
const volumeColumns = ["Volume", "Project", "Pool", "Workload", "Size", "Status"];
const poolStatuses = {
  healthy: ["Healthy", "success"],
  warning: ["Warning", "warning"],
  blocked: ["Blocked", "error"],
  unknown: ["Unknown", "neutral"],
} as const;
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2, useGrouping: false });
const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });
const gib = 1024 ** 3;
const tib = 1024 * gib;

function capacity(bytes?: number, limit?: number) {
  if (bytes === undefined && limit === undefined) return "Unavailable";
  const unit = (limit ?? bytes ?? 0) >= tib ? tib : gib;
  const used = bytes === undefined ? "—" : number.format(bytes / unit);
  const maximum = limit === undefined ? "—" : number.format(limit / unit);
  return `${used} / ${maximum} ${unit === tib ? "TiB" : "GiB"}`;
}

function threshold(override?: number | null, effective?: number) {
  const value = override ?? effective;
  return value === undefined ? "—" : `${number.format(value)}%`;
}

function poolValues(pool: StoragePool, unreachable: boolean): ReactNode[] {
  const [status, tone] = poolStatuses[unreachable ? "unknown" : pool.state];
  const used = status === "Unknown" ? undefined : pool.used_bytes;
  const usage = used === undefined ? undefined : pool.usage ?? (pool.size_bytes > 0 ? used / pool.size_bytes : undefined);
  const limit = pool.disk_limit_gib === undefined ? undefined : pool.disk_limit_gib * gib;
  const ratio = pool.disk_overcommit ?? pool.effective_disk_overcommit;

  return [
    // StoragePool does not expose a device path.
    "Unavailable",
    usage === undefined ? capacity(used, pool.size_bytes) : `${capacity(used, pool.size_bytes)} · ${percent.format(usage)}`,
    capacity(pool.promised_bytes, limit),
    ratio === undefined ? "Unavailable" : `${number.format(ratio)}×${pool.disk_overcommit === null ? " inherited" : ""}`,
    `${threshold(pool.warn_pct, pool.effective_warn_pct)} / ${threshold(pool.block_pct, pool.effective_block_pct)}`,
    <StatusBadge variant={tone}>{status}</StatusBadge>,
  ];
}

function volumeValues(volume: NodeVolume): ReactNode[] {
  const attached = volume.attachment === "in_use";
  return [
    volume.project.name, volume.pool.name, volume.workload?.name ?? "—", `${number.format(volume.size_gib)} GiB`,
    <StatusBadge variant={attached ? "success" : "neutral"}>{attached ? "Attached" : "Detached"}</StatusBadge>,
  ];
}

function StorageCollection<Row extends { id: string; name: string }>({
  title, description, columns, read, heading, values, onPage, pageToken, previousPageToken, offset,
}: {
  title: string;
  description: string;
  columns: readonly string[];
  read: CollectionRead<Page & { items: Row[] }>;
  heading: RefObject<HTMLHeadingElement | null>;
  values: (row: Row) => ReactNode[];
  onPage?: (token?: string) => void;
  pageToken?: string;
  previousPageToken?: string | null;
  offset?: number;
}) {
  const titleId = useId();
  const page = read.kind === "ready" ? read.page : undefined;
  const loading = read.kind === "loading";
  const total = page?.total_size ?? (loading ? read.total_size : undefined);
  const rowCount = page?.items.length ?? (loading ? read.expectedRows ?? 1 : 0);
  const range = offset !== undefined && total !== undefined && rowCount > 0
    ? `Showing ${offset + 1}–${offset + rowCount} of ${total} · ` : "";
  const next = page?.next_page_token;
  const reservePages = loading && total !== undefined && total > rowCount;
  const titleLower = title.toLowerCase();

  function readPage(token?: string) {
    heading.current?.focus();
    onPage?.(token);
  }

  return <div className="node-storage-collection">
    <section className="node-storage-panel" aria-labelledby={titleId}>
      <header className="node-storage-header">
        <h2 id={titleId} tabIndex={-1} ref={heading}>{title}{total !== undefined && ` (${total})`}</h2>
        <p>{range}{description}</p>
      </header>
      {loading && <div className="visually-hidden"><Skeleton layout="status" label={`Loading ${titleLower}…`} /></div>}
      {(loading || rowCount > 0) && <table role="table" aria-labelledby={titleId} aria-hidden={loading || undefined}>
        <thead role="rowgroup"><tr role="row">
          {columns.map(column => <th role="columnheader" scope="col" key={column}>{column}</th>)}
        </tr></thead>
        <tbody role="rowgroup">
          {loading ? Array.from({ length: rowCount }, (_, index) => <tr key={index} role="row">
            {columns.map((column, cell) => cell === 0
              ? <th key={column} scope="row"><Skeleton layout="shape" className="node-storage-placeholder" /></th>
              : <td key={column}><span className="node-storage-mobile-label">{column}</span>
                <Skeleton layout="shape" className="node-storage-placeholder" /></td>)}
          </tr>) : page?.items.map(row => <tr key={row.id} role="row">
            <th role="rowheader" scope="row">{row.name}</th>
            {values(row).map((value, index) => <td role="cell" key={columns[index + 1]}>
              <span className="node-storage-mobile-label" aria-hidden="true">{columns[index + 1]}</span>
              <span>{value}</span>
            </td>)}
          </tr>)}
        </tbody>
      </table>}
      {page?.items.length === 0 && <EmptyState
        message={`No ${titleLower} ${page.total_size === 0 ? "on this node" : "on this page"}.`} />}
      {(read.kind === "denied" || read.kind === "error") && <ErrorState
        title={`Could not load ${titleLower}`}
        instruction={read.kind === "denied" ? `You don’t have permission to view these ${titleLower}.`
          : onPage ? `Try loading the ${titleLower} again.` : "Return to Overview."}
        requestId={read.problem?.request_id}
        action={read.kind === "error" && onPage
          ? <Button onClick={() => readPage(pageToken)}>Retry</Button> : undefined}
      />}
    </section>
    {onPage && (previousPageToken !== undefined || next || reservePages) && <footer className="node-storage-pages">
      {page && previousPageToken !== undefined && <Button onClick={() => readPage(previousPageToken ?? undefined)}>Previous page</Button>}
      {next && <Button onClick={() => readPage(next)}>Next page <ArrowRight size={14} aria-hidden="true" /></Button>}
    </footer>}
  </div>;
}

export function NodeStorage({ node, storage, heading }: {
  node: GetNodeOutput;
  storage: NodeStorageInput;
  heading: RefObject<HTMLHeadingElement | null>;
}) {
  const volumesHeading = useRef<HTMLHeadingElement>(null);
  const { pools, volumes } = storage;
  return <div className="node-storage">
    <StorageCollection title="Storage pools" description="Physical use and logical promises are checked independently for each pool."
      columns={poolColumns} read={pools.read} heading={heading}
      values={pool => poolValues(pool, node.health === "unreachable")}
      pageToken={pools.query?.page_token} previousPageToken={pools.previousPageToken}
      onPage={pools.onRead && (page_token => pools.onRead?.({ ...pools.query, node: node.id, page_token }))} />
    <StorageCollection title="Volumes" description="Includes detached volumes that still count against the pool limit."
      columns={volumeColumns} read={volumes.read} heading={volumesHeading} values={volumeValues}
      offset={volumes.offset ?? (volumes.query?.page_token ? undefined : 0)}
      pageToken={volumes.query?.page_token} previousPageToken={volumes.previousPageToken}
      onPage={volumes.onRead && (page_token => volumes.onRead?.({ ...volumes.query, node: node.id, page_token }))} />
  </div>;
}
