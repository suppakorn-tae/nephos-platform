import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { useState } from "react";
import { Alert } from "../../../components/feedback/alert";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import { DeviceAssignment } from "./device-assignment";
import { DeviceInUse } from "./device-in-use";
import type { useDevices } from "./use-devices";
import "./devices.css";

type Owner = ReturnType<typeof useDevices>;
export function DevicesView({ owner }: { owner: Owner }) {
  const [filter, setFilter] = useState("");
  const rows = owner.page?.items.filter(d => `${d.description} ${d.class ?? ""} ${d.pci_address} ${d.node.name} ${d.project?.name ?? ""} ${d.attached_to?.name ?? ""} ${d.state}`.toLowerCase().includes(filter.toLowerCase())) ?? [];
  return <>
  <RouteShell scope="public" className="devices-main">
    <nav aria-label="Breadcrumb"><a href="/admin/overview/">Cluster</a> › Devices</nav>
    <h1>Devices</h1><p>PCI devices on each node. Mark one for passthrough, then assign it to a project.</p>
    {owner.loading && <p role="status">Loading devices…</p>}
    {owner.error && <Alert tone="error">{owner.error} {!owner.refused && <Button onClick={owner.refresh}>Retry</Button>}</Alert>}
    {owner.page && <section className="devices-panel" aria-labelledby="devices-heading">
      <header><h2 id="devices-heading">Devices <span>({owner.page.total_size})</span></h2><Button onClick={owner.refresh}>Refresh</Button></header>
      <div className="devices-tools"><Label>Filter devices<Input placeholder="Filter devices" value={filter} onChange={e => setFilter(e.target.value)} /></Label><Label>Node<Select value={owner.nav.node} onValueChange={next => owner.filterNode(next)}><SelectItem value="">All nodes</SelectItem>{owner.nodes.map(node => <SelectItem key={node.id} value={node.id}>{node.name}</SelectItem>)}</Select></Label><small>Text filter applies to this page.</small></div>
      <table><thead><tr>{["Device", "PCI address", "Node", "Passthrough", "Project", "Used by", "Actions"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{rows.map(d => <tr key={d.id}><th scope="row" data-label="Device"><span>{d.description}</span> {d.class && <StatusBadge variant="neutral">{d.class}</StatusBadge>}<div><StatusBadge>{d.state}</StatusBadge></div></th><td data-label="PCI address">{d.pci_address}</td><td data-label="Node">{d.node.name}{d.node_up === false && <div><StatusBadge variant="error">Node down</StatusBadge></div>}</td><td data-label="Passthrough">{d.state === "found" ? "Not marked" : "Marked"}</td><td data-label="Project">{d.project?.name ?? "—"}</td><td data-label="Used by">{d.attached_to?.name ?? "—"}</td><td data-label="Actions">{owner.admin && <Button aria-label={`Edit assignment for ${d.description}`} onClick={() => void owner.open(d)}>Edit assignment</Button>}</td></tr>)}</tbody></table>
      {!rows.length && <p className="devices-empty">{filter ? "No devices match on this page." : "No devices on this page."}</p>}
      <footer><Label>Rows per page <Select value={owner.nav.size} onValueChange={next => owner.resize(Number(next))}>{[10, 25, 50, 100].map(n => <SelectItem key={n} value={n}>{n}</SelectItem>)}</Select></Label><span>Page {owner.nav.number} · {owner.page.total_size} total</span><Button disabled={owner.nav.number === 1} onClick={owner.previous}>Previous</Button><Button disabled={!owner.page.next_page_token} onClick={owner.next}>Next</Button></footer>
    </section>}
    <p>One Orb per device. An Orb with a device can't move off its node.</p>
  </RouteShell>
  {owner.admin && owner.selected && (owner.inUse ? <DeviceInUse
    device={owner.selected} detail={owner.inUse.detail} onClose={owner.close}
  /> : <DeviceAssignment
    device={owner.selected} draft={owner.draft} projects={owner.projects}
    loadingProjects={owner.loadingProjects} pending={owner.pending} canSave={owner.canSave}
    notice={owner.notice} review={owner.review} fields={owner.fields} invalidField={owner.invalidField}
    onEdit={owner.edit} onSubmit={owner.submit} onClose={owner.close}
  />)}
  </>;
}
