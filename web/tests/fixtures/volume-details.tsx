// Test-only S3-style backdrop used by the volume-detach (S13), volume-snapshot
// (S14), detachment-progress (S25), growth-progress (S26), and snapshot-creation
// (S27) fixtures. The production S3 screen uses VolumeDetails in
// web/app/project/volumes/volume-details.tsx.
import { Bell, ChevronDown, CircleHelp, HardDrive, Camera, Info, LayoutGrid } from "lucide-react";
import type { ReactNode } from "react";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import type { Ref } from "../../data/contract";
import "./volume-detach.css";

type Props = {
  projectName: string;
  volume: Ref;
  attachedTo: Ref;
  node: Ref;
  poolName: string;
  detachAction: ReactNode;
  growAction?: ReactNode;
  snapshotAction: ReactNode;
  throughput?: ReactNode;
  className?: string;
  children?: ReactNode;
};

export function VolumeDetailsFixture({ projectName, volume, attachedTo, node, poolName,
  detachAction, growAction = <Button>Grow</Button>, snapshotAction, throughput, className, children }: Props) {
  const details: Record<string, string> = {
    Size: "500 GiB", Used: "355 GiB (71%)", "Attached to": `${attachedTo.name} · vdb`,
    Node: node.name, Pool: poolName, Created: "28 Nov 2026 by Mai",
    "Delete with Orb": "No", Backups: `Through ${attachedTo.name} · off`, ID: "vol-7f2c91",
  };

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Storage navigation" items={[
      { id: "volumes", label: "Volumes", href: "/project/volumes/", icon: <HardDrive size={16} />, current: "page", group: "Storage" },
      { id: "snapshots", label: "Snapshots", href: "/project/snapshots/", icon: <Camera size={16} />, group: "Storage" },
      { id: "overview", label: "Project overview", href: "/project/overview/", icon: <LayoutGrid size={16} />, group: "Project" },
    ]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>{projectName}</span>}
    search={<Input className="form-field-control" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={<StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={<Bell size={16} />} help={<CircleHelp size={16} />}
    account={<Button aria-label="Account">TK</Button>}>
    <main className={className ? `s13-fixture ${className}` : "s13-fixture"}>
      <nav aria-label="Breadcrumb"><span>{projectName}</span> › <span>Volume</span> › <span>Volumes</span> › {volume.name}</nav>
      <header>
        <h1>{volume.name} <StatusBadge variant="success">In use</StatusBadge></h1>
        <div className="s13-fixture-actions">
          {detachAction}
          {growAction}
          {snapshotAction}
          <Button aria-label="More actions">More <ChevronDown size={14} aria-hidden="true" /></Button>
        </div>
      </header>
      <nav className="s13-fixture-tabs" aria-label="Volume views">
        {["Details", "Snapshots", "Observability", "Activity"]
          .map((tab, index) => <span key={tab} aria-current={index === 0 ? "page" : undefined}>{tab}</span>)}
      </nav>
      <div className="s13-fixture-panels">
        <section aria-labelledby="s13-details-heading">
          <h2 id="s13-details-heading">Details</h2>
          <dl>{Object.entries(details).map(([label, value]) =>
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </section>
        <section aria-labelledby="s13-throughput-heading">
          <h2 id="s13-throughput-heading">Disk throughput</h2>
          <p>Last 1 day · MiB/s</p>
          {throughput}
        </section>
      </div>
      <p className="s13-fixture-banner">
        <Info size={14} aria-hidden="true" />
        <span><strong>{volume.name} lives on {node.name}.</strong> It can only attach to Orbs on {node.name}. Moving {attachedTo.name} moves this volume with it.</span>
      </p>
      {children}
    </main>
  </AppShell>;
}
