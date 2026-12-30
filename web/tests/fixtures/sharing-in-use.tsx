// Mounts U20-N20 from a test-only Flow 6 owner with synthetic VPC and share data.
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { SharingInUse } from "../../app/project/vpcs/sharing-in-use";
import { AppShell } from "../../components/app-shell";
import { Button } from "../../components/ui/button";
import { ConfirmDialog } from "../../components/ui/confirm-dialog";
import { StatusBadge } from "../../components/ui/status-badge";

export const referenceSharing = {
  vpc: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b20", name: "train-net", cidr: "10.20.0.0/16", owner_project: { name: "ml" } },
  share: { project: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b21", name: "course-sen201" }, workload_count: 3,
    shared_at: "1 Dec 2026 by Tae" },
};

export const alternateSharing = {
  vpc: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b22", name: "edge-cache", cidr: "172.22.0.0/20", owner_project: { name: "edge" } },
  share: { project: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b23", name: "research-systems-consumer-west" }, workload_count: 1,
    shared_at: "18 Dec 2026 by Sam" },
};

type UnshareResult = { status: 204 } | { status: 409; code: "RESOURCE_IN_USE" } | { status: 403 };
declare global {
  interface Window {
    observeUnshare: (vpcId: string, projectId: string) => Promise<UnshareResult>;
  }
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const { vpc, share } = params.has("alternate") ? alternateSharing : referenceSharing;
  const isOwner = !params.has("viewer");
  const detail = params.get("id") === vpc.id;
  const sharing = detail && params.get("tab") === "sharing";
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState<UnshareResult>();
  const remove = useRef<HTMLButtonElement>(null);

  function href(id?: string, tab?: string) {
    const query = new URLSearchParams(params);
    query.delete("id");
    query.delete("tab");
    if (id) query.set("id", id);
    if (tab) query.set("tab", tab);
    return `?${query}`;
  }

  async function unshare() {
    const observed = await window.observeUnshare(vpc.id, share.project.id);
    setConfirm(false);
    setResult(observed);
  }

  function returnToSharing() {
    setResult(undefined);
    // The confirmation may have owned focus when the result opened the drawer.
    requestAnimationFrame(() => remove.current?.focus());
  }

  return <AppShell project={<strong>{vpc.owner_project.name}</strong>}>
    <main className="route-shell" style={{ marginInlineStart: "var(--rail-width)" }}>
      <nav aria-label="Breadcrumb">
        {vpc.owner_project.name} / VPC / <a href={href()}>VPCs</a>{detail && ` / ${vpc.name}`}
      </nav>
      <h1>{detail ? vpc.name : "VPCs"} {detail && <StatusBadge variant="success">Healthy</StatusBadge>}</h1>
      {!detail && <a href={href(vpc.id)}>{vpc.name}</a>}
      {detail && <>
        <p>Owner project {vpc.owner_project.name} · <code>{vpc.cidr}</code></p>
        <nav aria-label="VPC sections" style={{ display: "flex", gap: "var(--panel-gap)", flexWrap: "wrap" }}>
          <a href={href(vpc.id)} aria-current={sharing ? undefined : "page"}>Subnets</a>
          <a href={href(vpc.id, "sharing")} aria-current={sharing ? "page" : undefined}>Sharing</a>
        </nav>
      </>}
      {sharing && <section aria-labelledby="shared-with" style={{ marginBlockStart: "var(--panel-gap)",
        background: "var(--surface)", border: "1px solid var(--line)", padding: "var(--panel-padding)" }}>
        <h2 id="shared-with">Shared with ({result?.status === 204 ? 0 : 1})</h2>
        <p>The whole VPC is shared. {vpc.owner_project.name} keeps the range, the quota and the right to delete it.</p>
        {result?.status !== 204 && <table style={{ width: "100%", textAlign: "start", overflowWrap: "anywhere", tableLayout: "fixed" }}>
          <thead><tr><th scope="col">Project</th><th scope="col">Their Orbs here</th><th scope="col">Shared</th>
            <th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
          <tbody><tr><th scope="row">{share.project.name}</th><td>{share.workload_count}</td><td>{share.shared_at}</td>
            <td>{isOwner && result?.status !== 403 && <ConfirmDialog open={confirm} onOpenChange={setConfirm}
              trigger={<Button ref={remove}>Remove sharing</Button>}
              title="Remove sharing?" description={`Stop sharing ${vpc.name} with ${share.project.name}.`}
              confirmLabel="Stop sharing" pendingLabel="Stopping sharing…" destructive
              onConfirm={unshare} onConfirmError={() => { setConfirm(false); setResult({ status: 403 }); }} />}</td>
          </tr></tbody>
        </table>}
        {result?.status === 403 && <p role="alert">You no longer have access to remove sharing.</p>}
      </section>}
      {result?.status === 409 && <SharingInUse networkName={vpc.name} projectName={share.project.name}
        workloadCount={share.workload_count} onClose={returnToSharing} onBackToSharing={returnToSharing} />}
    </main>
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
