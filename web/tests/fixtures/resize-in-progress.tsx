// Drives the C26 acceptance callback into C41 using a running resize operation.
import { Bell, CircleHelp, Layers, LayoutGrid, Server } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbDetails, type GetOrbDetails, type OrbDetailsProps } from "../../app/project/orbs/orb-details";
import { OrbResize, type OrbResizeProps } from "../../app/project/orbs/orb-resize";
import { ResizeInProgress, type ResizeInProgressState } from "../../app/project/orbs/resize-in-progress";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import type { GetOperationOutput } from "../../data/contract";
import "./orbs-loading.css";

type FixtureData = {
  orb: GetOrbDetails;
  projectName: string;
  operation: GetOperationOutput;
  canViewOperation: boolean;
  sizes: OrbResizeProps["sizes"];
  current: OrbResizeProps["current"];
  boot: OrbResizeProps["boot"];
  liveLimit: OrbResizeProps["liveLimit"];
  rootDiskGiB?: number;
  ifMatch: string;
};

declare global {
  var c41Data: FixtureData;
  var c41Actions: unknown[][];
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

function Fixture({ orb, projectName, operation, canViewOperation, sizes, current, boot, liveLimit, rootDiskGiB, ifMatch }: FixtureData) {
  const [panel, setPanel] = useState<"resize" | "progress">();
  const details = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const target = { project: orb.project_id, orb: orb.id };
  const compact = matchMedia("(width < 48rem)").matches;
  const record = (event: string, input: unknown) => globalThis.c41Actions.push([event, input]);

  const progress: ResizeInProgressState = canViewOperation ? {
    operation,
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
      <OrbDetails target={target} projectName={projectName} state={{ orb }}
        metrics={metricsFor(orb)} backupPolicy={{ workload: orb, enabled: false }}
        onBackToOrbs={() => {}}
        actions={{ more: { allowedActions: ["resize"], onAction: () => {
          opener.current = details.current?.querySelector(".orb-more-trigger") ?? null;
          setPanel("resize");
        } } }} />
      {panel === "resize" && <OrbResize project={target.project} orb={orb} current={current} boot={boot}
        liveLimit={liveLimit} power="running" rootDiskGiB={rootDiskGiB} sizes={sizes} ifMatch={ifMatch}
        returnFocus={opener}
        onCancel={() => setPanel(undefined)}
        onResize={(request, mode) => {
          globalThis.c41Actions.push(["resizeOrb", request, mode]);
          setPanel("progress");
        }} />}
      {panel === "progress" && <ResizeInProgress state={progress} returnFocus={opener} onClose={() => {
        record("close", target);
        setPanel(undefined);
      }} />}
    </main>
  </AppShell>;
}

globalThis.c41Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c41Data} />);
