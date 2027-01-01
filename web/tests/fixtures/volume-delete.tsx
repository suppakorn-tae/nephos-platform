// Mounts S12 over the S1 volumes list and records the owner's callbacks.
import { Bell, Camera, CircleHelp, HardDrive, LayoutGrid } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { VolumeDelete, type DeleteVolumeRequest, type VolumeDeleteFailure } from "../../app/project/volumes/volume-delete";
import { VolumesView, type VolumeListRow } from "../../app/project/volumes/volumes-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";

type View = ComponentProps<typeof VolumesView>;
type Ready = Extract<View["state"], { kind: "ready" }>;
type Review = { projectId: string; volumeId: string; ifMatch: string };
type Data = {
  projectId: string;
  projectName: string;
  rows: VolumeListRow[];
  canWrite: boolean;
  /** The owner's view of whether the signed-in member may delete volumes. */
  canDelete: boolean;
  /** Open the review already waiting on the 202 response. */
  pending?: boolean;
  /** Rejected deletion result the owner shows inside the review. */
  reject?: VolumeDeleteFailure;
};

declare global {
  var vdFixture: Data;
  var vdEvents: unknown[];
  var vdIntents: DeleteVolumeRequest[];
}

function Fixture() {
  const data = globalThis.vdFixture;
  const { projectId, projectName } = data;
  const [review, setReview] = useState<Review>();
  const [failure, setFailure] = useState<VolumeDeleteFailure>();
  const [pending, setPending] = useState(false);
  const query: Ready["query"] = { q: "", attachment: "", node: "", order_by: "name", page_size: 25 };
  const nodes = [...new Map(data.rows.map(row => [row.node.id, row.node])).values()];
  const ready: Ready = {
    kind: "ready",
    result: { items: data.rows, total_size: data.rows.length, next_page_token: null },
    query, nodes, offset: 0, pageNumber: 1, previousPageToken: undefined,
    selectedIds: [], hiddenColumns: [], canCreate: data.canWrite,
    allowedActions: () => data.canWrite ? ["edit", "grow", "attach", "deleteVolume"] : [],
    onQueryChange: next => globalThis.vdEvents.push(next),
    onPage: token => globalThis.vdEvents.push({ kind: "page", token }),
    onSelectionChange: () => {},
    onColumnChange: () => {},
  };
  const volume = review && data.rows.find(row => row.id === review.volumeId);

  const onAction: View["onAction"] = action => {
    globalThis.vdEvents.push(action);
    if (action.kind === "reviewDelete") {
      setReview({ projectId: action.projectId, volumeId: action.volumeId, ifMatch: action.ifMatch });
      setFailure(undefined);
      setPending(Boolean(data.pending));
    }
  };

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Storage navigation" items={[
      { id: "volumes", label: "Volumes", href: "/project/volumes/", icon: <HardDrive size={16} />, group: "Storage", current: "page" },
      { id: "snapshots", label: "Snapshots", href: "/project/snapshots/", icon: <Camera size={16} />, group: "Storage" },
      { id: "overview", label: "Project overview", href: "/project/overview/", icon: <LayoutGrid size={16} />, group: "Project" },
    ]} onActivate={(_, event) => event.preventDefault()} />}
    project={<Button>{projectName}</Button>}
    search={<Input className="form-field-control" aria-label="Search console" placeholder="Search resources, services and docs" readOnly />}
    cluster={<span>1 node down</span>}
    notifications={<Button aria-label="Notifications"><Bell size={16} /></Button>}
    help={<Button aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<Button aria-label="Account">TK</Button>}>
    <VolumesView projectId={projectId} projectName={projectName} state={ready} onAction={onAction} />
    {review && volume && <VolumeDelete projectId={projectId} volume={volume} canDelete={data.canDelete}
      pending={pending} failure={failure}
      onDelete={request => {
        globalThis.vdIntents.push(request);
        if (data.reject) setFailure(data.reject);
        else setReview(undefined);
      }}
      onCancel={() => { setReview(undefined); setFailure(undefined); }} />}
  </AppShell>;
}

globalThis.vdEvents = [];
globalThis.vdIntents = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
