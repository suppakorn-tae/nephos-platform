// Test-only N9 owner for N28.
import { ArrowLeftRight, ExternalLink, LayoutGrid, Link, Network, Shield } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import {
  UnassignAddress, UnassignAddressAction, type UnassignAddressProps, type UnassignPublicIpIntent,
} from "../../app/project/public-ips/unassign-address";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { createSubmitGuard } from "../../components/forms/submit-guard";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";

type Row = Omit<UnassignAddressProps["publicIp"], "currentOrb"> & {
  currentOrb: UnassignAddressProps["publicIp"]["currentOrb"] | null;
  pool: string;
  privateIp: string;
  node: string;
  since: string;
};

export const reference = {
  project: { id: "project-ml", name: "ml" },
  publicIp: {
    id: "allocation-web", address: "10.10.40.113", etag: '"web-1"',
    currentOrb: { id: "orb-web", name: "web-1" },
    pool: "home-lan", privateIp: "10.0.1.13", node: "hestia", since: "18 Nov 2026",
  },
} satisfies { project: UnassignAddressProps["project"]; publicIp: Row };

export const alternate = {
  project: { id: "project-edge", name: "edge-cache" },
  publicIp: {
    id: "allocation-proxy", address: "192.0.2.40", etag: '"proxy-7"',
    currentOrb: { id: "orb-proxy", name: "edge-proxy" },
    pool: "edge-lan", privateIp: "10.1.0.2", node: "relay", since: "3 Dec 2026",
  },
} satisfies typeof reference;

const referenceRows: Row[] = [
  { id: "allocation-dev", address: "10.10.40.121", etag: '"dev-1"', currentOrb: { id: "orb-dev", name: "dev-1" },
    pool: "home-lan", privateIp: "10.0.1.21", node: "forge-1", since: "2 Dec 2026" },
  { id: "allocation-train", address: "10.10.40.130", etag: '"train-3"', currentOrb: { id: "orb-train", name: "train-3" },
    pool: "home-lan", privateIp: "10.0.1.30", node: "forge-1", since: "28 Nov 2026" },
];

type Result = {
  failure?: { message: string; requestId: string; retryable?: boolean };
  etag?: string;
  canUnassign?: boolean;
};

declare global {
  interface Window {
    observeUnassign?: (intent: UnassignPublicIpIntent, action: "confirm" | "retry") => Promise<Result>;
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
  const { project, publicIp } = isAlternate ? alternate : reference;
  const [rows, setRows] = useState<Row[]>(isAlternate ? [publicIp] : [...referenceRows, publicIp]);
  const [canUnassign, setCanUnassign] = useState(!params.has("viewer"));
  const [selected, setSelected] = useState<{ id: string; trigger: HTMLButtonElement }>();
  const [failure, setFailure] = useState<Result["failure"]>();
  const [pending, setPending] = useState(false);
  const [submit] = useState(() => createSubmitGuard(setPending));
  const [filter, setFilter] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const fallbackFocus = useRef(false);
  const row = rows.find(candidate => candidate.id === selected?.id);
  const quota = isAlternate ? 2 : 5;

  useLayoutEffect(() => {
    if (selected || !fallbackFocus.current) return;
    heading.current?.focus();
    fallbackFocus.current = false;
  }, [selected]);

  function review(id: string, trigger: HTMLButtonElement) {
    setFailure(undefined);
    setSelected({ id, trigger });
  }

  function cancel() {
    fallbackFocus.current = !canUnassign;
    setSelected(undefined);
  }

  function request(intent: UnassignPublicIpIntent, action: "confirm" | "retry") {
    void submit(async () => {
      const result = await window.observeUnassign?.(intent, action) ?? {};
      setFailure(result.failure);
      if (result.canUnassign !== undefined) setCanUnassign(result.canUnassign);
      setRows(current => current.map(item => item.id === intent.publicIpId ? {
        ...item, etag: result.etag ?? item.etag, currentOrb: result.failure ? item.currentOrb : null,
      } : item));
      if (!result.failure) {
        fallbackFocus.current = true;
        setSelected(undefined);
      }
    });
  }

  return <AppShell menuPlacement="rail" project={<strong>{project.name}</strong>}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    menu={<NavRail label="Networking" onActivate={(_, event) => event.preventDefault()}
      items={navigation.map(item => ({
        ...item, group: "VPC", href: "#", current: item.id === "public-ips" ? "page" : undefined,
      }))} />}>
    <main className="route-shell" style={{ paddingBlockStart: ".625rem" }}>
      <nav aria-label="Breadcrumb">{project.name} › VPC › Pseudo public IPs</nav>
      <h1 ref={heading} tabIndex={-1} style={{ display: "flex", alignItems: "center", gap: ".75rem", marginBlock: ".375rem" }}>
        <Network aria-hidden="true" size={22} /> Pseudo public IPs
      </h1>
      <p style={{ margin: "0 0 .75rem" }}>LAN addresses that map 1:1 to an Orb. New Orbs get one by default.</p>
      <div style={{ ...panel, width: "min(100%, 24.5rem)", marginBlockEnd: "var(--panel-gap)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: ".5rem" }}>
          <span>Pseudo public IPs in {project.name}</span><span>{rows.length} of {quota}</span>
        </div>
        <meter aria-label="Pseudo public IP quota" max={quota} value={rows.length} style={{ width: "100%" }} />
      </div>
      <section aria-label="Pseudo public IP list" style={panel}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: ".5rem" }}>
          <h2 style={{ margin: 0, fontSize: "var(--type-panel-title)" }}>Pseudo public IPs ({rows.length})</h2>
          {canUnassign && <Button variant="primary">Assign to Orb</Button>}
        </div>
        <Input aria-label="Filter addresses" placeholder="Filter addresses" value={filter}
          onChange={event => setFilter(event.target.value)} className="dashboard-input"
          style={{ width: "min(100%, 26rem)", marginBlock: ".75rem" }} />
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", textAlign: "start", borderCollapse: "collapse" }}>
            <thead><tr>{["Address", "Pool", "Orb", "Private IP", "Node", "Since", "Actions"].map(label =>
              <th key={label} scope="col" style={{ textAlign: "start", paddingInlineEnd: ".75rem" }}>{label}</th>)}</tr></thead>
            <tbody>{rows.filter(item => item.address.includes(filter)).map(item =>
              <tr key={item.id} style={{ height: "var(--row-height)", borderBlockStart: "1px solid var(--line)",
                background: item.id === selected?.id ? "var(--accent-tint)" : undefined }}>
                <td><code>{item.address}</code></td>
                <td>{item.pool}</td>
                <td>{item.currentOrb?.name ?? "Unassigned"}</td>
                <td>{item.currentOrb && <code>{item.privateIp}</code>}</td>
                <td>{item.currentOrb && item.node}</td>
                <td>{item.since}</td>
                <td style={{ textAlign: "end" }}>
                  <UnassignAddressAction publicIp={item} canUnassign={canUnassign} onReview={review} />
                </td>
              </tr>)}</tbody>
          </table>
        </div>
      </section>
      {selected && row?.currentOrb && <UnassignAddress project={project} publicIp={{ ...row, currentOrb: row.currentOrb }}
        canUnassign={canUnassign} returnFocusTo={selected.trigger} pending={pending}
        failure={failure && { ...failure, onRetry: failure.retryable ? intent => request(intent, "retry") : undefined }}
        onUnassign={intent => request(intent, "confirm")} onCancel={cancel} />}
    </main>
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
