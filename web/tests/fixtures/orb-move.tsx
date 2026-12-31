// Mounts C27 through the C12 More menu with a synthetic move owner.
import { Bell, CircleHelp, Database, Layers, LayoutGrid, Server } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbDetails, type GetOrbDetails, type OrbDetailsProps } from "../../app/project/orbs/orb-details";
import type { OrbMoveProps } from "../../app/project/orbs/orb-move";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import "./orbs-loading.css";

type FixtureData = Pick<OrbMoveProps, "nodes" | "blockedReason" | "selectedNodeId"> & {
  orb: GetOrbDetails;
  projectName: string;
  plan?: NonNullable<OrbMoveProps["review"]>["plan"];
  canEnter: boolean;
  canMove: boolean;
  reject?: OrbMoveProps["failure"];
};

declare global {
  var c27Data: FixtureData;
  var c27Actions: unknown[][];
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

function Fixture({ orb, projectName, nodes, plan, selectedNodeId, blockedReason, canEnter, canMove, reject }: FixtureData) {
  const target = { project: orb.project_id, orb: orb.id };
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState(selectedNodeId);
  const [failure, setFailure] = useState<OrbMoveProps["failure"]>();
  const details = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const compact = matchMedia("(width < 48rem)").matches;

  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Compute"
    onActivate={(_, event) => event.preventDefault()} items={[
      { id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <Server size={16} />, current: "page" },
      { id: "images", label: "Images", href: "#images", group: "Compute", icon: <Layers size={16} /> },
      { id: "devices", label: "Devices", href: "#devices", group: "Compute", icon: <Database size={16} /> },
    ]} />}
    services={!compact && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{projectName}</Button>}
    search={!compact && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={!compact && <Bell size={16} />} help={!compact && <CircleHelp size={16} />}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <main ref={details}>
      <OrbDetails target={target} projectName={projectName} state={{ orb }}
        metrics={metricsFor(orb)} backupPolicy={{ workload: orb, enabled: false }}
        onBackToOrbs={() => {}}
        actions={{ more: { allowedActions: canEnter ? ["move"] : ["copy-id"], onAction: (action, scope) => {
          if (action !== "move") return;
          opener.current = details.current?.querySelector(".orb-more-trigger") ?? null;
          globalThis.c27Actions.push(["open", scope]);
          setSelection(selectedNodeId);
          setFailure(undefined);
          setOpen(true);
        } } }}
        move={open ? {
          nodes, blockedReason, selectedNodeId: selection, failure, returnFocus: opener,
          review: plan && selection ? { nodeId: selection, ifMatch: orb.etag, plan } : undefined,
          onSelectNode: intent => {
            globalThis.c27Actions.push(["review", intent]);
            setSelection(intent.body.node_id);
          },
          onCancel: scope => {
            globalThis.c27Actions.push(["cancel", scope]);
            setOpen(false);
          },
          onMove: canMove ? intent => {
            globalThis.c27Actions.push(["moveOrb", intent]);
            if (reject) setFailure(reject);
            else setOpen(false);
          } : undefined,
        } : undefined} />
    </main>
  </AppShell>;
}

globalThis.c27Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c27Data} />);
