// Test-only N9 owner for the N29 release confirmation.
import { ArrowLeftRight, ExternalLink, LayoutGrid, Link, Network, Shield } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import {
  ReleaseAddress, type ReleaseAddressProps, type ReleasePublicIpIntent,
} from "../../app/project/public-ips/release-address";
import { AppShell } from "../../components/app-shell";
import { createSubmitGuard } from "../../components/forms/submit-guard";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";

type Row = ReleaseAddressProps["publicIp"] & { orb: string; privateIp: string; node: string; since: string };

export const reference = {
  id: "allocation-web", project_id: "project-ml", address: "10.10.40.113",
  pool: { id: "pool-home", name: "home-lan" }, etag: '"web-1"',
  orb: "web-1", privateIp: "10.0.1.13", node: "hestia", since: "18 Nov 2026",
} satisfies Row;

export const alternate = {
  id: "allocation-edge", project_id: "project-edge", address: "192.0.2.40",
  pool: { id: "pool-edge", name: "edge-lan" }, etag: '"edge-7"',
  orb: "edge-proxy", privateIp: "10.1.0.2", node: "relay", since: "3 Dec 2026",
} satisfies Row;

const referenceRows: Row[] = [
  { ...reference, id: "allocation-dev", address: "10.10.40.121", etag: '"dev-1"',
    orb: "dev-1", privateIp: "10.0.1.21", node: "forge-1", since: "2 Dec 2026" },
  { ...reference, id: "allocation-train", address: "10.10.40.130", etag: '"train-3"',
    orb: "train-3", privateIp: "10.0.1.30", node: "forge-1", since: "28 Nov 2026" },
  reference,
];

type Result = {
  failure?: ReleaseAddressProps["failure"];
  refreshedTag?: string;
  canRelease?: boolean;
};

declare global {
  interface Window {
    observeRelease?: (intent: ReleasePublicIpIntent) => Promise<Result>;
  }
}

const navigation = [
  { id: "vpcs", label: "VPCs", icon: <LayoutGrid size={16} /> },
  { id: "groups", label: "Security groups", icon: <Shield size={16} /> },
  { id: "public-ips", label: "Pseudo public IPs", icon: <ExternalLink size={16} /> },
  { id: "virtual-ips", label: "Virtual IPs", icon: <ArrowLeftRight size={16} /> },
  { id: "dns", label: "DNS records", icon: <Link size={16} /> },
];

const panel = {
  background: "var(--surface)", padding: "var(--panel-padding)",
  border: "1px solid var(--line)", borderRadius: "var(--panel-radius)",
};

function Fixture() {
  const params = new URLSearchParams(location.search);
  const isAlternate = params.has("alternate");
  const projectName = isAlternate ? "edge-cache" : "ml";
  const [rows, setRows] = useState<Row[]>(isAlternate ? [alternate] : referenceRows);
  const [canRelease, setCanRelease] = useState(!params.has("viewer"));
  const [selected, setSelected] = useState<string>();
  const [failure, setFailure] = useState<Result["failure"]>();
  const [pending, setPending] = useState(false);
  const [submit] = useState(() => createSubmitGuard(setPending));
  const [filter, setFilter] = useState("");
  const quota = isAlternate ? 2 : 5;
  const visibleRows = rows.filter(row => row.address.includes(filter));

  function release(intent: ReleasePublicIpIntent) {
    void submit(async () => {
      const result = await window.observeRelease?.(intent) ?? {};
      setFailure(result.failure);
      if (result.canRelease !== undefined) setCanRelease(result.canRelease);
      if (result.failure) {
        const etag = result.refreshedTag;
        setRows(current => current.map(row => row.id === intent.publicIpId ? { ...row, etag } : row));
        return;
      }
      setSelected(undefined);
      setRows(current => current.filter(row => row.id !== intent.publicIpId));
    });
  }

  return <AppShell menuPlacement="rail" project={<strong>{projectName}</strong>}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    menu={<NavRail label="Networking" onActivate={(_, event) => event.preventDefault()}
      items={navigation.map(item => ({
        ...item, group: "VPC", href: "#", current: item.id === "public-ips" ? "page" : undefined,
      }))} />}>
    <main className="route-shell" style={{ paddingBlockStart: ".625rem" }}>
      <nav aria-label="Breadcrumb">{projectName} › VPC › Pseudo public IPs</nav>
      <h1 style={{ display: "flex", alignItems: "center", gap: ".75rem", marginBlock: ".375rem" }}>
        <Network aria-hidden="true" size={22} /> Pseudo public IPs
      </h1>
      <p style={{ margin: "0 0 .75rem" }}>LAN addresses that map 1:1 to an Orb. New Orbs get one by default.</p>
      <div style={{ ...panel, width: "min(100%, 24.5rem)", marginBlockEnd: "var(--panel-gap)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: ".5rem" }}>
          <span>Pseudo public IPs in {projectName}</span><span>{rows.length} of {quota}</span>
        </div>
        <meter aria-label="Pseudo public IP quota" max={quota} value={rows.length} style={{ width: "100%" }} />
      </div>
      <section aria-label="Pseudo public IP list" style={panel}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: ".5rem" }}>
          <h2 style={{ margin: 0, fontSize: "var(--type-panel-title)" }}>Pseudo public IPs ({rows.length})</h2>
          {canRelease && <Button variant="primary">Assign to Orb</Button>}
        </div>
        <Input aria-label="Filter addresses" placeholder="Filter addresses" value={filter}
          onChange={event => setFilter(event.target.value)} className="dashboard-input"
          style={{ width: "min(100%, 26rem)", marginBlock: ".75rem" }} />
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", textAlign: "start", borderCollapse: "collapse", whiteSpace: "nowrap" }}>
            <thead><tr>{["Address", "Pool", "Orb", "Private IP", "Node", "Since", "Actions"].map(label =>
              <th key={label} scope="col" style={{ textAlign: "start", paddingInlineEnd: ".75rem" }}>{label}</th>)}</tr></thead>
            <tbody>{visibleRows.map(row =>
              <tr key={row.id} style={{ height: "var(--row-height)", borderBlockStart: "1px solid var(--line)",
                background: row.id === selected ? "var(--accent-tint)" : undefined }}>
                <td><code>{row.address}</code></td>
                <td>{row.pool.name}</td>
                <td>{row.orb}</td>
                <td><code>{row.privateIp}</code></td>
                <td>{row.node}</td>
                <td>{row.since}</td>
                <td style={{ textAlign: "end" }}>
                  <ReleaseAddress projectName={projectName} publicIp={row} canRelease={canRelease}
                    open={selected === row.id} pending={pending && selected === row.id} failure={failure}
                    onReview={id => { setFailure(undefined); setSelected(id); }}
                    onRelease={release} onCancel={() => setSelected(undefined)} />
                </td>
              </tr>)}</tbody>
          </table>
        </div>
      </section>
    </main>
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
