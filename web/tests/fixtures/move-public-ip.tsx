// Mounts N27 from a test-only N9 address list using synthetic data.
import { ArrowLeftRight, ExternalLink, LayoutGrid, Link, Network, Shield } from "lucide-react";
import { useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MovePublicIp, type MovePublicIpIntent, type MovePublicIpProps } from "../../app/project/public-ips/move-public-ip";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";

type MoveResult = { ok: true; etag: string } | { ok: false; messages: string[] };
declare global {
  interface Window {
    observeMove?: (intent: MovePublicIpIntent) => Promise<MoveResult>;
  }
}

export const referenceData = {
  projectId: "project-ml",
  publicIp: {
    id: "allocation-web", address: "10.10.40.113", etag: '"web-1"',
    currentOrb: { id: "orb-web", name: "web-1", nodeName: "hestia" },
  },
  candidates: [
    { id: "orb-scratch", name: "scratch-2", nodeName: "hestia" },
    { id: "orb-cache", name: "cache-4", nodeName: "forge-1" },
  ],
} satisfies Pick<MovePublicIpProps, "projectId" | "publicIp" | "candidates">;

export const alternateData = {
  projectId: "project-edge",
  publicIp: {
    id: "allocation-proxy", address: "192.0.2.40", etag: '"proxy-7"',
    currentOrb: { id: "orb-primary", name: "edge-proxy", nodeName: "relay" },
  },
  candidates: [{ id: "orb-backup", name: "edge-backup", nodeName: "bridge" }],
} satisfies Pick<MovePublicIpProps, "projectId" | "publicIp" | "candidates">;

const referenceRows = [
  ["10.10.40.121", "home-lan", "dev-1", "10.0.1.21", "default", "forge-1"],
  ["10.10.40.130", "home-lan", "train-3", "10.0.1.30", "default", "forge-1"],
];

const navigation = [
  { id: "vpcs", label: "VPCs", icon: <LayoutGrid size={16} /> },
  { id: "groups", label: "Security groups", icon: <Shield size={16} /> },
  { id: "public-ips", label: "Pseudo public IPs", icon: <ExternalLink size={16} /> },
  { id: "virtual-ips", label: "Virtual IPs", icon: <ArrowLeftRight size={16} /> },
  { id: "dns", label: "DNS records", icon: <Link size={16} /> },
];

function Fixture() {
  const params = new URLSearchParams(location.search);
  const alternate = params.has("alternate");
  const data = alternate ? alternateData : referenceData;
  const project = alternate ? "edge-cache" : "ml";
  const [publicIp, setPublicIp] = useState<MovePublicIpProps["publicIp"]>(data.publicIp);
  const [canMove, setCanMove] = useState(!params.has("viewer"));
  const [open, setOpen] = useState(false);
  const [destinationId, setDestinationId] = useState("");
  const [failure, setFailure] = useState<string[]>();
  const [pending, setPending] = useState(false);
  const { currentOrb } = publicIp;

  async function submit(intent: MovePublicIpIntent) {
    setFailure(undefined);
    setPending(true);
    try {
      const result = await window.observeMove?.(intent);
      if (result?.ok) {
        const orb = data.candidates.find(candidate => candidate.id === intent.body.workload_id);
        if (orb) setPublicIp(current => ({ ...current, currentOrb: orb, etag: result.etag }));
        setOpen(false);
      } else if (result) {
        setFailure(result.messages);
        if (params.has("revoke")) setCanMove(false);
      }
    } finally {
      setPending(false);
    }
  }

  const move = canMove && <Button aria-haspopup="dialog" aria-label={`Move ${publicIp.address}`} onClick={() => {
    setDestinationId("");
    setFailure(undefined);
    setOpen(true);
  }}>Move</Button>;
  const rows: ReactNode[][] = [
    ...(alternate ? [] : referenceRows),
    [publicIp.address, alternate ? "edge-lan" : "home-lan", currentOrb.name,
      alternate ? "10.1.0.2" : "10.0.1.13", alternate ? "edge" : "default", currentOrb.nodeName, move],
  ];

  const menu = <NavRail label="Networking" onActivate={(_item, event) => event.preventDefault()}
    items={navigation.map(item => ({
      ...item, group: "Networking", href: "#", current: item.id === "public-ips" ? "page" : undefined,
    }))} />;

  return <AppShell menu={menu} menuPlacement="rail" project={<strong>{project}</strong>}>
    <main className="route-shell" style={{ paddingBlockStart: "var(--leading-helper)" }}>
      <nav aria-label="Breadcrumb">{project} › VPC › Pseudo public IPs</nav>
      <h1 style={{ display: "flex", alignItems: "center", gap: ".75rem", marginBlock: ".375rem" }}>
        <Network aria-hidden="true" size={22} /> Pseudo public IPs
      </h1>
      <p style={{ margin: "0 0 .75rem" }}>LAN addresses that map 1:1 to an Orb. New Orbs get one by default.</p>
      <div style={{
        width: "min(100%, 24.5rem)", background: "var(--surface)", padding: "var(--panel-padding)",
        border: "1px solid var(--line)", borderRadius: "var(--panel-radius)", marginBlockEnd: "var(--panel-gap)",
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: ".5rem" }}>
          <span>Pseudo public IPs in {project}</span><span>{rows.length} of {alternate ? 2 : 5}</span>
        </div>
        <meter aria-label="Pseudo public IP quota" max={alternate ? 2 : 5} value={rows.length} style={{ width: "100%" }} />
      </div>
      <section aria-label="Pseudo public IP list" style={{
        background: "var(--surface)", padding: "var(--panel-padding)", border: "1px solid var(--line)",
        borderRadius: "var(--panel-radius)",
      }}>
        <h2 style={{ marginBlock: "0 var(--panel-gap)", fontSize: "var(--type-panel-title)" }}>
          Pseudo public IPs ({rows.length})
        </h2>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", textAlign: "start", borderCollapse: "collapse" }}>
            <thead><tr>{["Address", "Pool", "Orb", "Private IP", "VPC", "Node", "Actions"].map(label =>
              <th style={{ textAlign: "start", paddingInlineEnd: ".75rem" }} key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{rows.map((row, rowIndex) =>
              <tr key={String(row[0])} style={{
                height: "var(--row-height)", borderBlockStart: "1px solid var(--line)",
                background: open && rowIndex === rows.length - 1 ? "var(--accent-tint)" : undefined,
              }}>{row.map((value, index) =>
                <td key={index} style={{ paddingInlineEnd: ".75rem", whiteSpace: "nowrap" }}>
                  {index === 0 || index === 3 ? <code>{value}</code> : value}
                </td>)}</tr>)}</tbody>
          </table>
        </div>
      </section>
      {open && <MovePublicIp {...data} publicIp={publicIp} destinationId={destinationId} canMove={canMove}
        pending={pending} failure={failure} onDestinationChange={setDestinationId}
        onSubmit={submit} onCancel={() => setOpen(false)} />}
    </main>
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
