// Mounts S13 from the S3 volume details actions with a test owner for the detachVolume intent.
import { Bell, Camera, ChevronDown, CircleHelp, HardDrive, Info, LayoutGrid } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { VolumeDetach, type VolumeDetachProps } from "../../app/project/volumes/volume-detach";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import "./volume-detach.css";

type FixtureData = Omit<VolumeDetachProps, "returnFocus" | "onDetach" | "onCancel" | "pending" | "failure"> & {
  projectName: string;
  canDetach: boolean;
  pending?: boolean;
  /** The owner review copy when the write is rejected, such as a stale If-Match. */
  reject?: string;
};

declare global {
  var s13Data: FixtureData;
  var s13Actions: unknown[][];
}

function Fixture({ projectName, canDetach, pending, reject, ...detach }: FixtureData) {
  const { project, volume, attachedTo, node } = detach;
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string>();
  const opener = useRef<HTMLElement>(null);
  const record = (action: string, input: unknown) => globalThis.s13Actions.push([action, input]);

  const details: Record<string, string> = {
    Size: "500 GiB", Used: "355 GiB (71%)", "Attached to": `${attachedTo.name} · vdb`,
    Node: node.name, Pool: "nvme-thin", Created: "28 Nov 2026 by Mai",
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
    <main className="s13-fixture">
      <nav aria-label="Breadcrumb">{projectName} › Volume › Volumes › {volume.name}</nav>
      <header>
        <h1>{volume.name} <StatusBadge variant="success">In use</StatusBadge></h1>
        <div className="s13-fixture-actions">
          <Button onClick={event => {
            opener.current = event.currentTarget;
            record("open", { project, volume: volume.id });
            setOpen(true);
          }}>Detach</Button>
          <Button>Grow</Button>
          <Button><Camera size={14} aria-hidden="true" />Take snapshot</Button>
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
        </section>
      </div>
      <p className="s13-fixture-banner">
        <Info size={14} aria-hidden="true" />
        <span>{volume.name} lives on {node.name}. It can only attach to Orbs on {node.name}. Moving {attachedTo.name} moves this volume with it.</span>
      </p>
      {open && <VolumeDetach {...detach} pending={pending} returnFocus={opener} failure={failure}
        onDetach={canDetach ? request => {
          record("detachVolume", request);
          if (reject) setFailure(reject);
          else setOpen(false);
        } : undefined}
        onCancel={target => {
          record("cancel", target);
          setOpen(false);
          setFailure(undefined);
        }} />}
    </main>
  </AppShell>;
}

globalThis.s13Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.s13Data} />);
