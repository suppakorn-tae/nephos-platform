// Drives U20-N5 with a test-only Flow 6 owner and synthetic operation outcomes.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { VpcSharing, type VpcSharingProps } from "../../app/project/vpcs/vpc-sharing";
import { AppShell } from "../../components/app-shell";
import { Button } from "../../components/ui/button";
import { StatusBadge } from "../../components/ui/status-badge";

export const referenceSharing = {
  vpcName: "train-net",
  ownerProjectName: "ml",
  shares: [{
    project: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b21", name: "course-sen201" },
    workload_count: 3,
    shared_at: "2026-12-01T08:22:00Z",
    shared_by: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b22", name: "Tae" },
  }],
} satisfies VpcSharingProps;

export const alternateSharing = {
  vpcName: "edge-cache",
  ownerProjectName: "edge",
  shares: [{
    project: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b23", name: "research-systems-consumer-west" },
    shared_at: "2026-12-18T00:00:00Z",
    shared_by: null,
  }],
} satisfies VpcSharingProps;

export const candidates = [
  { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b24", name: "lab" },
  { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b25", name: "simulation" },
];

type ObserveWrite = (action: "share" | "unshare", vpcId: string, projectId: string) => Promise<string | null>;
declare global {
  interface Window {
    observeSharingWrite: ObserveWrite;
  }
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const alternate = params.has("alternate");
  const source = alternate ? alternateSharing : referenceSharing;
  const vpcId = alternate ? "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b26" : "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b20";
  const allowed = !params.has("viewer");
  const detail = params.get("id") === vpcId;
  const sharing = detail && params.get("tab") === "sharing";
  const [shares, setShares] = useState<VpcSharingProps["shares"]>(source.shares);
  const [open, setOpen] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [unshareError, setUnshareError] = useState<string>();
  const projects = alternate ? candidates.slice(1) : candidates;

  function href(id?: string, tab?: string) {
    const query = new URLSearchParams(params);
    query.delete("id");
    query.delete("tab");
    if (id) query.set("id", id);
    if (tab) query.set("tab", tab);
    return `?${query}`;
  }

  function openShare() {
    setProjectId(params.has("reference") ? candidates[0].id : "");
    setError(undefined);
    setOpen(true);
  }

  async function share({ project_id }: { project_id: string }) {
    setPending(true);
    const failure = await window.observeSharingWrite("share", vpcId, project_id);
    setPending(false);
    setError(failure ?? undefined);
    if (!failure) {
      const project = projects.find(option => option.id === project_id);
      if (project) setShares(rows => [...rows, { project, shared_at: "2026-12-30T00:00:00Z", workload_count: 0 }]);
      setOpen(false);
    }
  }

  async function unshare(id: string) {
    const failure = await window.observeSharingWrite("unshare", vpcId, id);
    setUnshareError(failure ?? undefined);
    if (!failure) setShares(rows => rows.filter(row => row.project.id !== id));
  }

  return <AppShell project={<strong>{source.ownerProjectName}</strong>}>
    <main className="route-shell n5-fixture">
      <nav aria-label="Breadcrumb">
        {source.ownerProjectName} › VPC › <a href={href()}>VPCs</a>{detail && ` › ${source.vpcName}`}
      </nav>
      {detail ? <>
        <header>
          <h1>{source.vpcName} <StatusBadge variant="success">Healthy</StatusBadge></h1>
          {sharing && allowed && <Button onClick={openShare}>Share</Button>}
        </header>
        <p>Owner project {source.ownerProjectName} · <code>{alternate ? "172.22.0.0/20" : "10.20.0.0/16"}</code></p>
        <nav className="n5-fixture-tabs" aria-label="VPC sections">
          <a href={href(vpcId)} aria-current={sharing ? undefined : "page"}>Subnets</a>
          <a href={href(vpcId, "sharing")} aria-current={sharing ? "page" : undefined}>Sharing</a>
        </nav>
        {sharing && <VpcSharing {...source}
          shares={shares.map(row => ({ ...row, onUnshare: allowed ? unshare : undefined }))}
          onOpenShare={allowed ? openShare : undefined} unshareError={unshareError}
          editor={open ? { projects, projectId, onProjectChange: setProjectId,
            onShare: allowed ? share : undefined, onCancel: () => setOpen(false), pending, error } : undefined} />}
      </> : <>
        <h1>VPCs</h1>
        <a href={href(vpcId)}>{source.vpcName}</a>
      </>}
    </main>
  </AppShell>;
}

const root = typeof document === "undefined" ? null : document.getElementById("fixture");
if (root) createRoot(root).render(<Fixture />);
