// Drives C12 → C27 → C28 with owner-controlled responses and records callback intents.
import { Bell, CircleHelp, Database, Layers, LayoutGrid, Server } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { GetOrbDetails, OrbDetailsProps } from "../../app/project/orbs/orb-details";
import type { OrbMoveProps } from "../../app/project/orbs/orb-move";
import { OrbMoveRefused, type OrbMoveRefusedProps } from "../../app/project/orbs/orb-move-refused";
import { ToastProvider } from "../../components/feedback/toast";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import type { ClusterStatus, Problem } from "../../data/contract";
import "./orbs-loading.css";

type FixtureData = {
  orb: GetOrbDetails;
  projectName: string;
  node: NonNullable<OrbMoveProps["nodes"]>["items"][number];
  clusterStatus: ClusterStatus;
  refusal: Problem;
  canMove: boolean;
  canConnect: boolean;
};

declare global {
  var c28Data: FixtureData;
  var c28Actions: unknown[][];
}

function metricsFor(orb: GetOrbDetails): OrbDetailsProps["metrics"] {
  const start = "2026-12-17T18:00:00Z";
  const end = "2026-12-18T18:00:00Z";
  const interval = 720;
  const series = (label: string, base: number, wave: number, ripple: number) => ({
    resource: orb, labels: { series: label },
    points: Array.from({ length: 121 }, (_, index) => [
      Date.parse(start) + index * interval * 1000,
      base + wave * Math.sin(index * .18) + ripple * Math.cos(index * 2.53),
    ]),
  });
  const read = (unit: string, ...values: ReturnType<typeof series>[]) => ({
    start, end, result: { metric: { unit }, alignment_period_s: interval, series: values },
  });
  return {
    cpu: read("%", series(orb.name, 31, 13, 5)),
    memory: read("%", series(orb.name, 65, 4, 1)),
    network: read("Mbit/s", series("received", 380, 190, 77), series("sent", 120, 65, 49)),
  };
}

function Fixture({ orb, projectName, node, clusterStatus, refusal, canMove, canConnect }: FixtureData) {
  const target = { project: orb.project_id, orb: orb.id };
  const [open, setOpen] = useState(false);
  const [observedStatus, setObservedStatus] = useState(canMove ? undefined : clusterStatus);
  const [failure, setFailure] = useState<OrbMoveRefusedProps["moveFailure"]>();
  const opener = useRef<HTMLButtonElement>(null);
  const compact = matchMedia("(width < 48rem)").matches;
  const record = (action: string, value: unknown) => { globalThis.c28Actions.push([action, value]); };

  return <OrbMoveRefused
    shell={{
      menuPlacement: "rail",
      menu: !compact && <NavRail label="Compute" onActivate={(_, event) => event.preventDefault()} items={[
        { id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <Server size={16} />, current: "page" },
        { id: "images", label: "Images", href: "#images", group: "Compute", icon: <Layers size={16} /> },
        { id: "devices", label: "Devices", href: "#devices", group: "Compute", icon: <Database size={16} /> },
      ]} />,
      services: !compact && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>,
      project: <Button className="t7-shell-control">{projectName}</Button>,
      search: !compact && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
        placeholder="Search resources, services and docs" readOnly />,
      notifications: !compact && <Bell size={16} />,
      help: !compact && <CircleHelp size={16} />,
      account: !compact && <Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>,
    }}
    details={{
      target, projectName, state: { orb }, metrics: metricsFor(orb),
      backupPolicy: { workload: orb, enabled: false },
      onBackToOrbs: scope => record("back", scope),
      actions: {
        tabs: { Console: scope => record("console", scope) },
        connect: canConnect ? { onCopyCommand: command => record("copy-command", command) } : undefined,
        power: canMove ? {
          stopOrb: scope => record("stopOrb", scope),
          restartOrb: scope => record("restartOrb", scope),
        } : undefined,
        more: {
          allowedActions: canMove ? ["move", "copy-id"] : ["copy-id"],
          onAction: (action, scope) => {
            record(action, scope);
            if (action !== "move") return;
            opener.current = document.querySelector(".orb-more-trigger");
            setFailure(undefined);
            setOpen(true);
          },
        },
      },
      move: open ? {
        nodes: { items: [node], total_size: 1 }, selectedNodeId: node.id, returnFocus: opener,
        review: { nodeId: node.id, ifMatch: orb.etag, plan: {
          targets: [{ node, up: node.up, fits: true }], violations: [],
        } },
        onSelectNode: intent => record("review", intent),
        onCancel: scope => { setOpen(false); record("cancel", scope); },
        onMove: canMove ? intent => {
          record("moveOrb", intent);
          setOpen(false);
          setObservedStatus(clusterStatus);
          setFailure({ intent, problem: refusal });
        } : undefined,
      } : undefined,
    }}
    clusterStatus={observedStatus}
    moveFailure={failure}
    onDismiss={intent => {
      record("dismiss", intent);
      setFailure(undefined);
      opener.current?.focus();
    }} />;
}

globalThis.c28Actions = [];
createRoot(document.getElementById("fixture")!).render(
  <ToastProvider><Fixture {...globalThis.c28Data} /></ToastProvider>,
);
