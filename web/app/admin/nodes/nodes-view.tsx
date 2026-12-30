// Presents the node list, its selected details and entry points into node actions.
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { useId, useLayoutEffect, useRef, useState } from "react";
import type { MouseEvent, RefObject } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import { ConfirmDialog } from "../../../components/ui/confirm-dialog";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { Node } from "../../../data/contract";
import { AddNode } from "./add-node";
import { NodeActions } from "./node-actions";
import type { NodeCommand } from "./node-actions";
import { NodeCertificate } from "./node-certificate";
import { NodeOverview } from "./node-overview";
import type { NodeOverviewInput } from "./node-overview";
import { NodeSettings } from "./node-settings";
import { RemovalProgress } from "./removal-progress";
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
    <th scope="row" data-label="Node"><Button className="nodes-link" onClick={event => open(event)}>{node.name}</Button>{node.is_leader && <span> · Leader</span>}</th>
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

function RemoveNode({ node, canRemove, onRemove, trigger }: {
  node: Node;
  canRemove: boolean;
  onRemove: Owner["remove"];
  trigger: RefObject<HTMLButtonElement | null>;
}) {
  const field = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  if (!node.etag && !open) return null;
  return <ConfirmDialog open={open} onOpenChange={next => {
    setOpen(next);
    setName("");
    setError("");
  }} trigger={<Button ref={trigger} aria-disabled={!canRemove}>Remove node</Button>}
    title={`Remove ${node.name}?`} destructive confirmLabel={`Remove ${node.name}`} pendingLabel="Requesting removal…"
    description="Removal revokes the node’s certificate. It needs a new token to rejoin. Workloads and disks on the node are lost unless backed up."
    confirmDisabled={!canRemove || name !== node.name} messages={error ? [error] : []}
    onConfirm={async () => {
      setError("");
      const failure = await onRemove(name);
      setName("");
      if (failure) setError(failure);
      else setOpen(false);
    }} onConfirmError={() => setError("Could not confirm removal.")}>
    <FormField id={field} label={`Type ${node.name} to confirm`}>
      {control => <Input {...control} autoComplete="off" value={name} onChange={event => setName(event.target.value)} />}
    </FormField>
  </ConfirmDialog>;
}

export function NodesView({ owner, overviewFor }: {
  owner: Owner;
  overviewFor?: (node: Node) => NodeOverviewInput;
}) {
  const [filter, setFilter] = useState(""); const [role, setRole] = useState("all");
  const [command, setCommand] = useState<NodeCommand>();
  const detailOpener = useRef<HTMLButtonElement>(null);
  const commandOpener = useRef<HTMLButtonElement>(null);
  const actionsTrigger = useRef<HTMLButtonElement>(null);
  const enrollmentTrigger = useRef<HTMLButtonElement>(null);
  const nodesHeading = useRef<HTMLHeadingElement>(null);
  const removeTrigger = useRef<HTMLButtonElement>(null);
  const restoreOverviewFocus = useRef(false);
  const [showOperation, setShowOperation] = useState(false);
  const { page, navigation: nav, selected: node, draft, enrollment, removal } = owner;
  const overview = node && !command ? overviewFor?.(node) : undefined;
  const showingOverview = !!overview;
  useLayoutEffect(() => {
    if (!showingOverview && restoreOverviewFocus.current) {
      restoreOverviewFocus.current = false;
      detailOpener.current?.focus();
    }
  }, [showingOverview]);
  const rows = page?.items.filter(n => n.name.toLowerCase().includes(filter.toLowerCase()) && (role === "all" || n.role === role)) ?? [];
  const openCommand = (next: NodeCommand | undefined, opener: HTMLButtonElement | null) => {
    commandOpener.current = opener;
    setCommand(next);
  };
  const closeCommand = () => {
    setCommand(undefined);
    commandOpener.current?.focus();
  };
  return <><RouteShell scope="public" className={showingOverview ? "nodes-main nodes-main--overview" : "nodes-main"}>
    <nav aria-label="Breadcrumb"><a href="/admin/overview/">Cluster</a> › Nodes</nav>
    <div className="nodes-heading"><h1 ref={nodesHeading} tabIndex={-1}>Nodes</h1>
      {removal.canReopen && <Button onClick={removal.reopen}>View removal progress</Button>}
      {page && <Button variant="primary" ref={enrollmentTrigger} aria-haspopup="dialog"
        aria-disabled={enrollment.denied} onClick={enrollment.open}>Add node</Button>}
    </div>
    <p>Allocation includes stopped workloads. Live usage is unavailable while a node is down.</p>
    {owner.loading && <p role="status">Loading nodes…</p>}
    {owner.error && <Alert tone="error">Could not load nodes. {owner.error} <Button onClick={owner.refresh}>Retry</Button></Alert>}
    {owner.notice && !node && <Alert tone="error">{owner.notice}</Alert>}
    {page && <section className="nodes-panel" aria-labelledby="nodes-heading">
      <header><h2 id="nodes-heading">Nodes <span>({page.total_size})</span></h2><Button onClick={owner.refresh}>Refresh</Button></header>
      <div className="nodes-tools"><Label>Filter nodes <Input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filter nodes" /></Label>
        <Label>Role <Select value={role} onValueChange={next => setRole(next)}><SelectItem value="all">All roles</SelectItem><SelectItem value="voter">Voter</SelectItem><SelectItem value="learner">Learner</SelectItem><SelectItem value="compute">Compute</SelectItem></Select></Label>
        <Label>Order <Select value={nav.sort} onValueChange={next => owner.change({ sort: next })}><SelectItem value="name asc">Name ascending</SelectItem><SelectItem value="name desc">Name descending</SelectItem></Select></Label></div>
      <p className="nodes-filter-note">Filters apply to this page.</p>
      <table><thead><tr>{["Node", "Role", "Status", "Leader rank", "Preferred", "vCPU allocated", "RAM allocated", "CPU usage", "RAM usage", "Certificate", "Action"].map(x => <th scope="col" key={x}>{x}</th>)}</tr></thead>
        <tbody>{rows.map(n => <Row key={n.id} node={n} open={(event, nextCommand) => {
          if (node && owner.pending) return;
          detailOpener.current = event.currentTarget;
          openCommand(nextCommand, event.currentTarget);
          void owner.open(n);
        }} />)}</tbody></table>
      {!rows.length && <p className="nodes-empty">{filter || role !== "all" ? "No nodes match these filters on this page." : "No nodes on this page."}</p>}
      <footer><Label>Rows per page <Select value={nav.size} onValueChange={next => owner.change({ size: Number(next) })}>{[10, 25, 50, 100].map(n => <SelectItem key={n} value={n}>{n}</SelectItem>)}</Select></Label>
        <span>Page {nav.number} · {page.total_size} total</span><Button onClick={owner.previous} disabled={nav.number === 1}>Previous</Button><Button onClick={owner.next} disabled={!page.next_page_token}>Next</Button></footer>
    </section>}
    <p>Only nodes that can serve every configured VIP may vote. If no candidate can serve all configured VIPs, the voter set stays unchanged. A stand-in eligibility time indicates when a replacement could be promoted if the node remains down.</p>
    {node && overview && <NodeOverview key={node.id} node={node}
      overview={{ ...overview, canRemove: owner.canRemove && overview.canRemove }}
      onBack={() => {
        restoreOverviewFocus.current = true;
        owner.close();
      }} />}
    {node && draft && !overview && <section className="nodes-detail" aria-labelledby="node-detail-title">
      <header>
        <h2 id="node-detail-title" ref={focusHeading} tabIndex={-1}>{node.name} · Details</h2>
        <RemoveNode key={`remove-${node.id}`} node={node} canRemove={owner.canRemove} onRemove={owner.remove} trigger={removeTrigger} />
        <NodeActions key={node.id} node={node} permitted={owner.permitted} triggerRef={actionsTrigger}
          onCommand={next => {
            if (!owner.permitted.includes(next)) return;
            openCommand(next, actionsTrigger.current);
            if (next === "certificate") void owner.openCertificate();
          }} />
        <Button onClick={() => { owner.close(); detailOpener.current?.focus(); }} disabled={owner.pending}>Close</Button>
      </header>
      {owner.notice && <Alert tone="info">{owner.notice}</Alert>}
      <dl><div><dt>Node ID</dt><dd>{node.id}</dd></div><div><dt>Joined</dt><dd>{date(node.joined_at)}</dd></div><div><dt>CPU threads</dt><dd>{node.cpu_threads}</dd></div><div><dt>RAM</dt><dd>{node.ram_mib} MiB</dd></div><div><dt>Disk device</dt><dd>{node.disk_device ?? "Unknown"}</dd></div><div><dt>Additional disks</dt><dd>{node.additional_disk_devices?.join(", ") || "None reported"}</dd></div><div><dt>Effective CPU overcommit</dt><dd>{node.effective_cpu_overcommit ?? "Unknown"}</dd></div></dl>
      {command === "storage" && owner.permitted.includes(command) && <div className="nodes-command" key={command}>
        <h3 tabIndex={-1} ref={focusHeading}>Storage pools</h3>
        <Alert tone="error">Storage pools unavailable for this node.</Alert>
        <Button disabled={owner.pending} onClick={closeCommand}>Back to node details</Button>
      </div>}
    </section>}
  </RouteShell>
    {command === "certificate" && owner.certificate &&
      <NodeCertificate state={owner.certificate} onRetry={owner.openCertificate} onClose={() => {
        owner.closeCertificate();
        closeCommand();
        if (!node) detailOpener.current?.focus();
      }} />}
    {node && draft && command === "settings" && (owner.permitted.includes(command) || owner.settingsNotice) &&
      <NodeSettings key={node.id} node={node} draft={draft} editable={owner.editable} changed={owner.changed}
        saving={owner.saving} notice={owner.settingsNotice} fields={owner.fields} onEdit={owner.edit} onSave={owner.save}
        onClose={closeCommand} />}
    {enrollment.state && <AddNode state={enrollment.state} denied={enrollment.denied} onGenerate={enrollment.generate}
      onCopy={enrollment.copy} onBack={enrollment.back}
      onClose={() => { enrollment.close(); enrollmentTrigger.current?.focus(); }} />}
    {removal.state && <RemovalProgress state={removal.state} canViewOperation={removal.state.kind === "observed"}
      readError={removal.readError} onRetry={removal.retry} onViewOperation={id => {
        if (removal.state?.kind === "observed" && removal.state.operation.id === id) setShowOperation(true);
      }} onBackToSummary={showOperation ? () => setShowOperation(false) : undefined} onClose={() => {
        setShowOperation(false);
        removal.close();
        (removeTrigger.current ?? nodesHeading.current)?.focus();
      }} />}
  </>;
}
