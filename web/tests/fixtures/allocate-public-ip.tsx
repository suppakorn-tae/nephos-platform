// Mounts U22-N26 from a test-only pseudo public IP list with synthetic owner data.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { AllocatePublicIp, type AllocatePublicIpDraft, type AllocatePublicIpProps } from "../../app/project/public-ips/allocate-public-ip";
import { AppShell } from "../../components/app-shell";
import { Button } from "../../components/ui/button";

type AllocationResult = { ok: true } | { ok: false; messages: string[] };
declare global {
  interface Window {
    observeAllocation?: (draft: AllocatePublicIpDraft) => Promise<AllocationResult>;
  }
}

export const referenceData = {
  project: { name: "ml" },
  pools: [{ id: "home", name: "home-lan" }, { id: "lab", name: "lab-lan" }],
  orbs: [{ id: "dev", name: "dev-1" }, { id: "train", name: "train-3" }],
  draft: { pool_id: "home" },
} satisfies Pick<AllocatePublicIpProps, "project" | "pools" | "orbs" | "draft">;

export const alternateData = {
  project: { name: "edge-cache" },
  pools: [{ id: "edge", name: "edge-lan" }],
  orbs: [{ id: "proxy", name: "edge-proxy" }],
  draft: { pool_id: "edge", workload_id: "proxy" },
} satisfies Pick<AllocatePublicIpProps, "project" | "pools" | "orbs" | "draft">;

const referenceAddresses = [
  ["10.10.40.121", "home-lan", "dev-1", "10.0.1.21", "default", "forge-1"],
  ["10.10.40.130", "home-lan", "train-3", "10.0.1.30", "default", "forge-1"],
  ["10.10.40.113", "home-lan", "web-1", "10.0.1.13", "default", "hestia"],
];
const alternateAddresses = [["192.0.2.40", "edge-lan", "edge-proxy", "10.1.0.2", "edge", "relay"]];

function Fixture() {
  const params = new URLSearchParams(location.search);
  const alternate = params.has("alternate");
  const data = alternate ? alternateData : referenceData;
  const addresses = alternate ? alternateAddresses : referenceAddresses;
  const [canAllocate, setCanAllocate] = useState(!params.has("viewer"));
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<AllocatePublicIpDraft>(data.draft);
  const [failure, setFailure] = useState<string[]>();
  const [pending, setPending] = useState(false);

  async function submit(currentDraft: AllocatePublicIpDraft) {
    setFailure(undefined);
    setPending(true);
    try {
      const result = await window.observeAllocation?.(currentDraft);
      if (result?.ok) setOpen(false);
      else if (result) {
        setFailure(result.messages);
        if (params.has("revoke")) setCanAllocate(false);
      }
    } finally {
      setPending(false);
    }
  }

  return <AppShell project={<strong>{data.project.name}</strong>}>
    <main className="route-shell">
      <nav aria-label="Breadcrumb">{data.project.name} › VPC › Pseudo public IPs</nav>
      <h1>Pseudo public IPs</h1>
      <p>LAN addresses that map 1:1 to an Orb. New Orbs get one by default.</p>
      <section aria-label="Pseudo public IP list" style={{
        background: "var(--surface)", padding: "var(--panel-padding)", border: "1px solid var(--line)",
        borderRadius: "var(--panel-radius)",
      }}>
        <h2>Pseudo public IPs ({addresses.length})</h2>
        {canAllocate && <Button variant="primary" aria-haspopup="dialog" onClick={() => {
          setDraft(data.draft);
          setFailure(undefined);
          setOpen(true);
        }}>Allocate pseudo public IP</Button>}
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", textAlign: "start", borderCollapse: "collapse" }}>
            <thead><tr>{["Address", "Pool", "Orb", "Private IP", "VPC", "Node"].map(label =>
              <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{addresses.map(row =>
              <tr key={row[0]} style={{ height: "var(--row-height)" }}>{row.map((value, index) =>
                <td key={value}>{index === 0 || index === 3 ? <code>{value}</code> : value}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </section>
      {open && <AllocatePublicIp {...data} draft={draft} canAllocate={canAllocate}
        pending={pending} failure={failure} onDraftChange={setDraft}
        onSubmit={submit} onCancel={() => setOpen(false)} />}
    </main>
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
