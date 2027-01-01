// Mounts S2 from the S1 Create action with a test owner for the createVolume intent.
import { Camera, HardDrive } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import {
  CreateVolume, type AttachChoice, type CreateVolumeDraft, type CreateVolumeFailure,
  type CreateVolumeIntent, type PoolChoice,
} from "../../app/project/volumes/create-volume";
import { VolumesView, type VolumeListRow } from "../../app/project/volumes/volumes-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";

type Ready = Extract<ComponentPropsOfVolumesView, { kind: "ready" }>;
type ComponentPropsOfVolumesView = Parameters<typeof VolumesView>[0]["state"];
type Volume = VolumeListRow & { delete_with_workload: boolean };

declare global {
  var observeCreateVolume: (intent: CreateVolumeIntent) => Promise<200 | 422>;
}

function row(name: string, size: number, percent: number, node: string, pool: string,
  orb?: string, state: Volume["state"] = "ready"): Volume {
  return {
    id: `volume-${name}`, name, size_gib: size,
    used_bytes: Math.round(size * 1024 ** 3 * percent / 100),
    node: { id: node, name: node }, pool: { id: pool, name: pool },
    attachment: orb ? "in_use" : "detached", attached_to: orb ? { id: `orb-${orb}`, name: orb } : null,
    state, snapshot_count: 0, etag: `"revision-${name}"`, delete_with_workload: Boolean(orb),
  };
}

const reference = [
  row("dev-1-root", 20, 62, "forge-1", "nvme-thin", "dev-1"),
  row("dev-1-data", 100, 18, "forge-1", "nvme-thin", "dev-1"),
  row("train-data", 500, 71, "forge-1", "nvme-thin", "train-3"),
  row("db-1-data", 200, 44, "forge-2", "ssd-thin", "db-1", "unknown"),
  row("scratch-old", 50, 5, "hestia", "hdd-thin"),
];

const pools: PoolChoice[] = [
  { pool: { id: "pool-forge-1", name: "nvme-thin", usage: .62, free_disk_gib: 780, state: "healthy" },
    node: { id: "forge-1", name: "forge-1" }, nodeUp: true },
  { pool: { id: "pool-hestia", name: "hdd-thin", usage: .41, free_disk_gib: 2458, state: "healthy" },
    node: { id: "hestia", name: "hestia" }, nodeUp: true },
  { pool: { id: "pool-atlas", name: "nvme-thin", usage: .10, free_disk_gib: 920, state: "healthy" },
    node: { id: "atlas", name: "atlas" }, nodeUp: true },
  { pool: { id: "pool-forge-2", name: "ssd-thin", state: "unknown" },
    node: { id: "forge-2", name: "forge-2" }, nodeUp: false },
];

const orbs: AttachChoice[] = [
  { id: "orb-dev-1", name: "dev-1", node: { id: "forge-1", name: "forge-1" } },
  { id: "orb-train-3", name: "train-3", node: { id: "forge-1", name: "forge-1" } },
  { id: "orb-db-1", name: "db-1", node: { id: "forge-2", name: "forge-2" } },
  { id: "orb-backup-1", name: "backup-1", node: { id: "hestia", name: "hestia" } },
];

function Fixture() {
  const params = new URLSearchParams(location.search);
  const [rows] = useState(reference);
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState<Ready["query"]>({ q: "", attachment: "", node: "", order_by: "name desc", page_size: 25 });
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<CreateVolumeDraft>({
    name: "train-data-2", size_gib: "200", pool_id: "pool-forge-1", attach_to: "orb-train-3",
  });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<CreateVolumeFailure>();
  const canCreate = !params.has("viewer");
  const overCap = params.has("over-cap");

  async function save(intent: CreateVolumeIntent) {
    if (pending || !canCreate) return;
    setPending(true);
    const status = await globalThis.observeCreateVolume(intent);
    setPending(false);
    if (status === 200) {
      setOpen(false);
      return;
    }
    setFailure({
      instruction: "The forge-1 nvme-thin pool is blocked or lacks logical headroom (POOL_FULL). Pick another pool or free space.",
      requestId: "pool-full-422",
    });
  }

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Storage navigation" items={[
      { id: "volumes", label: "Volumes", href: "/project/volumes/", icon: <HardDrive size={16} />, current: "page", group: "Storage" },
      { id: "snapshots", label: "Snapshots", href: "/project/snapshots/", icon: <Camera size={16} />, group: "Storage" },
    ]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>ml</span>}
  >
    <VolumesView projectName="ml" projectId="project-ml"
      state={{
        kind: "ready", result: { items: rows.filter(row => row.name.includes(query.q)), total_size: rows.length },
        query, nodes: [...new Map(rows.map(row => [row.node.id, row.node])).values()],
        pageNumber: 1, offset: 0, selectedIds: selected, hiddenColumns: [],
        canCreate, allowedActions: () => canCreate ? ["edit", "grow", "attach"] : [],
        onQueryChange: setQuery, onSelectionChange: setSelected, onColumnChange: () => {}, onPage: () => {},
      }}
      onAction={action => {
        if (action.kind === "create" && canCreate && !pending) {
          setFailure(undefined);
          setOpen(true);
        }
      }} />
    {open && <CreateVolume projectId="project-ml" projectName="ml" draft={draft} pools={pools} orbs={orbs}
      diskUseAfterGib={1070} diskCapGib={overCap ? 1024 : null} canCreate={canCreate}
      pending={pending} failure={failure} onDraftChange={setDraft} onSubmit={save}
      onClose={() => { if (!pending) setOpen(false); }} />}
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);
