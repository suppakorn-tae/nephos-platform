// Mounts N31 through the real VIP table with a synthetic owner.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { VirtualIpsView, type VirtualIpRow } from "../../app/project/virtual-ips/virtual-ips-view";
import type {
  DeleteVirtualIpRequest, VirtualIpDeleteConfirmation,
} from "../../app/project/virtual-ips/delete-virtual-ip";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { StatusBadge } from "../../components/ui/status-badge";

const subnet = { id: "subnet-train", name: "train-a" };
const lb1 = { id: "orb-lb-1", name: "lb-1" };
const allowed = [lb1, { id: "orb-lb-2", name: "lb-2" }];
const unheld: VirtualIpRow = { id: "vip-unheld", address: "10.20.1.249", subnet, allowed,
  holder: null, state: "unheld", canUpdate: true, canDelete: true };
const held: VirtualIpRow = { ...unheld, id: "vip-held", address: "10.20.1.250", holder: lb1, state: "held" };
const reference = { project: "ml", name: "train-net", cidr: "10.20.0.0/16",
  ifMatch: '"train-version"', rows: [held, unheld] };
const proxy = { id: "orb-proxy", name: "proxy-west" };
const alternate = { project: "edge", name: "edge-net", cidr: "172.22.0.0/20", ifMatch: '"edge-version"',
  rows: [{ ...held, id: "vip-edge", address: "172.22.2.3",
    subnet: { id: "subnet-edge", name: "edge-a" }, holder: proxy, allowed: [proxy] }] };

declare global {
  interface Window {
    observeVipDelete: (request: DeleteVirtualIpRequest) => Promise<string[] | null>;
  }
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const data = params.has("alternate") ? alternate : reference;
  const guest = params.has("guest");
  const [rows, setRows] = useState(() => data.rows.map(row => ({ ...row, canUpdate: !guest, canDelete: !guest })));
  const [confirmation, setConfirmation] = useState<VirtualIpDeleteConfirmation | null>(null);

  async function confirm(request: DeleteVirtualIpRequest) {
    setConfirmation(current => current && { ...current, pending: true });
    const failure = await window.observeVipDelete(request);
    if (failure) {
      setConfirmation(current => current && { ...current, pending: false, failure });
    } else {
      setConfirmation(null);
      setRows(current => current.filter(row => row.id !== request.vipId));
    }
  }

  function open(vipId: string) {
    setConfirmation({ projectId: `project-${data.project}`, vipId, ifMatch: data.ifMatch, onConfirm: confirm });
  }

  const unexpected = () => { throw new Error("Unrelated VIP action"); };

  return <AppShell menuPlacement="rail" menu={<NavRail label="Networking" items={[
    { id: "vpc", label: "VPCs", group: "VPC", href: "#", current: "page", icon: "⊞" },
    { id: "groups", label: "Security groups", group: "VPC", href: "#", icon: "♧" },
    { id: "public", label: "Pseudo public IPs", group: "VPC", href: "#", icon: "↗" },
    { id: "vip", label: "Virtual IPs", group: "VPC", href: "#", icon: "↔" },
    { id: "dns", label: "DNS", group: "VPC", href: "#", icon: "↗" },
  ]} onActivate={(_, event) => event.preventDefault()} />}
    services="Services" project={<strong>{data.project}</strong>}>
    <main className="route-shell" style={{ paddingBlockStart: 9 }}>
      <nav aria-label="Breadcrumb" style={{ marginBottom: 6 }}>{data.project} › VPC › VPCs › {data.name}</nav>
      <h1 style={{ marginBottom: 8 }}>{data.name} <StatusBadge variant="success">Healthy</StatusBadge></h1>
      <p style={{ margin: 0 }}>Owner project {data.project} · <code>{data.cidr}</code></p>
      <div style={{ display: "flex", flexWrap: "wrap", marginBlock: "12px 16px", borderBottom: "1px solid var(--line)" }}>
        {["Subnets", "Sharing", "Security groups", "Virtual IPs", "Activity"].map(label =>
          <span key={label} style={{ padding: "8px 14px", color: label === "Virtual IPs" ? "var(--accent-text)" : undefined,
            borderBottom: label === "Virtual IPs" ? "2px solid var(--accent-text)" : undefined }}>
            {label}
          </span>)}
      </div>
      <VirtualIpsView virtualIps={rows} canCreate={!guest} editor={null} deleteConfirmation={confirmation}
        onOpenCreate={unexpected} onSubnetChange={unexpected} onDraftChange={unexpected}
        onCreate={unexpected} onUpdate={unexpected} onDelete={open} onCancel={() => setConfirmation(null)} />
    </main>
  </AppShell>;
}

const root = document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
