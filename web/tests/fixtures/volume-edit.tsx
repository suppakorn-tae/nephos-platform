// Mounts S11 through the S1 row action with a test owner for scoped reads and updates.
import { Camera, HardDrive } from "lucide-react";
import { useEffect, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { VolumeEdit, type UpdateVolumeIntent, type VolumeEditFailure } from "../../app/project/volumes/volume-edit";
import { VolumesView, type VolumeListRow } from "../../app/project/volumes/volumes-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";

type Ready = Extract<ComponentProps<typeof VolumesView>["state"], { kind: "ready" }>;
type Volume = VolumeListRow & { delete_with_workload: boolean };

declare global {
  var observeVolumeUpdate: (intent: UpdateVolumeIntent) => Promise<200 | 412>;
  var observeVolumeRefresh: (scope: { projectId: string; volumeId: string }) => void;
}

function row(name: string, size: number, percent: number, node: string, pool: string,
  orb?: string, snapshots = 0, state: Volume["state"] = "ready"): Volume {
  return {
    id: `volume-${name}`, name, size_gib: size,
    used_bytes: Math.round(size * 1024 ** 3 * percent / 100),
    node: { id: node, name: node }, pool: { id: pool, name: pool },
    attachment: orb ? "in_use" : "detached", attached_to: orb ? { id: orb, name: orb } : null,
    state, snapshot_count: snapshots, etag: `"revision-${name}"`, delete_with_workload: Boolean(orb),
  };
}

const reference = [
  row("dev-1-root", 20, 62, "forge-1", "nvme-thin", "dev-1", 2),
  row("dev-1-data", 100, 18, "forge-1", "nvme-thin", "dev-1", 1),
  row("train-data", 500, 71, "forge-1", "nvme-thin", "train-3"),
  row("db-1-data", 200, 44, "forge-2", "ssd-thin", "db-1", 1, "unknown"),
  row("scratch-old", 50, 5, "hestia", "hdd-thin"),
];
const alternate = [row("archive-data", 384, 12, "recovery-node", "archive", "rescue-orb")];

function Fixture() {
  const params = new URLSearchParams(location.search);
  const useAlternate = params.has("alternate");
  const projectId = useAlternate ? "project-rescue" : "project-ml";
  const projectName = useAlternate ? "Rescue engineering" : "ml";
  const [rows, setRows] = useState(useAlternate ? alternate : reference);
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState<Ready["query"]>({ q: "", attachment: "", node: "", order_by: "name desc", page_size: 25 });
  const [volumeId, setVolumeId] = useState<string>();
  const [draft, setDraft] = useState<UpdateVolumeIntent["patch"]>({});
  const [canEdit, setCanEdit] = useState(!params.has("viewer"));
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<VolumeEditFailure>();
  const volume = rows.find(row => row.id === volumeId);

  useEffect(() => {
    const revoke = () => setCanEdit(false);
    window.addEventListener("revoke-volume-edit", revoke);
    return () => window.removeEventListener("revoke-volume-edit", revoke);
  }, []);

  async function save(intent: UpdateVolumeIntent) {
    if (pending || !canEdit) return;
    setPending(true);
    const status = await globalThis.observeVolumeUpdate(intent);
    setPending(false);
    if (status === 200) {
      setRows(current => current.map(row => row.id === intent.volumeId ? { ...row, ...intent.patch } : row));
      setVolumeId(undefined);
      return;
    }
    setFailure({
      kind: "stale", instruction: "This volume changed. Refresh and review the current volume before saving again.",
      requestId: "volume-update-412",
      onRefreshAndReview: scope => {
        globalThis.observeVolumeRefresh(scope);
        setRows(current => current.map(row => row.id === scope.volumeId
          ? { ...row, size_gib: 512, etag: '"revision-refreshed"' } : row));
        setFailure(undefined);
      },
    });
  }

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Storage navigation" items={[
      { id: "volumes", label: "Volumes", href: "/project/volumes/", icon: <HardDrive size={16} />, current: "page", group: "Storage" },
      { id: "snapshots", label: "Snapshots", href: "/project/snapshots/", icon: <Camera size={16} />, group: "Storage" },
    ]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>{projectName}</span>}
  >
    <VolumesView projectName={projectName} projectId={projectId}
      state={{
        kind: "ready", result: { items: rows.filter(row => row.name.includes(query.q)), total_size: rows.length },
        query, nodes: [...new Map(rows.map(row => [row.node.id, row.node])).values()],
        pageNumber: 1, offset: 0, selectedIds: selected, hiddenColumns: [],
        canCreate: canEdit, allowedActions: () => canEdit ? ["edit", "grow", "attach"] : [],
        onQueryChange: setQuery, onSelectionChange: setSelected, onColumnChange: () => {}, onPage: () => {},
      }}
      onAction={action => {
        if (action.kind !== "edit" || !canEdit || pending) return;
        setDraft({});
        setFailure(undefined);
        setVolumeId(action.volumeId);
      }} />
    {volume && <VolumeEdit projectId={projectId} volume={volume} draft={draft} canEdit={canEdit}
      pending={pending} failure={failure} onDraftChange={setDraft} onSubmit={save} onClose={() => setVolumeId(undefined)} />}
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
