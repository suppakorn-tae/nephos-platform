// Mounts N14 and N15 from a test-only VPC detail owner with synthetic data and permissions.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { AddSubnet, type AddSubnetDraft } from "../../app/project/vpcs/add-subnet";
import { AppShell } from "../../components/app-shell";
import { Button } from "../../components/ui/button";
import { StatusBadge } from "../../components/ui/status-badge";

export type CreateSubnetResult =
  | { status: 201 }
  | { status: 409; messages: string[] }
  | { status: 409; subnet: Pick<SubnetRow, "name" | "cidr">; canEditRange: boolean }
  | { status: 403 };

declare global {
  interface Window {
    observeCreateSubnet?: (vpcId: string, draft: AddSubnetDraft) => Promise<CreateSubnetResult>;
  }
}

type SubnetRow = { name: string; cidr: string; addresses: string; orbs: number; gateway: string; nat: string };
type FixtureData = {
  vpc: { id: string; name: string; cidr: string; owner: string };
  draft: AddSubnetDraft;
  subnets: SubnetRow[];
};

export const referenceData: FixtureData = {
  vpc: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b20", name: "train-net", cidr: "10.20.0.0/16", owner: "ml" },
  draft: { name: "subnet-20260731-1950", cidr: "10.20.3.0/24" },
  subnets: [
    { name: "train-a", cidr: "10.20.1.0/24", addresses: "245 of 251 free", orbs: 2, gateway: "10.20.1.1", nat: "On" },
    { name: "train-b", cidr: "10.20.2.0/24", addresses: "249 of 251 free", orbs: 1, gateway: "10.20.2.1", nat: "Off" },
  ],
};

export const alternateData: FixtureData = {
  vpc: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b24", name: "edge-cache", cidr: "172.22.0.0/20", owner: "edge" },
  draft: { name: "edge-feeder", cidr: "172.22.4.0/22" },
  subnets: [
    { name: "edge-a", cidr: "172.22.0.0/22", addresses: "1017 of 1019 free", orbs: 0, gateway: "172.22.0.1", nat: "On" },
  ],
};

export const rangeConflictData = {
  reference: { ...referenceData, draft: { ...referenceData.draft, cidr: "10.20.1.0/25" } },
  alternate: {
    ...alternateData,
    draft: { ...alternateData.draft, cidr: "172.22.0.0/21" },
    subnets: [{ ...alternateData.subnets[0], cidr: "172.22.4.0/22", gateway: "172.22.4.1" }],
  },
};

function Fixture() {
  const params = new URLSearchParams(location.search);
  const alternate = params.has("alternate");
  const data = params.has("conflict") ? rangeConflictData[alternate ? "alternate" : "reference"]
    : alternate ? alternateData : referenceData;
  const canAdd = !params.has("viewer");
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(data.draft);
  const [failure, setFailure] = useState<string[]>();
  const [rejection, setRejection] = useState<Extract<CreateSubnetResult, { subnet: unknown }>>();

  function close() {
    setOpen(false);
    setRejection(undefined);
  }

  async function submit() {
    const observed = await window.observeCreateSubnet?.(data.vpc.id, draft);
    // The owner keeps the draft on rejection and never resubmits on its own.
    if (observed?.status !== 409) close();
    else if ("subnet" in observed) setRejection(observed);
    else setFailure(observed.messages);
  }

  return <AppShell project={<strong>{data.vpc.owner}</strong>}>
    <main className="route-shell">
      <nav aria-label="Breadcrumb"><span>{data.vpc.owner}</span> › VPC › VPCs › {data.vpc.name}</nav>
      <h1>{data.vpc.name} <StatusBadge variant="success">Healthy</StatusBadge></h1>
      <p>Owner project {data.vpc.owner} · <code>{data.vpc.cidr}</code></p>
      <nav aria-label="VPC sections" style={{ display: "flex", gap: "var(--panel-gap)", flexWrap: "wrap" }}>
        <a href="#" aria-current="page">Subnets</a>
        <a href="#">Sharing</a>
      </nav>
      <section aria-labelledby="subnets" style={{ marginBlockStart: "var(--panel-gap)",
        background: "var(--surface)", border: "1px solid var(--line)", padding: "var(--panel-padding)" }}>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: ".5rem" }}>
          <h2 id="subnets">Subnets ({data.subnets.length})</h2>
          {canAdd && <Button variant="primary" aria-haspopup="dialog" onClick={() => setOpen(true)}>Add subnet</Button>}
        </header>
        <table style={{ width: "100%", textAlign: "start", overflowWrap: "anywhere", borderCollapse: "collapse" }}>
          <thead><tr>
            <th scope="col">Name</th><th scope="col">Range</th><th scope="col">Addresses</th>
            <th scope="col">Orbs</th><th scope="col">Gateway</th><th scope="col">NAT</th>
          </tr></thead>
          <tbody>{data.subnets.map(row => <tr key={row.name}>
            <th scope="row">{row.name}</th><td><code>{row.cidr}</code></td><td>{row.addresses}</td>
            <td>{row.orbs}</td><td><code>{row.gateway}</code></td><td>{row.nat}</td>
          </tr>)}</tbody>
        </table>
      </section>
      {open && <AddSubnet vpc={data.vpc} draft={draft} failure={failure}
        conflict={rejection && { subnet: rejection.subnet, onEditRange: rejection.canEditRange
          ? () => setRejection(undefined) : undefined }}
        onNameChange={name => setDraft(previous => ({ ...previous, name }))}
        onCidrChange={cidr => setDraft(previous => ({ ...previous, cidr }))}
        onSubmit={submit} onCancel={close} />}
    </main>
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
