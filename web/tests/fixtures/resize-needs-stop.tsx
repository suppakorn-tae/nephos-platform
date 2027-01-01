// Drives C26 into C42 with an observed resize refusal and a local Orb Details callback.
import { Bell, CircleHelp, Layers, LayoutGrid, Server } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbDetails, type GetOrbDetails, type OrbDetailsProps } from "../../app/project/orbs/orb-details";
import { OrbResize, type OrbResizeProps } from "../../app/project/orbs/orb-resize";
import { ResizeNeedsStop, type ResizeNeedsStopProps } from "../../app/project/orbs/resize-needs-stop";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import type { Problem } from "../../data/contract";
import "./orbs-loading.css";

type FixtureData = {
  orb: GetOrbDetails;
  projectName: string;
  problem: Problem;
  canOpenOrbDetails: boolean;
  sizes: OrbResizeProps["sizes"];
  boot: OrbResizeProps["boot"];
  liveLimit: OrbResizeProps["liveLimit"];
  rootDiskGiB?: number;
};

declare global {
  var c42Data: FixtureData;
  var c42Actions: unknown[][];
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

function Fixture({ orb, projectName, problem, canOpenOrbDetails, sizes, boot, liveLimit, rootDiskGiB }: FixtureData) {
  const [reviewing, setReviewing] = useState(false);
  const [requested, setRequested] = useState<ResizeNeedsStopProps["requested"]>();
  const details = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const target = { project: orb.project_id, orb: orb.id };
  const compact = matchMedia("(width < 48rem)").matches;
  const record = (event: string, input: unknown) => globalThis.c42Actions.push([event, input]);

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
          setReviewing(true);
        } } }} />
      {reviewing && <OrbResize project={target.project} orb={orb} current={orb} boot={boot}
        liveLimit={liveLimit} power="running" rootDiskGiB={rootDiskGiB} sizes={sizes} ifMatch={orb.etag}
        returnFocus={opener}
        onCancel={() => setReviewing(false)}
        onResize={(request, mode) => {
          globalThis.c42Actions.push(["reviewResize", request, mode]);
          if (mode !== "stop_required" || problem.status !== 422 || problem.code !== "RESIZE_NEEDS_STOP") return;
          const choice = request.body.size;
          const capacity = "size_id" in choice ? sizes.find(size => size.id === choice.size_id) : choice;
          setReviewing(false);
          setRequested(capacity);
        }} />}
      {requested && <ResizeNeedsStop orb={orb} requested={requested} returnFocus={opener}
        onClose={() => setRequested(undefined)}
        onOpenOrbDetails={canOpenOrbDetails ? input => {
          record("getOrb", input);
          setRequested(undefined);
        } : undefined} />}
    </main>
  </AppShell>;
}

globalThis.c42Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c42Data} />);
