// A75's read-only panel. The node detail owner supplies results and handles navigation and reads.
import { useId } from "react";
import type { RefObject } from "react";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { GetNodeInput, GetNodeOutput, Page, Problem, Ref } from "../../../data/contract";
import "./node-workloads.css";

// listNodeWorkloads, NodeWorkloadList and NodeWorkload are in OpenAPI but absent
// from the generated dashboard bindings.
export type ListNodeWorkloadsInput = GetNodeInput & {
  page_size?: number;
  page_token?: string;
  order_by?: string;
};

type NodeWorkload = {
  id: string;
  name: string;
  project: Ref;
  kind: "orb" | "spark" | "cube";
  state: "pending" | "creating" | "running" | "stopped" | "unknown" | "failed" | "deleting";
  millivcpu: number;
  ram_mib: number;
};

export type ListNodeWorkloadsOutput = Page & { items: NodeWorkload[] };

type WorkloadRead =
  | { kind: "loading"; expectedRows?: number; total_size?: number }
  | { kind: "ready"; page: ListNodeWorkloadsOutput }
  | { kind: "denied" | "error"; problem?: Pick<Problem, "request_id"> };

export type NodeWorkloadsInput = {
  read: WorkloadRead;
  query?: Omit<ListNodeWorkloadsInput, "node">;
  // Null points to the first page. Undefined means there is no previous page.
  previousPageToken?: string | null;
  onRead?: (input: ListNodeWorkloadsInput) => void;
  onOverview: (nodeId: GetNodeInput["node"]) => void;
};

const columns = ["Name", "Project", "Type", "Status", "vCPU", "RAM"];
const kinds = { orb: "Orb", spark: "Spark", cube: "Cube" };
const states = {
  pending: ["Pending", "info"],
  creating: ["Creating", "info"],
  running: ["Running", "success"],
  stopped: ["Stopped", "neutral"],
  unknown: ["Unknown", "neutral"],
  failed: ["Failed", "error"],
  deleting: ["Deleting", "warning"],
} as const;

const cpu = new Intl.NumberFormat("en", { maximumFractionDigits: 3 });
const ram = new Intl.NumberFormat("en", { maximumFractionDigits: 10 });

function WorkloadRow({ item, unreachable }: { item: NodeWorkload; unreachable: boolean }) {
  const [status, tone] = states[unreachable ? "unknown" : item.state];
  const values = [
    item.project.name, kinds[item.kind], <StatusBadge variant={tone}>{status}</StatusBadge>,
    cpu.format(item.millivcpu / 1000), `${ram.format(item.ram_mib / 1024)} GiB`,
  ];
  return <tr role="row">
    <th role="rowheader" scope="row">{item.name}</th>
    {values.map((value, index) => <td role="cell" key={columns[index + 1]}>
      <span className="node-workloads-mobile-label" aria-hidden="true">{columns[index + 1]}</span>
      <span>{value}</span>
    </td>)}
  </tr>;
}

export function NodeWorkloads({ node, workloads, heading }: {
  node: GetNodeOutput;
  workloads: NodeWorkloadsInput;
  heading: RefObject<HTMLHeadingElement | null>;
}) {
  const titleId = useId();
  const { read, query, previousPageToken, onRead } = workloads;
  const page = read.kind === "ready" ? read.page : undefined;
  const total = page?.total_size ?? (read.kind === "loading" ? read.total_size : undefined);
  const next = page?.next_page_token;
  const { allocated } = node;
  const cpuAllocation = allocated?.millivcpu === undefined
    ? "vCPU allocation unavailable" : `${cpu.format(allocated.millivcpu / 1000)} vCPU allocated`;
  const ramAllocation = allocated?.ram_mib === undefined
    ? "RAM allocation unavailable" : `${ram.format(allocated.ram_mib / 1024)} GiB RAM allocated`;

  function readPage(token?: string) {
    const { page_size, order_by } = query ?? {};
    heading.current?.focus();
    onRead?.({ node: node.id, page_size, order_by, page_token: token });
  }

  return <section className="node-workloads" aria-labelledby={titleId}>
    <header className="node-workloads-header">
      <h2 id={titleId} tabIndex={-1} ref={heading}>Workloads{total !== undefined && ` (${total})`}</h2>
      <p>All projects on {node.name} · {cpuAllocation} · {ramAllocation} · Stopped workloads retain their allocation.</p>
    </header>
    {read.kind === "loading" && <div className="visually-hidden"><Skeleton layout="status" label="Loading node workloads…" /></div>}
    {(read.kind === "loading" || !!page?.items.length) && <table role="table"
      aria-labelledby={titleId} aria-hidden={read.kind === "loading" || undefined}>
      <thead role="rowgroup"><tr role="row">
        {columns.map(column => <th role="columnheader" scope="col" key={column}>{column}</th>)}
      </tr></thead>
      <tbody role="rowgroup">
        {read.kind === "loading" ? Array.from({ length: read.expectedRows ?? 2 }, (_, index) => (
          <tr key={index}>{columns.map(column => <td key={column}>
            <Skeleton layout="shape" className="node-workloads-placeholder" />
          </td>)}</tr>
        )) : page?.items.map(item => <WorkloadRow key={item.id} item={item} unreachable={node.health === "unreachable"} />)}
      </tbody>
    </table>}
    {page?.items.length === 0 && <EmptyState message={page.total_size === 0
      ? "No workloads on this node." : "No workloads on this page."} />}
    {(read.kind === "denied" || read.kind === "error") && <ErrorState
      title="Could not load node workloads"
      instruction={read.kind === "denied" ? "You don’t have permission to view these workloads."
        : onRead ? "Try loading the workloads again." : "Return to Overview."}
      requestId={read.problem?.request_id}
      action={read.kind === "error" && onRead ? <Button onClick={() => readPage(query?.page_token)}>Retry</Button> : undefined}
    />}
    {page && onRead && (previousPageToken !== undefined || next) && <footer className="node-workloads-pages">
      {previousPageToken !== undefined && <Button onClick={() => readPage(previousPageToken ?? undefined)}>Previous page</Button>}
      {next && <Button onClick={() => readPage(next)}>Next page</Button>}
    </footer>}
  </section>;
}
