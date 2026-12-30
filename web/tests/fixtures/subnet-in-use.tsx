// Simulates the VPC detail owner receiving a deleteSubnet conflict.
import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { SubnetInUse } from "../../app/project/vpcs/subnet-in-use";
import { AppShell } from "../../components/app-shell";
import { RouteShell } from "../../components/route-shell";
import { Button } from "../../components/ui/button";
import { StatusBadge } from "../../components/ui/status-badge";
import type { Problem } from "../../data/contract";

export const reference = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b21", name: "train-a", cidr: "10.20.1.0/24",
  addresses: "245 of 251 free", orbCount: 2, gateway: "10.20.1.1", nat: "On",
};
export const alternate = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b32", name: "research-edge-west", cidr: "172.22.4.0/22",
  addresses: "1018 of 1019 free", orbCount: 1, gateway: "172.22.4.1", nat: "Off",
};
const neighbor = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b22", name: "train-b", cidr: "10.20.2.0/24",
  addresses: "249 of 251 free", orbCount: 1, gateway: "10.20.2.1", nat: "Off",
};

declare global {
  interface Window {
    observeDeleteSubnet?: (subnetId: string) => Promise<Pick<Problem, "status" | "code">>;
    observeSubnetDetails?: (subnetId: string) => void;
  }
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const isAlternate = params.has("alternate");
  const canDelete = !params.has("viewer");
  const canViewDetails = !params.has("details-denied");
  const project = isAlternate ? "edge" : "ml";
  const vpc = isAlternate ? { name: "edge-cache", cidr: "172.22.0.0/20" } : { name: "train-net", cidr: "10.20.0.0/16" };
  const subnets = isAlternate ? [alternate] : [reference, neighbor];
  const [blocked, setBlocked] = useState<(typeof subnets)[number]>();
  const [details, setDetails] = useState<(typeof subnets)[number]>();
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    if (details) heading.current?.focus();
  }, [details]);

  async function attemptDelete(subnet: (typeof subnets)[number]) {
    const result = await window.observeDeleteSubnet?.(subnet.id);
    if (result?.status === 409 && result.code === "RESOURCE_IN_USE") setBlocked(subnet);
  }

  return <AppShell services={<span>Services</span>} project={<strong>{project}</strong>}>
    <RouteShell scope="public" className="n16-fixture">
      <nav aria-label="Breadcrumb">{project} › VPC › VPCs › {vpc.name}</nav>
      <h1>{vpc.name} <StatusBadge variant="success">Healthy</StatusBadge></h1>
      <p>Owner project {project} · <code>{vpc.cidr}</code></p>
      <nav aria-label="VPC sections">
        <span aria-current="page">Subnets</span><span>Sharing</span><span>Security groups</span>
        <span>Virtual IPs</span><span>Activity</span>
      </nav>
      <section aria-labelledby="subnets">
        <h2 id="subnets">Subnets ({subnets.length})</h2>
        <div className="n16-fixture-table">
          <table>
            <thead><tr>
              <th scope="col">Name</th><th scope="col">Range</th><th scope="col">Addresses</th>
              <th scope="col">Orbs</th><th scope="col">Gateway</th><th scope="col">NAT</th>
              {canDelete && <th scope="col">Actions</th>}
            </tr></thead>
            <tbody>{subnets.map(subnet => <tr key={subnet.id}>
              <th scope="row">{subnet.name}</th><td><code>{subnet.cidr}</code></td><td>{subnet.addresses}</td>
              <td>{subnet.orbCount}</td><td><code>{subnet.gateway}</code></td><td>{subnet.nat}</td>
              {canDelete && <td><Button aria-label={`Delete subnet ${subnet.name}`} aria-haspopup="dialog"
                onClick={() => void attemptDelete(subnet)}>Delete</Button></td>}
            </tr>)}</tbody>
          </table>
        </div>
      </section>
      {details && <h2 tabIndex={-1} ref={heading}>Subnet details · {details.name}</h2>}
      {blocked && <SubnetInUse subnet={blocked} orbCount={blocked.orbCount} onClose={() => setBlocked(undefined)}
        onBackToDetails={canViewDetails ? id => {
          window.observeSubnetDetails?.(id);
          setDetails(blocked);
          setBlocked(undefined);
        } : undefined} />}
    </RouteShell>
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
