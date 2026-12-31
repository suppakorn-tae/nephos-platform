// Mounts U23-N30 through the shared VIP list using synthetic owner data.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  VirtualIpsView, type AllowedOrbsEditor, type UpdateVirtualIpRequest, type VirtualIpRow,
} from "../../app/project/virtual-ips/virtual-ips-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { StatusBadge } from "../../components/ui/status-badge";

const trainSubnet = { id: "subnet-train-a", name: "train-a" };
const lb1 = { id: "orb-lb-1", name: "lb-1" };
const lb2 = { id: "orb-lb-2", name: "lb-2" };
const lb3 = { id: "orb-lb-3", name: "lb-3" };
const ip: VirtualIpRow = { id: "vip-held", address: "10.20.1.250", subnet: trainSubnet,
  allowed: [lb1, lb2], holder: lb1, state: "held", canUpdate: true, canDelete: true };
const proxy = { id: "orb-proxy", name: "proxy-west" };
const alternateIp: VirtualIpRow = { id: "vip-edge", address: "172.22.2.3",
  subnet: { id: "subnet-edge", name: "edge-a" }, allowed: [proxy], holder: null, state: "unheld",
  canUpdate: true, canDelete: false };

export const reference = {
  project: "ml", projectId: "project-ml", vpc: "train-net", cidr: "10.20.0.0/16",
  rows: [ip, { ...ip, id: "vip-unheld", address: "10.20.1.249", holder: null, state: "unheld" } satisfies VirtualIpRow],
  orbs: [lb1, lb2, lb3], ifMatch: '"train-version"',
};
export const alternate = {
  project: "edge", projectId: "project-edge", vpc: "edge-net", cidr: "172.22.0.0/20",
  rows: [alternateIp], orbs: [proxy], ifMatch: '"edge-version"',
};

type Action = ["edit", string] | ["save", UpdateVirtualIpRequest] | ["cancel"];

declare global {
  interface Window {
    observeAllowedOrbsAction?: (action: Action) => Promise<string[] | null>;
  }
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const data = params.has("alternate") ? alternate : reference;
  const [editor, setEditor] = useState<AllowedOrbsEditor | null>(null);
  const rows = data.rows.map(row => params.has("viewer") ? { ...row, canUpdate: false, canDelete: false } : row);

  async function save(request: UpdateVirtualIpRequest) {
    setEditor(current => current && { ...current, pending: true, failure: undefined });
    const failure = await window.observeAllowedOrbsAction?.(["save", request]);
    setEditor(current => current?.vipId === request.vipId && failure?.length
      ? { ...current, pending: false, failure } : null);
  }

  function open(vipId: string) {
    const row = rows.find(row => row.id === vipId);
    if (!row?.canUpdate) return;
    void window.observeAllowedOrbsAction?.(["edit", vipId]);
    setEditor({ projectId: data.projectId, vipId, ifMatch: data.ifMatch, orbs: data.orbs,
      allowedOrbIds: row.allowed.map(orb => orb.id),
      onDraftChange: allowedOrbIds => setEditor(current => current && { ...current, allowedOrbIds }),
      onSave: save });
  }

  function cancel() {
    setEditor(null);
    void window.observeAllowedOrbsAction?.(["cancel"]);
  }

  const unexpected = () => { throw new Error("Unrelated VIP action"); };

  return <AppShell menuPlacement="rail" menu={<NavRail label="Networking" items={[
    { id: "vpc", label: "VPCs", group: "VPC", href: "#", current: "page", icon: "⊞" },
    { id: "groups", label: "Security groups", group: "VPC", href: "#", icon: "♧" },
    { id: "public", label: "Pseudo public IPs", group: "VPC", href: "#", icon: "↗" },
    { id: "dns", label: "DNS", group: "VPC", href: "#", icon: "↔" },
  ]} onActivate={(_, event) => event.preventDefault()} />}
    services="Services" project={<strong>{data.project}</strong>}>
    <main className="route-shell" style={{ paddingBlockStart: 9 }}>
      <nav aria-label="Breadcrumb" style={{ marginBottom: 6 }}>{data.project} › VPC › VPCs › {data.vpc}</nav>
      <h1 style={{ marginBottom: 8 }}>{data.vpc} <StatusBadge variant="success">Healthy</StatusBadge></h1>
      <p style={{ margin: 0 }}>Owner project {data.project} · <code>{data.cidr}</code></p>
      <div style={{ display: "flex", flexWrap: "wrap", marginBlock: "12px 16px", borderBottom: "1px solid var(--line)" }}>
        {["Subnets", "Sharing", "Security groups", "Virtual IPs", "Activity"].map(label =>
          <span key={label} style={{ padding: "8px 14px", color: label === "Virtual IPs" ? "var(--accent-text)" : undefined }}>
            {label}
          </span>)}
      </div>
      <VirtualIpsView virtualIps={rows} canCreate={false} editor={null} allowedOrbsEditor={editor}
        onOpenCreate={unexpected} onSubnetChange={unexpected} onDraftChange={unexpected}
        onCreate={unexpected} onDelete={unexpected} onUpdate={open} onCancel={cancel} />
    </main>
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
