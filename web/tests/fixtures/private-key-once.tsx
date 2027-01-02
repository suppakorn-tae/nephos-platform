// Mount C10 over the shared Create Orb layout and simulate accepted responses.
import { LayoutGrid, Server } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { CreateOrbLayout, CreateOrbSummary } from "../../app/project/orbs/create-orb-layout";
import { PrivateKeyOnce } from "../../app/project/orbs/private-key-once";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import type { CreateResult, QuotaLine } from "../../data/contract";

type Data = {
  orbName: string;
  project: string;
  operationId: string;
  privateKey: string | null;
  idempotencyKey: string;
  sshMode: "generate" | "saved" | null;
  passwordSet: boolean;
  loseFirstResponse?: boolean;
  canCreate: boolean;
  canExport: boolean;
};

declare global {
  var c10Data: Data;
  var c10Actions: unknown[][];
}

const steps = [
  { label: "Name and image", current: false },
  { label: "Size", current: false },
  { label: "Network and access", current: true },
  { label: "Advanced", current: false },
] as const;

const quotaAfter: readonly QuotaLine[] = [
  { resource: "millivcpu", used: 14000, cap: 32000, source: "project" },
  { resource: "ram_mib", used: 26624, cap: 65536, source: "project" },
  { resource: "public_ip", used: 4, cap: 5, source: "project" },
];

function Fixture({
  orbName, project, operationId, privateKey, idempotencyKey, sshMode, passwordSet,
  loseFirstResponse, canCreate, canExport,
}: Data) {
  const [accepted, setAccepted] = useState<CreateResult>();
  const [operation, setOperation] = useState<string>();
  const [responseLost, setResponseLost] = useState(false);
  const acceptedKeys = useRef(new Set<string>());
  const progress = useRef<HTMLHeadingElement>(null);
  const hasFormColumn = matchMedia("(width >= 64rem)").matches;

  useLayoutEffect(() => {
    if (operation) progress.current?.focus();
  }, [operation]);

  function createOrb() {
    globalThis.c10Actions.push(["createOrb", project, idempotencyKey]);
    const replay = acceptedKeys.current.has(idempotencyKey);
    acceptedKeys.current.add(idempotencyKey);
    if (!replay && loseFirstResponse) {
      setResponseLost(true);
      return;
    }
    const generatedKey = !replay && sshMode === "generate" ? privateKey : null;
    if (!generatedKey) {
      setOperation(operationId);
      return;
    }
    setAccepted({
      operation: {
        id: operationId, kind: "orb.create", state: "queued", steps: [],
        target: { type: "orb", id: "test-orb", name: orbName },
        created_by: { kind: "account", name: "test-operator" }, created_at: "2026-12-01T12:00:00Z",
      },
      resource: { name: orbName },
      generated_private_key: generatedKey,
    });
  }

  const sshKeys = sshMode === "generate" ? (accepted ? "New key, made here" : "Generate a key")
    : sshMode === "saved" ? "laptop" : undefined;

  return <AppShell menuPlacement="rail" menu={<NavRail label="Compute" onActivate={(_, event) => event.preventDefault()} items={[
    { id: "orbs", label: "Orbs", href: "#orbs", icon: <Server size={16} />, group: "Compute", current: "page" },
  ]} />} services={<Button><LayoutGrid size={14} aria-hidden="true" /> Services</Button>}
    project={<Button>{project}</Button>}>
    {operation ? <main style={{ padding: "var(--gutter)" }}>
      <h1 ref={progress} tabIndex={-1}>Creating {orbName}</h1>
      <p>Operation ID <span>{operation}</span></p>
      {responseLost && sshMode === "generate" &&
        <p>The private key was only available in the first response and can’t be recovered.</p>}
    </main> : <CreateOrbLayout project={{ id: project, name: project }} steps={steps}
      onBackToProject={() => {}} onBackToOrbs={() => {}}
      failure={responseLost ? ["The create response was lost. Retry to recover the operation."] : undefined}>
      {hasFormColumn && <div aria-hidden="true" />}
      <CreateOrbSummary projectName={project} quotaAfter={quotaAfter} values={{
        name: orbName, image: "Ubuntu 24.04", size: "n1.medium · 2 vCPU · 4 GiB",
        rootDisk: "20 GiB · linked clone", network: "default / default-a", publicIp: "On · home-lan",
        sshKeys,
        sshPassword: passwordSet ? "Set" : "Not set", node: "Automatic",
      }}>
        <footer className="create-orb-actions">
          <Button variant="primary" aria-disabled={!canCreate} onClick={createOrb}>
            {responseLost ? "Retry create" : "Create Orb"}
          </Button>
        </footer>
      </CreateOrbSummary>
    </CreateOrbLayout>}
    {accepted && <PrivateKeyOnce orbName={orbName} result={accepted}
      onCopy={canExport ? key => globalThis.c10Actions.push(["copy", key === privateKey]) : undefined}
      onDownload={canExport ? (key, filename) => globalThis.c10Actions.push(["download", key === privateKey, filename]) : undefined}
      onContinue={id => {
        setAccepted(undefined);
        setOperation(id);
        globalThis.c10Actions.push(["continue", id]);
      }} />}
  </AppShell>;
}

globalThis.c10Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c10Data} />);
