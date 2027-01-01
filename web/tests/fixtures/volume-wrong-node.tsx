// Mounts S17 from the Volumes Attach action with a test-only attach owner.
import { Camera, HardDrive } from "lucide-react";
import { useEffect, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { VolumeWrongNode, type ChooseAnotherOrbIntent } from "../../app/project/volumes/volume-wrong-node";
import { VolumesView, type VolumeListRow } from "../../app/project/volumes/volumes-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Input } from "../../components/ui/input";

type Ready = Extract<ComponentProps<typeof VolumesView>["state"], { kind: "ready" }>;

declare global {
  var s17Choices: ChooseAnotherOrbIntent[];
}

function row(name: string, size: number, percent: number, node: string, pool: string,
  orb?: string, state: VolumeListRow["state"] = "ready"): VolumeListRow {
  return {
    id: `volume-${name}`, name, size_gib: size, state,
    used_bytes: Math.round(size * 1024 ** 3 * percent / 100),
    node: { id: `node-${node}`, name: node }, pool: { id: `pool-${pool}`, name: pool },
    attachment: orb ? "in_use" : "detached",
    attached_to: orb ? { id: `orb-${orb}`, name: orb } : null,
  };
}

const reference = [
  row("dev-1-root", 20, 62, "forge-1", "nvme-thin", "dev-1"),
  row("dev-1-data", 100, 18, "forge-1", "nvme-thin", "dev-1"),
  row("train-data", 500, 71, "forge-1", "nvme-thin", "train-3"),
  row("db-1-data", 200, 44, "forge-2", "ssd-thin", "db-1", "unknown"),
  row("scratch-old", 50, 5, "hestia", "hdd-thin"),
];
const alternate = [row("archive-data", 384, 12, "recovery-node", "archive")];

function Fixture() {
  const params = new URLSearchParams(location.search);
  const useAlternate = params.has("alternate");
  const projectId = useAlternate ? "project-rescue" : "project-ml";
  const projectName = useAlternate ? "Rescue engineering" : "ml";
  const rows = useAlternate ? alternate : reference;
  const [canAttach, setCanAttach] = useState(!params.has("viewer"));
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState<Ready["query"]>({ q: "", attachment: "", node: "", order_by: "name desc", page_size: 25 });
  const [volumeId, setVolumeId] = useState<string>();
  const [requiredNode, setRequiredNode] = useState<string>();
  const volume = rows.find(row => row.id === volumeId);
  const orb = {
    id: useAlternate ? "orb-builder" : "orb-dev-1",
    name: useAlternate ? "builder" : "dev-1",
    home_node: {
      id: params.has("same-node") ? "node-recovery-node" : useAlternate ? "node-build" : "node-forge-1",
      name: useAlternate ? "build-node" : "forge-1",
    },
  };

  useEffect(() => {
    const revoke = () => setCanAttach(false);
    window.addEventListener("revoke-volume-attach", revoke);
    return () => window.removeEventListener("revoke-volume-attach", revoke);
  }, []);

  function chooseAnotherOrb(scope: ChooseAnotherOrbIntent) {
    globalThis.s17Choices.push(scope);
    setRequiredNode(rows.find(row => row.id === scope.volumeId)?.node.name);
    setVolumeId(undefined);
  }

  const visible = rows.filter(row => row.name.includes(query.q));

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Storage navigation" items={[
      { id: "volumes", label: "Volumes", href: "/project/volumes/", icon: <HardDrive size={16} />, current: "page", group: "Storage" },
      { id: "snapshots", label: "Snapshots", href: "/project/snapshots/", icon: <Camera size={16} />, group: "Storage" },
    ]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>{projectName}</span>}
    search={<Input className="form-field-control" aria-label="Search console" placeholder="Search resources, services and docs" />}
  >
    <VolumesView projectName={projectName} projectId={projectId}
      state={{
        kind: "ready", result: { items: visible, total_size: visible.length },
        query, nodes: [...new Map(rows.map(row => [row.node.id, row.node])).values()],
        pageNumber: 1, offset: 0, selectedIds: selected, hiddenColumns: [],
        canCreate: canAttach, allowedActions: () => canAttach ? ["edit", "grow", "attach"] : [],
        onQueryChange: setQuery, onSelectionChange: setSelected, onColumnChange: () => {}, onPage: () => {},
      }}
      onAction={action => {
        if (action.kind !== "attach" || !canAttach) return;
        setRequiredNode(undefined);
        setVolumeId(action.volumeId);
      }} />
    {requiredNode && <p role="status">Choose an Orb on {requiredNode}</p>}
    {volume && <VolumeWrongNode projectId={projectId} volume={volume} orb={orb}
      onClose={() => setVolumeId(undefined)}
      onChooseAnotherOrb={canAttach ? chooseAnotherOrb : undefined} />}
  </AppShell>;
}

globalThis.s17Choices = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
