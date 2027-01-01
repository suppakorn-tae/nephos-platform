// Takes C23 through synthetic acceptance and mounts C43 over Orb Details.
import { Bell, CircleHelp, Layers, LayoutGrid, Server } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { OrbDetails, type GetOrbDetails, type OrbDetailsProps } from "../../app/project/orbs/orb-details";
import type { TakeOrbSnapshotRequest } from "../../app/project/orbs/orb-snapshots";
import { SnapshotProgress, type SnapshotProgressState } from "../../app/project/orbs/snapshot-progress";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import type { GetOperationInput, GetOperationOutput } from "../../data/contract";
import "./orbs-loading.css";

type FixtureData = {
  orb: GetOrbDetails;
  projectName: string;
  idempotencyKey: string;
  accepted: GetOperationOutput;
  canViewOperation: boolean;
  resume?: boolean;
};

declare global {
  var c43Data: FixtureData;
  var c43Actions: (TakeOrbSnapshotRequest | GetOperationInput)[];
}

function metricsFor(orb: GetOrbDetails): OrbDetailsProps["metrics"] {
  const start = "2026-12-17T18:00:00Z";
  const end = "2026-12-18T18:00:00Z";
  const read = (base: number, range: number) => ({
    start, end, result: { metric: { unit: "%" }, alignment_period_s: 720, series: [{
      resource: orb, labels: {},
      points: Array.from({ length: 121 }, (_, index) =>
        [Date.parse(start) + index * 720_000, base + range * Math.sin(index * .18) + 2 * Math.cos(index * 2.53)]),
    }] },
  });
  return { cpu: read(28, 11), memory: read(67, 4) };
}

function Fixture({ orb, projectName, idempotencyKey, accepted, canViewOperation, resume = false }: FixtureData) {
  const [snapshots, setSnapshots] = useState(false);
  const [review, setReview] = useState(false);
  const [progressOpen, setProgressOpen] = useState(resume);
  const [volumeCount, setVolumeCount] = useState(orb.volumes.length);
  const opener = useRef<HTMLElement>(null);
  const target = { project: orb.project_id, orb: orb.id };
  const narrow = matchMedia("(width < 48rem)").matches;
  const progress: SnapshotProgressState = canViewOperation ? {
    operation: accepted, nodeName: orb.home_node.name, volumeCount,
    onViewOperation: input => globalThis.c43Actions.push(input),
  } : {};

  return <AppShell menuPlacement="rail" menu={!narrow && <NavRail label="Compute"
    onActivate={(_, event) => event.preventDefault()} items={[
      { id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <Server size={16} />, current: "page" },
      { id: "images", label: "Images", href: "#images", group: "Compute", icon: <Layers size={16} /> },
    ]} />}
    services={!narrow && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{projectName}</Button>}
    search={!narrow && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!narrow && <StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={!narrow && <Bell size={16} />} help={!narrow && <CircleHelp size={16} />}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <main>
      <OrbDetails target={target} projectName={projectName} state={{ orb }}
        metrics={metricsFor(orb)} backupPolicy={{ workload: orb, enabled: false }}
        onBackToOrbs={() => {}}
        actions={{ tabs: { Snapshots: () => {
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          setSnapshots(true);
        } } }}
        snapshots={snapshots ? {
          target, page: { items: [], total_size: 0 }, pageSize: 25, pageNumber: 1, offset: 0,
          onBackToDetails: () => setSnapshots(false),
          review: {
            open: review, idempotencyKey, onOpenChange: setReview,
            onTake: request => {
              globalThis.c43Actions.push(request);
              setVolumeCount(request.body.volume_ids?.length ?? orb.volumes.length);
              setReview(false);
              setSnapshots(false);
              setProgressOpen(true);
            },
          },
        } : undefined} />
      {progressOpen && <SnapshotProgress state={progress} returnFocus={opener} onClose={() => setProgressOpen(false)} />}
    </main>
  </AppShell>;
}

globalThis.c43Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.c43Data} />);
