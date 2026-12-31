// Renders the selected node's audit page. The owner supplies reads and navigation.
import { ArrowRight } from "lucide-react";
import { useId, type RefObject } from "react";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import type { AuditEvent, GetNodeInput, GetNodeOutput, Page, Problem } from "../../../data/contract";
import "./node-activity.css";

// The generated bindings expose Page and AuditEvent but omit this operation
// and AuditEventList. A77 requires the otherwise optional NodeFilter.
export type ListClusterAuditEventsInput = GetNodeInput & {
  page_size?: number;
  page_token?: string;
  order_by?: string;
  since?: string;
  until?: string;
  project?: string;
  actor?: string;
  q?: string;
};

export type ListClusterAuditEventsOutput = Page & { items: AuditEvent[] };

export type NodeActivityInput = {
  read: { kind: "loading"; expectedRows: number }
    | { kind: "ready"; page: ListClusterAuditEventsOutput }
    | { kind: "denied" | "error"; problem?: Pick<Problem, "request_id"> };
  query?: Omit<ListClusterAuditEventsInput, "node">;
  rangeLabel?: string;
  // OpenAPI leaves detail unstructured. The owner can supply safe display text.
  detailText?: (event: AuditEvent) => string | undefined;
  onRead?: (input: ListClusterAuditEventsInput) => void;
  onOverview: (nodeId: GetNodeInput["node"]) => void;
};

export function NodeActivity({ node, activity, timeZone, heading }: {
  node: GetNodeOutput;
  activity: NodeActivityInput;
  timeZone: string;
  heading: RefObject<HTMLHeadingElement | null>;
}) {
  const title = useId();
  const { read, query, onRead } = activity;
  const loading = read.kind === "loading";
  const page = read.kind === "ready" ? read.page : undefined;
  // The API orders the exact node's events newest first. Ignore unrelated
  // rows if the owner still holds a result for another selection.
  const events = page?.items.filter(event => event.resource_type === "node" && event.resource_id === node.id);
  const formatTime = new Intl.DateTimeFormat("en-GB", {
    timeZone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });
  const zoneLabel = /^[+-]/.test(timeZone)
    ? new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "shortOffset" })
      .formatToParts(0).find(part => part.type === "timeZoneName")?.value.replace("GMT", "UTC")
    : timeZone;
  const columns = [`Time (${zoneLabel ?? timeZone})`, "Actor", "Event", "Details"];
  const filtered = query?.since || query?.until || query?.actor || query?.project || query?.q;
  const next = page?.next_page_token;

  function readPage(pageToken: string | undefined) {
    heading.current?.focus();
    onRead?.({ ...query, node: node.id, page_token: pageToken });
  }

  return <section className="node-activity" aria-labelledby={title}>
    <header className="node-activity-header">
      <h2 id={title} tabIndex={-1} ref={heading}>Node activity</h2>
      <p>{[`Audit events for ${node.name}`, activity.rangeLabel, "Newest first"].filter(Boolean).join(" · ")}</p>
    </header>
    {loading && <div className="visually-hidden"><Skeleton layout="status" label="Loading node activity…" /></div>}
    {(loading || !!events?.length) && <table role="table" aria-labelledby={title} aria-hidden={loading || undefined}>
      <thead role="rowgroup"><tr role="row">
        {columns.map(column => <th key={column} scope="col" role="columnheader">{column}</th>)}
      </tr></thead>
      <tbody role="rowgroup">
        {loading ? Array.from({ length: read.expectedRows }, (_, index) =>
          <tr role="row" key={index}>
            {columns.map(column => <td key={column}>
              <span aria-hidden="true" className="node-activity-mobile-label">{column}</span>
              <Skeleton layout="shape" className="node-activity-placeholder" />
            </td>)}
          </tr>
        ) : events?.map(event => {
          const timestamp = Date.parse(event.at);
          const values = [
            Number.isFinite(timestamp) ? <time dateTime={event.at}>{formatTime.format(timestamp)}</time> : "Unavailable",
            event.actor.name, event.summary, activity.detailText?.(event) || "—",
          ];
          return <tr role="row" key={event.id}>
            {columns.map((column, index) => <td key={column} role="cell">
              <span aria-hidden="true" className="node-activity-mobile-label">{column}</span>
              <span>{values[index]}</span>
            </td>)}
          </tr>;
        })}
      </tbody>
    </table>}
    {events?.length === 0 && <EmptyState message={query?.page_token ? "No audit events on this page."
      : filtered ? "No audit events match this view." : "No audit events for this node."} />}
    {(read.kind === "error" || read.kind === "denied") && <ErrorState
      title="Could not load node activity"
      instruction={read.kind === "denied" ? "You don’t have permission to view this node’s audit events."
        : onRead ? "Try loading the audit events again." : "Return to Overview."}
      requestId={read.problem?.request_id}
      action={read.kind === "error" && onRead
        ? <Button onClick={() => readPage(query?.page_token)}>Retry</Button> : undefined}
    />}
    {next && onRead && <footer className="node-activity-pages">
      <Button onClick={() => readPage(next)}>Next page <ArrowRight size={14} aria-hidden="true" /></Button>
    </footer>}
  </section>;
}
