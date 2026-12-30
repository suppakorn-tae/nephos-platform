// Mounts U23-N10 from a synthetic VPC owner and records its callback payloads.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { VirtualIpsView, type VirtualIpDraft, type VirtualIpRow } from "../../app/project/virtual-ips/virtual-ips-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { StatusBadge } from "../../components/ui/status-badge";

type Data = {
  project: string;
  vpc: string;
  cidr: string;
  subnets: { id: string; name: string; cidr: string }[];
  orbs: { id: string; name: string; subnetId: string }[];
  virtualIps: VirtualIpRow[];
  draft: VirtualIpDraft;
};

const trainSubnet = { id: "subnet-train-a", name: "train-a", cidr: "10.20.1.0/24" };
const backupSubnet = { id: "subnet-train-b", name: "train-b", cidr: "10.20.2.0/24" };
const firstOrb = { id: "orb-lb-1", name: "lb-1", subnetId: trainSubnet.id };
const secondOrb = { id: "orb-lb-2", name: "lb-2", subnetId: trainSubnet.id };

export const referenceData: Data = {
  project: "ml", vpc: "train-net", cidr: "10.20.0.0/16",
  subnets: [trainSubnet, backupSubnet],
  orbs: [firstOrb, secondOrb, { id: "orb-lb-3", name: "lb-3", subnetId: backupSubnet.id }],
  virtualIps: [
    { id: "vip-unheld", address: "10.20.1.249", subnet: trainSubnet, allowed: [firstOrb, secondOrb],
      holder: null, state: "unheld", canUpdate: true, canDelete: true },
    { id: "vip-held", address: "10.20.1.250", subnet: trainSubnet, allowed: [firstOrb, secondOrb],
      holder: firstOrb, state: "held", canUpdate: true, canDelete: true },
  ],
  draft: { subnetId: trainSubnet.id, address: "10.20.1.251", allowedOrbIds: [firstOrb.id, secondOrb.id] },
};

const edgeSubnet = { id: "subnet-edge", name: "edge-a", cidr: "172.22.2.0/24" };
const edgeOrb = { id: "orb-proxy", name: "proxy-west", subnetId: edgeSubnet.id };
export const alternateData: Data = {
  project: "edge", vpc: "edge-net", cidr: "172.22.0.0/20",
  subnets: [edgeSubnet], orbs: [edgeOrb],
  virtualIps: [
    { id: "vip-edge", address: "172.22.2.3", subnet: edgeSubnet, allowed: [edgeOrb],
      holder: edgeOrb, state: "held", canUpdate: false, canDelete: true },
  ],
  draft: { subnetId: edgeSubnet.id, address: "172.22.2.6", allowedOrbIds: [] },
};

type Action = ["create", VirtualIpDraft] | ["update" | "delete", string] | ["cancel"];

declare global {
  interface Window {
    observeVirtualIpAction?: (action: Action) => Promise<string[] | null>;
  }
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const data = params.has("alternate") ? alternateData : referenceData;
  const viewer = params.has("viewer");
  const [active, setActive] = useState(false);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(data.draft);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string[]>();
  const virtualIps = viewer ? data.virtualIps.map(row => ({ ...row, canUpdate: false, canDelete: false })) : data.virtualIps;

  async function create(value: VirtualIpDraft) {
    setPending(true);
    const messages = await window.observeVirtualIpAction?.(["create", value]);
    setPending(false);
    if (messages?.length) setFailure(messages);
    else setOpen(false);
  }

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
      <nav aria-label="VPC sections" style={{ display: "flex", flexWrap: "wrap", marginBlock: "12px 16px",
        borderBottom: "1px solid var(--line)" }}>
        {["Subnets", "Sharing", "Security groups", "Virtual IPs", "Activity"].map(label =>
          <a key={label} href="#virtual-ips" aria-current={active && label === "Virtual IPs" ? "page" : undefined}
            style={{ padding: "8px 14px", color: active && label === "Virtual IPs" ? "var(--accent-text)" : "inherit" }}
            onClick={event => { event.preventDefault(); if (label === "Virtual IPs") setActive(true); }}>
            {label}
          </a>)}
      </nav>
      {active && <VirtualIpsView virtualIps={virtualIps} canCreate={!viewer}
        editor={open ? { draft, subnets: data.subnets, orbs: data.orbs.filter(orb => orb.subnetId === draft.subnetId),
          pending, failure } : null}
        onOpenCreate={() => { setFailure(undefined); setOpen(true); }}
        onSubnetChange={subnetId => setDraft({ subnetId, address: "", allowedOrbIds: [] })}
        onDraftChange={setDraft} onCreate={create}
        onUpdate={id => { void window.observeVirtualIpAction?.(["update", id]); }}
        onDelete={id => { void window.observeVirtualIpAction?.(["delete", id]); }}
        onCancel={() => { setOpen(false); void window.observeVirtualIpAction?.(["cancel"]); }} />}
    </main>
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
