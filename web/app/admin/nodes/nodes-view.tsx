// Presents the node list, its selected details and entry points into node actions.
import { useRef, useState } from "react";
import type { MouseEvent } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { Node } from "../../../data/contract";
import { AddNode } from "./add-node";
import { NodeActions } from "./node-actions";
import type { NodeCommand } from "./node-actions";
import type { useNodes } from "./use-nodes";
import "./nodes.css";

type Owner = ReturnType<typeof useNodes>;
export function downDuration(since?: string | null, now = Date.now()) {
  if (!since || !Number.isFinite(Date.parse(since))) return "Down since unknown";
  const minutes = Math.max(0, Math.floor((now - Date.parse(since)) / 60000));
  return `Down for ${minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} hr ${minutes % 60} min`}`;
}
const date = (value?: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString() : "Unknown";
const amount = (value?: number, divisor = 1) => value == null ? "Unknown" : String(value / divisor);
function Row({ node, open }: {
  node: Node;
  open: (event: MouseEvent<HTMLButtonElement>, command?: NodeCommand) => void;
}) {
  const down = node.health === "unreachable";
  return <tr>
    <th scope="row" data-label="Node"><button className="nodes-link" onClick={event => open(event)}>{node.name}</button>{node.is_leader && <span> · Leader</span>}</th>
    <td data-label="Role">{node.role}{node.stand_in_at && <small>Stand-in eligibility time: {date(node.stand_in_at)}</small>}</td>
    <td data-label="Status"><StatusBadge variant={down ? "error" : node.health === "ready" ? "success" : "warning"}>{down ? "Down" : node.health}</StatusBadge>{down && <small>{downDuration(node.down_since)}</small>}</td>
    <td data-label="Leader rank">{node.leader_rank ?? "Unknown"}</td><td data-label="Preferred">{node.preferred_control == null ? "Unknown" : node.preferred_control ? "Yes" : "No"}</td>
    <td data-label="vCPU allocated">{down ? "Unknown" : amount(node.allocated?.millivcpu, 1000)} / {amount(node.allocated?.millivcpu_limit, 1000)}</td>
    <td data-label="RAM allocated">{down ? "Unknown" : amount(node.allocated?.ram_mib)} / {amount(node.allocated?.ram_limit_mib)} MiB</td>
    <td data-label="CPU usage">Unknown</td><td data-label="RAM usage">Unknown</td>
    <td data-label="Certificate">{node.certificate?.renews_at ? `Renews ${date(node.certificate.renews_at)}` : "Unknown"}</td>
    <td data-label="Action"><Button onClick={event => open(event, "settings")} aria-label={`View and edit ${node.name}`}>View / edit</Button></td>
  </tr>;
}
const focusHeading = (heading: HTMLHeadingElement | null) => heading?.focus();

export function NodesView({ owner }: { owner: Owner }) {
  const [filter, setFilter] = useState(""); const [role, setRole] = useState("all");
  const [command, setCommand] = useState<NodeCommand>();
  const detailOpener = useRef<HTMLButtonElement>(null);
  const actionsTrigger = useRef<HTMLButtonElement>(null);
  const enrollmentTrigger = useRef<HTMLButtonElement>(null);
  const { page, navigation: nav, selected: node, draft, enrollment } = owner;
  const rows = page?.items.filter(n => n.name.toLowerCase().includes(filter.toLowerCase()) && (role === "all" || n.role === role)) ?? [];
  return <><RouteShell scope="public" className="nodes-main">
    <nav aria-label="Breadcrumb"><a href="/admin/overview/">Cluster</a> › Nodes</nav>
    <div className="nodes-heading"><h1>Nodes</h1>
      {page && <Button variant="primary" ref={enrollmentTrigger} aria-haspopup="dialog"
        aria-disabled={enrollment.denied} onClick={enrollment.open}>Add node</Button>}
    </div>
    <p>Allocation includes stopped workloads. Live usage is unavailable while a node is down.</p>
    {owner.loading && <p role="status">Loading nodes…</p>}
    {owner.error && <Alert tone="error">Could not load nodes. {owner.error} <Button onClick={owner.refresh}>Retry</Button></Alert>}
    {owner.notice && !node && <Alert tone="error">{owner.notice}</Alert>}
    {page && <section className="nodes-panel" aria-labelledby="nodes-heading">
      <header><h2 id="nodes-heading">Nodes <span>({page.total_size})</span></h2><Button onClick={owner.refresh}>Refresh</Button></header>
      <div className="nodes-tools"><label>Filter nodes <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filter nodes" /></label>
        <label>Role <select value={role} onChange={e => setRole(e.target.value)}><option value="all">All roles</option><option value="voter">Voter</option><option value="learner">Learner</option><option value="compute">Compute</option></select></label>
        <label>Order <select value={nav.sort} onChange={e => owner.change({ sort: e.target.value })}><option value="name asc">Name ascending</option><option value="name desc">Name descending</option></select></label></div>
      <p className="nodes-filter-note">Filters apply to this page.</p>
      <table><thead><tr>{["Node", "Role", "Status", "Leader rank", "Preferred", "vCPU allocated", "RAM allocated", "CPU usage", "RAM usage", "Certificate", "Action"].map(x => <th scope="col" key={x}>{x}</th>)}</tr></thead>
        <tbody>{rows.map(n => <Row key={n.id} node={n} open={(event, nextCommand) => {
          if (node && owner.pending) return;
          detailOpener.current = event.currentTarget;
          setCommand(nextCommand);
          void owner.open(n);
        }} />)}</tbody></table>
      {!rows.length && <p className="nodes-empty">{filter || role !== "all" ? "No nodes match these filters on this page." : "No nodes on this page."}</p>}
      <footer><label>Rows per page <select value={nav.size} onChange={e => owner.change({ size: Number(e.target.value) })}>{[10, 25, 50, 100].map(n => <option key={n}>{n}</option>)}</select></label>
        <span>Page {nav.number} · {page.total_size} total</span><Button onClick={owner.previous} disabled={nav.number === 1}>Previous</Button><Button onClick={owner.next} disabled={!page.next_page_token}>Next</Button></footer>
    </section>}
    <p>Only nodes that can serve every configured VIP may vote. If no candidate can serve all configured VIPs, the voter set stays unchanged. A stand-in eligibility time indicates when a replacement could be promoted if the node remains down.</p>
    {node && draft && <section className="nodes-detail" aria-labelledby="node-detail-title">
      <header>
        <h2 id="node-detail-title" ref={focusHeading} tabIndex={-1}>{node.name} · Details</h2>
        <NodeActions key={node.id} node={node} permitted={owner.permitted} triggerRef={actionsTrigger}
          onCommand={next => { if (owner.permitted.includes(next)) setCommand(next); }} />
        <Button onClick={() => { owner.close(); detailOpener.current?.focus(); }} disabled={owner.pending}>Close</Button>
      </header>
      {owner.notice && <Alert tone="info">{owner.notice}</Alert>}
      <dl><div><dt>Node ID</dt><dd>{node.id}</dd></div><div><dt>Joined</dt><dd>{date(node.joined_at)}</dd></div><div><dt>CPU threads</dt><dd>{node.cpu_threads}</dd></div><div><dt>RAM</dt><dd>{node.ram_mib} MiB</dd></div><div><dt>Disk device</dt><dd>{node.disk_device ?? "Unknown"}</dd></div><div><dt>Additional disks</dt><dd>{node.additional_disk_devices?.join(", ") || "None reported"}</dd></div><div><dt>Effective CPU overcommit</dt><dd>{node.effective_cpu_overcommit ?? "Unknown"}</dd></div></dl>
      {command && owner.permitted.includes(command) && <div className="nodes-command" key={command}>
        <h3 tabIndex={-1} ref={focusHeading}>{command === "settings" ? "Node settings" : command === "storage" ? "Storage pools" : "Node certificate"}</h3>
        {command === "storage" && <Alert tone="error">Storage pools unavailable for this node.</Alert>}
        {command === "certificate" && <dl>
          <div><dt>Serial</dt><dd>{node.certificate?.serial || "Unknown"}</dd></div>
          <div><dt>Expires</dt><dd>{date(node.certificate?.not_after)}</dd></div>
          <div><dt>Renewal</dt><dd>{date(node.certificate?.renews_at)}</dd></div>
        </dl>}
        {command === "settings" && <>
          <p>Latest saved: preferred control {node.preferred_control == null ? "Unknown" : node.preferred_control ? "Yes" : "No"}; leader rank {node.leader_rank ?? "Unknown"}; CPU override {node.cpu_overcommit ?? "Inherited"}.</p>
          <form onSubmit={e => { e.preventDefault(); void owner.save("control"); }}><h3>Control preferences</h3>
            <FormField id="node-preferred_control" label="Preferred control" messages={owner.fields.preferred_control}>{props => <select {...props} value={String(draft.preferred_control)} onChange={e => owner.edit("preferred_control", e.target.value === "true")}><option value="true">Yes</option><option value="false">No</option></select>}</FormField>
            <FormField id="node-leader_rank" label="Leader rank" hint="Lower rank leads first." messages={owner.fields.leader_rank}>{props => <input {...props} type="number" min="0" step="1" value={draft.leader_rank} onChange={e => owner.edit("leader_rank", e.target.value)} />}</FormField>
            <Button type="submit" variant="primary" pending={owner.pending} pendingLabel="Saving…" disabled={!node.etag}>Save control preferences</Button></form>
          <form onSubmit={e => { e.preventDefault(); void owner.save("cpu"); }}><h3>CPU overcommit</h3>
            <FormField id="node-cpu_overcommit" label="CPU overcommit override" hint="Leave blank to inherit the cluster setting." messages={owner.fields.cpu_overcommit}>{props => <input {...props} type="number" min="1" step="any" value={draft.cpu_overcommit} onChange={e => owner.edit("cpu_overcommit", e.target.value)} />}</FormField>
            <Button type="submit" variant="primary" pending={owner.pending} pendingLabel="Saving…" disabled={!node.etag}>Save CPU override</Button></form>
        </>}
        <Button disabled={owner.pending} onClick={() => {
          setCommand(undefined);
          actionsTrigger.current?.focus();
        }}>Back to node details</Button>
      </div>}
    </section>}
  </RouteShell>
    {enrollment.state && <AddNode state={enrollment.state} denied={enrollment.denied} onGenerate={enrollment.generate}
      onCopy={enrollment.copy} onClose={() => { enrollment.close(); enrollmentTrigger.current?.focus(); }} />}
  </>;
}
