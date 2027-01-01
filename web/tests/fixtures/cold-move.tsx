// Drives the C27 acceptance callback into C39 using synthetic operation responses.
import { Bell, CircleHelp, Layers, LayoutGrid, Server } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ColdMove, type ColdMoveState } from "../../app/project/orbs/cold-move";
import { OrbDetails, type GetOrbDetails, type OrbDetailsProps } from "../../app/project/orbs/orb-details";
import type { OrbMoveProps } from "../../app/project/orbs/orb-move";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import type { GetOperationOutput, Ref } from "../../data/contract";
import "./orbs-loading.css";

type FixtureData = {
  orb: GetOrbDetails;
  destination: Ref;
  projectName: string;
  operation: GetOperationOutput;
  canViewOperation: boolean;
};

declare global {
  var c39Data: FixtureData;
  var c39Actions: unknown[][];
}

function metricsFor(orb: GetOrbDetails): OrbDetailsProps["metrics"] {
  const start = "2026-12-17T18:00:00Z";
  const end = "2026-12-18T18:00:00Z";
  const interval = 720;
  const read = (base: number, range: number) => ({
    start, end, result: { metric: { unit: "%" }, alignment_period_s: interval, series: [{
      resource: orb, labels: {},
      points: Array.from({ length: 121 }, (_, index) =>
        [Date.parse(start) + index * interval * 1000, base + range * Math.sin(index * .18) + 2 * Math.cos(index * 2.53)]),
    }] },
  });
  return { cpu: read(28, 11), memory: read(67, 4) };
}

function Fixture({ orb, destination, operation, projectName, canViewOperation }: FixtureData) {
  const [panel, setPanel] = useState<"review" | "progress">();
  const [selectedNodeId, setSelectedNodeId] = useState<string>();
  const details = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const target = { project: orb.project_id, orb: orb.id };
  const candidate = { ...destination, up: true, free_millivcpu: 21000, free_ram_mib: 59290 };
  const compact = matchMedia("(width < 48rem)").matches;
  const record = (event: string, input: unknown) => globalThis.c39Actions.push([event, input]);

  const move: OrbMoveProps = {
    target, orb, nodes: { items: [candidate], total_size: 1 }, selectedNodeId, returnFocus: opener,
    review: selectedNodeId ? { nodeId: selectedNodeId, ifMatch: orb.etag, plan: {
      targets: [{ node: candidate, up: true, fits: true, free_disk_gib: 920 }],
      violations: [], public_ip_kept: true, estimated_downtime_s: 240,
    } } : undefined,
    onSelectNode: intent => setSelectedNodeId(intent.body.node_id),
    onCancel: () => setPanel(undefined),
    onMove: intent => {
      record("moveOrb", intent);
      setPanel("progress");
    },
  };
  const progress: ColdMoveState = canViewOperation ? {
    operation, destination, retainedPublicIp: orb.interface?.public_ip?.address,
    onViewOperation: input => record("getOperation", input),
  } : {};

  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Compute"
    onActivate={(_, event) => event.preventDefault()}
    items={[
      { id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <Server size={16} />, current: "page" },
      { id: "images", label: "Images", href: "#images", group: "Compute", icon: <Layers size={16} /> },
    ]} />}
    services={!compact && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{projectName}</Button>}
    search={!compact && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={!compact && <Bell size={16} />} help={!compact && <CircleHelp size={16} />}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <main ref={details}>
      <OrbDetails target={target} projectName={projectName}
        state={{ orb: panel === "progress" ? { ...orb, state: "stopped" } : orb }}
        metrics={metricsFor(orb)} backupPolicy={{ workload: orb, enabled: false }}
        onBackToOrbs={() => {}}
        actions={{ more: { allowedActions: ["move"], onAction: () => {
          opener.current = details.current?.querySelector(".orb-more-trigger") ?? null;
          setSelectedNodeId(undefined);
          setPanel("review");
        } } }}
        move={panel === "review" ? move : undefined} />
      {panel === "progress" && <ColdMove state={progress} returnFocus={opener} onClose={() => {
        record("close", target);
        setPanel(undefined);
      }} />}
    </main>
  </AppShell>;
}

globalThis.c39Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c39Data} />);
