// Mount the one-time response over a stand-in for the Create Orb form.
import { LayoutGrid, Server } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { PrivateKeyOnce } from "../../app/project/orbs/private-key-once";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import type { CreateResult } from "../../data/contract";

type Data = {
  orbName: string;
  project: string;
  operationId: string;
  privateKey: string | null;
  canCreate: boolean;
  canExport: boolean;
};

declare global {
  var c10Data: Data;
  var c10Actions: unknown[][];
}

function Fixture({ orbName, project, operationId, privateKey, canCreate, canExport }: Data) {
  const [accepted, setAccepted] = useState<CreateResult>();
  const [operation, setOperation] = useState<string>();
  const progress = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    if (operation) progress.current?.focus();
  }, [operation]);

  function createOrb() {
    globalThis.c10Actions.push(["createOrb", project]);
    setAccepted({
      operation: {
        id: operationId, kind: "orb.create", state: "queued", steps: [],
        target: { type: "orb", id: "test-orb", name: orbName },
        created_by: { kind: "account", name: "test-operator" }, created_at: "2026-12-01T12:00:00Z",
      },
      resource: { name: orbName },
      generated_private_key: privateKey,
    });
  }

  return <AppShell menuPlacement="rail" menu={<NavRail label="Compute" onActivate={(_, event) => event.preventDefault()} items={[
    { id: "orbs", label: "Orbs", href: "#orbs", icon: <Server size={16} />, group: "Compute", current: "page" },
  ]} />} services={<Button><LayoutGrid size={14} aria-hidden="true" /> Services</Button>}
    project={<Button>{project}</Button>}>
    <main style={{ padding: "var(--gutter)" }}>
      {operation ? <h1 ref={progress} tabIndex={-1}>Creating {orbName}</h1> : <>
        <div>{project} › Orbs › Create Orb</div>
        <h1 style={{ margin: "8px 0", fontSize: "var(--type-page-title)" }}>Create Orb</h1>
        <p>Most fields have defaults. Change what you need, then create.</p>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
          <ol style={{ margin: 0, paddingLeft: 32, lineHeight: 2.75 }}>
            <li>Name and image</li>
            <li>Size</li>
            <li><strong>Network and access</strong></li>
            <li>Advanced</li>
          </ol>
          <section style={{
            width: 328, maxWidth: "100%", padding: 16, boxSizing: "border-box",
            border: "1px solid var(--line)", borderRadius: "var(--panel-radius)", background: "var(--surface)",
          }}>
            <h2 style={{ margin: 0, fontSize: "var(--type-panel-title)" }}>Summary</h2>
            <dl style={{ display: "grid", gridTemplateColumns: "1fr 1.3fr", gap: 8, overflowWrap: "anywhere" }}>
              {Object.entries({
                Name: orbName, Image: "Ubuntu 24.04", Size: "n1.medium · 2 vCPU · 4 GiB",
                "Root disk": "20 GiB · linked clone", Network: "default / default-a",
                "SSH keys": "New key, made here", Node: "Automatic",
              }).map(([label, value]) => <div key={label} style={{ display: "contents" }}>
                <dt>{label}</dt><dd style={{ margin: 0 }}>{value}</dd>
              </div>)}
            </dl>
            <Button variant="primary" aria-disabled={!canCreate} onClick={createOrb}>Create Orb</Button>
          </section>
        </div>
      </>}
      {accepted && <PrivateKeyOnce orbName={orbName} result={accepted}
        onCopy={canExport ? key => globalThis.c10Actions.push(["copy", key]) : undefined}
        onDownload={canExport ? (key, filename) => globalThis.c10Actions.push(["download", key, filename]) : undefined}
        onContinue={id => {
          setAccepted(undefined);
          setOperation(id);
          globalThis.c10Actions.push(["continue", id]);
        }} />}
    </main>
  </AppShell>;
}

globalThis.c10Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c10Data} />);
