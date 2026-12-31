// Mounts C11 after an accepted create and restores the scoped snapshot on reload.
import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Bell, CircleHelp, Layers, LayoutGrid, Menu, Server } from "lucide-react";
import { OrbCreating, type OrbCreatingProps } from "../../app/project/orbs/orb-creating";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import type { CreateResult, EventEnvelope, GetOperationOutput } from "../../data/contract";

const reference: GetOperationOutput = {
  id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", kind: "create_orb", state: "running",
  project_id: "project-ml",
  target: { type: "orb", id: "orb-ml", name: "orb-20260731-1950" },
  created_by: { kind: "account", name: "test-operator" }, created_at: "2026-07-31T19:50:00Z",
  steps: [
    { seq: 3, state: "done", name: "Pseudo public IP 10.10.40.122", started_at: "2026-07-31T19:50:04Z", finished_at: "2026-07-31T19:50:07Z" },
    { seq: 1, state: "done", name: "Placed on forge-1 (most free RAM)", started_at: "2026-07-31T19:50:00Z", finished_at: "2026-07-31T19:50:01Z" },
    { seq: 2, state: "done", name: "Linked clone of Ubuntu 24.04", started_at: "2026-07-31T19:50:01Z", finished_at: "2026-07-31T19:50:04Z" },
    { seq: 4, state: "running", name: "Booting and running cloud-init", started_at: "2026-07-31T19:50:07Z" },
    { seq: 5, state: "pending", name: "Recipes: Docker 27.3, Python 3.13" },
  ],
};

const alternate: GetOperationOutput = {
  ...reference, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", state: "failed", project_id: "project-edge",
  target: { type: "orb", id: "orb-edge", name: "edge-proxy" },
  steps: [{ seq: 1, state: "failed", name: "Attach the Alpine root disk", error: "Storage node disconnected" }],
  error: {
    code: "NODE_UNAVAILABLE", title: "Node unavailable", detail: "The storage node disconnected before boot.",
    type: "about:blank", status: 503, request_id: "c11-edge-request",
  },
};

const output = [
  "[    0.000000] Linux version 6.8.0-49-generic",
  "[    1.204113] Run /init as init process",
  "[    4.551920] cloud-init[612]: Cloud-init v. 24.4 running",
  "[    5.002731] cloud-init[612]: Set hostname to orb-20260731-1950",
  "[    5.318874] cloud-init[612]: Added 2 SSH keys for ubuntu",
  "[    6.770115] cloud-init[612]: Installing docker-ce 27.3 …",
].join("\n");
const observedAt = "2026-07-31T19:50:28Z";

declare global {
  interface Window {
    observeCreating?: (action: string, input: object) => void;
    deliverCreatingUpdate?: () => void;
  }
}

function Fixture() {
  const denied = new URLSearchParams(location.search).has("denied");
  const snapshot = denied ? alternate : reference;
  const project = { id: snapshot.project_id!, name: denied ? "edge" : "ml" };
  const orb = { id: snapshot.target.id, name: snapshot.target.name! };
  const getOperation = (id: string) => id === snapshot.id ? snapshot : undefined;
  const [operation, setOperation] = useState(() => getOperation(location.hash.slice(1)));
  const entry = useRef<HTMLButtonElement>(null);
  const compact = matchMedia("(width < 48rem)").matches;

  useLayoutEffect(() => { if (!operation) entry.current?.focus(); }, [operation]);
  useLayoutEffect(() => {
    const update = () => {
      const event: EventEnvelope & { data: GetOperationOutput } = {
        type: "operation.updated", project_id: snapshot.project_id, at: observedAt, data: snapshot,
      };
      setOperation(current => current?.id === event.data.id ? event.data : current);
    };
    window.deliverCreatingUpdate = update;
    return () => { delete window.deliverCreatingUpdate; };
  }, [snapshot]);

  function createOrb() {
    window.observeCreating?.("createOrb", { project: project.id });
    const accepted: CreateResult = { operation: { ...snapshot, state: "queued", steps: [], error: null }, resource: orb };
    history.replaceState(null, "", `#${accepted.operation.id}`);
    setOperation(accepted.operation);
  }

  const props: Omit<OrbCreatingProps, "operation"> = {
    project, orb, observedAt, serialOutput: denied ? undefined : output,
    onBackToOrbs: scope => {
      window.observeCreating?.("orbs", scope);
      history.replaceState(null, "", location.pathname + location.search);
      setOperation(undefined);
    },
    onOpenConsole: denied ? undefined : scope => window.observeCreating?.("openOrbConsole", scope),
    onViewOperation: denied ? undefined : input => window.observeCreating?.("getOperation", input),
    tabActions: denied ? undefined : { Backups: scope => window.observeCreating?.("backups", scope) },
    more: denied ? undefined : {
      allowedActions: ["copy-id"], onAction: (action, scope) => window.observeCreating?.(action, scope),
    },
  };

  return <AppShell menuPlacement="rail" menu={compact ? undefined : <NavRail label="Project navigation" items={[
    { id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <Server size={16} />, current: "page" },
    { id: "volumes", label: "Volumes", href: "#volumes", group: "Storage", icon: <Layers size={16} /> },
  ]} onActivate={(_, event) => event.preventDefault()} />}
    services={!compact && <span><Menu size={14} /> <LayoutGrid size={14} /> Services</span>}
    project={<strong>{project.name}{compact ? "" : denied ? " · Edge" : " · Model training"}</strong>}
    search={!compact && <Input className="form-field-control" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" style={{ maxWidth: "30rem", minHeight: "var(--control-height)",
        color: "var(--header-text)", background: "var(--header-control)", borderColor: "var(--header-border)" }} />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={!compact && <Bell size={16} />} help={!compact && <CircleHelp size={16} />}
    account={<strong>TK</strong>}>
    <main>
      {operation ? <OrbCreating {...props} operation={operation} /> : <div style={{ padding: "var(--gutter)" }}>
        <Button ref={entry} variant="primary" onClick={createOrb}>Create Orb</Button>
      </div>}
    </main>
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
