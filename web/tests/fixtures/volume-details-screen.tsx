// Mounts S3 from the S1 Details entry action with a test owner for getVolume and the action intents.
import { Bell, Camera, CircleHelp, HardDrive, LayoutGrid } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import {
  VolumeDetails, type VolumeBackupPolicy, type VolumeDetailsActions, type VolumeDetailsProps,
  type VolumeRead, type VolumeTab, type VolumeThroughputRead,
} from "../../app/project/volumes/volume-details";
import { VolumesView, type VolumeListRow } from "../../app/project/volumes/volumes-view";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import type { Problem } from "../../data/contract";

type View = ComponentProps<typeof VolumesView>;
type Ready = Extract<View["state"], { kind: "ready" }>;

export type FixtureData = {
  projectId: string;
  projectName: string;
  volume: VolumeRead;
  backupPolicy?: VolumeBackupPolicy | null;
  throughput?: VolumeThroughputRead;
  role: "member" | "viewer";
  read?: "forbidden" | "failed";
};

declare global {
  var s3Data: FixtureData;
  var s3Events: unknown[];
}

const problems = {
  forbidden: { type: "about:blank", title: "Forbidden", status: 403, code: "PERMISSION_DENIED",
    request_id: "s3-forbidden-1" } satisfies Problem,
  failed: { type: "about:blank", title: "Internal server error", status: 500, code: "INTERNAL",
    request_id: "s3-failed-1" } satisfies Problem,
};

function Fixture() {
  const data = globalThis.s3Data;
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<VolumeTab>("Details");
  const member = data.role === "member";
  const scope = { project: data.projectId, volume: data.volume.id };
  const record = (event: unknown) => globalThis.s3Events.push(event);

  const row: VolumeListRow = {
    id: data.volume.id, name: data.volume.name, kind: data.volume.kind,
    attachment: data.volume.attachment, state: data.volume.state,
    size_gib: data.volume.size_gib, used_bytes: data.volume.used_bytes,
    attached_to: data.volume.attached_to, node: data.volume.node, pool: data.volume.pool,
    etag: data.volume.etag,
  };
  const ready: Ready = {
    kind: "ready",
    result: { items: [row], total_size: 1, next_page_token: null },
    query: { q: "", attachment: "", node: "", order_by: "name", page_size: 25 },
    nodes: [data.volume.node], offset: 0, pageNumber: 1,
    selectedIds: [], hiddenColumns: [], canCreate: member,
    allowedActions: () => member ? ["edit", "grow"] : [],
    onQueryChange: () => {}, onPage: () => {}, onSelectionChange: () => {}, onColumnChange: () => {},
  };
  const onAction: View["onAction"] = action => {
    record(action);
    if (action.kind === "details") {
      record({ kind: "getVolume", project: data.projectId, volume: action.volumeId });
      setOpen(true);
    }
  };

  const selectTab = (next: VolumeTab) => {
    record({ kind: "tab", tab: next, ...scope });
    setTab(next);
  };
  const actions: VolumeDetailsActions = data.read ? {} : {
    tabs: {
      Details: () => selectTab("Details"), Snapshots: () => selectTab("Snapshots"),
      Observability: () => selectTab("Observability"), Activity: () => selectTab("Activity"),
    },
    detach: member ? () => record({ kind: "reviewDetach", ...scope }) : undefined,
    grow: member ? () => record({ kind: "grow", ...scope }) : undefined,
    // createSnapshot is deferred to v0.5.0, so the owner supplies no takeSnapshot handler.
    edit: member ? () => record({ kind: "edit", ...scope }) : undefined,
    openOrb: (_scope, orb) => record({ kind: "openOrb", ...scope, orbId: orb.id }),
  };
  const views: VolumeDetailsProps["views"] = {
    Snapshots: <section className="volume-details-panel"><h2>Snapshots</h2>
      <p className="volume-details-note">No snapshots yet.</p></section>,
    Observability: <section className="volume-details-panel"><h2>Observability</h2>
      <p className="volume-details-note">The metrics read is deferred to v0.6.0.</p></section>,
    Activity: <section className="volume-details-panel"><h2>Activity</h2>
      <p className="volume-details-note">No volume events recorded.</p></section>,
  };
  const state: VolumeDetailsProps["state"] = data.read === "forbidden"
    ? { problem: problems.forbidden }
    : data.read === "failed" ? { problem: problems.failed }
    : { volume: data.volume, backupPolicy: data.backupPolicy, throughput: data.throughput };

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Storage navigation" items={[
      { id: "volumes", label: "Volumes", href: "/project/volumes/", icon: <HardDrive size={16} />, current: "page", group: "Storage" },
      { id: "snapshots", label: "Snapshots", href: "/project/snapshots/", icon: <Camera size={16} />, group: "Storage" },
      { id: "overview", label: "Project overview", href: "/project/overview/", icon: <LayoutGrid size={16} />, group: "Project" },
    ]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>{data.projectName}</span>}
    search={<Input className="form-field-control" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={<StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={<Bell size={16} />} help={<CircleHelp size={16} />}
    account={<Button aria-label="Account">TK</Button>}>
    {open ? <main>
      <VolumeDetails target={scope} projectName={data.projectName} tab={tab} state={state}
        actions={actions} views={views}
        onBackToVolumes={back => {
          record({ kind: "backToVolumes", ...back });
          setOpen(false);
          setTab("Details");
        }} />
    </main> : <VolumesView projectName={data.projectName} projectId={data.projectId}
      state={ready} onAction={onAction} />}
  </AppShell>;
}

globalThis.s3Events = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
