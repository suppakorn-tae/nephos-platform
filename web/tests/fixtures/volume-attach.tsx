// Mounts S4 from the volume list's real Attach action using a synthetic feature owner.
import { Bell, Camera, CircleHelp, HardDrive } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { VolumeAttach, type VolumeAttachProps } from "../../app/project/volumes/volume-attach";
import { VolumesView, type VolumeListRow } from "../../app/project/volumes/volumes-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";

type Ready = Extract<ComponentProps<typeof VolumesView>["state"], { kind: "ready" }>;
type FixtureData = Pick<VolumeAttachProps, "projectId" | "candidates" | "workloadId" | "ifMatch" | "idempotencyKey"> & {
  projectName: string;
  rows: VolumeListRow[];
  currentVolume: VolumeAttachProps["volume"];
  canAttach: boolean;
  outcome?: "stale" | "pending" | "rejected";
  refreshed?: Pick<VolumeAttachProps, "ifMatch" | "idempotencyKey" | "candidates">;
};

declare global {
  var s4Data: FixtureData;
  var s4Events: unknown[];
}

function Fixture({ projectId, projectName, rows, currentVolume, canAttach, outcome, refreshed, ...initial }: FixtureData) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<Ready["query"]>({ q: "", attachment: "", node: "", order_by: "name", page_size: 25 });
  const [workloadId, setWorkloadId] = useState(initial.workloadId);
  const [stale, setStale] = useState(false);
  const [rejected, setRejected] = useState(false);
  const [pending, setPending] = useState(false);
  const [review, setReview] = useState(initial);
  const record = (kind: string, input: unknown) => globalThis.s4Events.push({ kind, input });

  const visible = rows.filter(row =>
    (!query.attachment || row.attachment === query.attachment)
    && (!query.node || row.node.id === query.node)
    && [row.name, row.attached_to?.name].some(name => name?.includes(query.q)));

  return <AppShell menuPlacement="rail" project={<span>{projectName}</span>}
    menu={<NavRail label="Storage navigation" items={[
      { id: "volumes", label: "Volumes", href: "/project/volumes/", icon: <HardDrive size={16} />, current: "page", group: "Storage" },
      { id: "snapshots", label: "Snapshots", href: "/project/snapshots/", icon: <Camera size={16} />, group: "Storage" },
    ]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    search={<Input className="form-field-control" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={<StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={<Bell size={16} />} help={<CircleHelp size={16} />}
    account={<Button aria-label="Account">TK</Button>}>
    <VolumesView projectId={projectId} projectName={projectName} state={{
      kind: "ready", result: { items: visible, total_size: visible.length },
      query, nodes: [...new Map(rows.map(row => [row.node.id, row.node])).values()],
      pageNumber: 1, offset: 0, selectedIds: [], hiddenColumns: [], canCreate: canAttach,
      allowedActions: row => row.attachment === "detached" ? ["attach"] : [],
      onQueryChange: setQuery, onPage: () => {}, onSelectionChange: () => {}, onColumnChange: () => {},
    }} onAction={action => {
      if (action.kind === "attach" && action.volumeId === currentVolume.id) {
        record("getVolume", action.volumeId);
        setOpen(true);
      }
    }} />
    {open && <VolumeAttach projectId={projectId} volume={currentVolume} {...review} workloadId={workloadId}
      pending={pending} onWorkloadChange={setWorkloadId}
      failure={rejected
        ? { kind: "rejected", instruction: "This attachment was rejected. Review the candidate Orbs and try again." }
        : stale ? {
          kind: "stale", instruction: "The volume changed. Refresh its details and review the attachment before trying again.",
          onRefresh: () => {
            record("getVolume", currentVolume.id);
            if (refreshed) {
              setReview({ ...refreshed, workloadId });
              setStale(false);
            }
          },
        } : undefined}
      onAttach={canAttach ? intent => {
        record("attachVolume", intent);
        if (outcome === "stale" && review.ifMatch === initial.ifMatch) setStale(true);
        else if (outcome === "pending") setPending(true);
        else if (outcome === "rejected") setRejected(true);
        else setOpen(false);
      } : undefined}
      onCopyCommand={command => record("copy", command)}
      onClose={() => setOpen(false)} />}
  </AppShell>;
}

globalThis.s4Events = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.s4Data} />);
