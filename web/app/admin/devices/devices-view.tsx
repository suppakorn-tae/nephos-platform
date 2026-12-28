import { useState } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { useDevices } from "./use-devices";
import "./devices.css";

type Owner = ReturnType<typeof useDevices>;
export function DevicesView({ owner }: { owner: Owner }) {
  const [filter, setFilter] = useState("");
  const rows = owner.page?.items.filter(d => `${d.description} ${d.class ?? ""} ${d.pci_address} ${d.node.name} ${d.project?.name ?? ""} ${d.attached_to?.name ?? ""} ${d.state}`.toLowerCase().includes(filter.toLowerCase())) ?? [];
  return <RouteShell scope="public" className="devices-main">
    <nav aria-label="Breadcrumb"><a href="/admin/overview/">Cluster</a> › Devices</nav>
    <h1>Devices</h1><p>PCI devices on each node. Mark one for passthrough, then assign it to a project.</p>
    {owner.loading && <p role="status">Loading devices…</p>}
    {owner.error && <Alert tone="error">{owner.error} {!owner.refused && <Button onClick={owner.refresh}>Retry</Button>}</Alert>}
    {owner.page && <section className="devices-panel" aria-labelledby="devices-heading">
      <header><h2 id="devices-heading">Devices <span>({owner.page.total_size})</span></h2><Button onClick={owner.refresh}>Refresh</Button></header>
      <div className="devices-tools"><label>Filter devices<input placeholder="Filter devices" value={filter} onChange={e => setFilter(e.target.value)} /></label><label>Node<select value={owner.nav.node} onChange={e => owner.filterNode(e.target.value)}><option value="">All nodes</option>{owner.nodes.map(node => <option key={node.id} value={node.id}>{node.name}</option>)}</select></label><small>Text filter applies to this page.</small></div>
      <table><thead><tr>{["Device", "PCI address", "Node", "Passthrough", "Project", "Used by", "Actions"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{rows.map(d => <tr key={d.id}><th scope="row" data-label="Device"><span>{d.description}</span> {d.class && <StatusBadge variant="neutral">{d.class}</StatusBadge>}<div><StatusBadge>{d.state}</StatusBadge></div></th><td data-label="PCI address">{d.pci_address}</td><td data-label="Node">{d.node.name}{d.node_up === false && <div><StatusBadge variant="error">Node down</StatusBadge></div>}</td><td data-label="Passthrough">{d.state === "found" ? "Not marked" : "Marked"}</td><td data-label="Project">{d.project?.name ?? "—"}</td><td data-label="Used by">{d.attached_to?.name ?? "—"}</td><td data-label="Actions">{owner.admin && <Button aria-label={`Edit assignment for ${d.description}`} onClick={() => void owner.open(d)}>Edit assignment</Button>}</td></tr>)}</tbody></table>
      {!rows.length && <p className="devices-empty">{filter ? "No devices match on this page." : "No devices on this page."}</p>}
      <footer><label>Rows per page <select value={owner.nav.size} onChange={e => owner.resize(Number(e.target.value))}>{[10, 25, 50, 100].map(n => <option key={n}>{n}</option>)}</select></label><span>Page {owner.nav.number} · {owner.page.total_size} total</span><Button disabled={owner.nav.number === 1} onClick={owner.previous}>Previous</Button><Button disabled={!owner.page.next_page_token} onClick={owner.next}>Next</Button></footer>
    </section>}
    {owner.selected && <section className="devices-detail" aria-labelledby="device-detail-title"><header><div><h2 id="device-detail-title">Edit assignment</h2><p>{owner.selected.description} · {owner.selected.pci_address}</p></div><Button onClick={owner.close} disabled={owner.pending}>Close</Button></header>
      <p>Current: {owner.selected.state} · Project: {owner.selected.project?.name ?? "—"} · Used by: {owner.selected.attached_to?.name ?? "—"}</p>
      {owner.notice && <Alert tone="info">{owner.notice}</Alert>}
      <form noValidate onSubmit={e => { e.preventDefault(); void owner.submit(); }}>
        <FormField id="device-assignable" label="Mark for passthrough" messages={owner.fields.assignable}>{props => <input {...props} type="checkbox" checked={owner.draft.assignable} onChange={e => owner.edit("assignable", e.target.checked)} />}</FormField>
        <FormField id="device-project_id" label="Project" messages={owner.fields.project_id}>{props => <select {...props} value={owner.draft.project_id} onChange={e => owner.edit("project_id", e.target.value)}><option value="">None</option>{owner.selected?.project && !owner.projects.some(p => p.id === owner.selected?.project?.id) && <option value={owner.selected.project.id}>{owner.selected.project.name}</option>}{owner.projects.map(p => <option value={p.id} key={p.id}>{p.name}</option>)}</select>}</FormField>
        <div className="devices-actions"><Button type="button" disabled={owner.pending} onClick={owner.close}>Cancel</Button>{owner.admin && <Button type="submit" variant="primary" disabled={!owner.selected.etag || !owner.projectsReady} pending={owner.pending} pendingLabel="Saving…">Save</Button>}</div>
      </form></section>}
    <p>One Orb per device. An Orb with a device can't move off its node.</p>
  </RouteShell>;
}
