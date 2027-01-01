// Mounts S15 from the S6 snapshot row Delete action with a test-only owner.
// The S6 snapshots list has no production component yet, so the fixture stands in for it.
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowDown, Bell, Camera, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Columns3,
  HardDrive, LayoutGrid, RefreshCw, RotateCw, Trash2,
} from "lucide-react";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Select, SelectItem } from "../../components/ui/select";
import { StatusBadge } from "../../components/ui/status-badge";
import type { Ref } from "../../data/contract";
import {
  VolumeSnapshotDelete, type DeleteSnapshotRequest, type VolumeSnapshotDeleteProps,
} from "../../app/project/volumes/volume-snapshot";
import "./volume-snapshot.css";
import "./volume-snapshot-delete.css";

type Row = {
  id: string;
  name: string;
  volume: Ref;
  orb?: string;
  taken?: string;
  by?: string;
  space: string;
  etag?: string;
};

const reference: readonly Row[] = [
  { id: "snapshot-upgrade-root", name: "before-upgrade", volume: { id: "volume-dev-1-root", name: "dev-1-root" },
    orb: "dev-1", taken: "Today, 09:02", by: "Tae", space: "1.2 GiB", etag: '"snap-upgrade-root-1"' },
  { id: "snapshot-upgrade-data", name: "before-upgrade", volume: { id: "volume-dev-1-data", name: "dev-1-data" },
    space: "0.4 GiB", etag: '"snap-upgrade-data-1"' },
  { id: "snapshot-nightly-1217", name: "nightly-1217", volume: { id: "volume-db-1-data", name: "db-1-data" },
    orb: "db-1", taken: "17 Dec, 02:00", by: "Mai", space: "6.1 GiB", etag: '"snap-nightly-1217-1"' },
  { id: "snapshot-clean-install", name: "clean-install", volume: { id: "volume-dev-1-root", name: "dev-1-root" },
    taken: "2 Dec 2026, 10:15", space: "3.8 GiB", etag: '"snap-clean-install-1"' },
];
const alternate: readonly Row[] = [
  { id: "snapshot-weekly-1209", name: "weekly-1209", volume: { id: "volume-train-data", name: "train-data" },
    orb: "train-3", taken: "9 Dec, 03:00", by: "Mai", space: "12.4 GiB", etag: '"snap-weekly-1209-1"' },
  { id: "snapshot-pre-restore", name: "pre-restore", volume: { id: "volume-archive-data", name: "archive-data" },
    taken: "5 Dec, 22:40", by: "Tae", space: "88 GiB", etag: '"snap-pre-restore-1"' },
];

const rowActions = [
  { id: "rollback", label: "Roll back", icon: RotateCw },
  { id: "create-volume", label: "Create volume", icon: HardDrive },
  { id: "delete", label: "Delete", icon: Trash2 },
] as const;

declare global {
  var s15Intents: DeleteSnapshotRequest[];
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const rows = params.has("alternate") ? alternate : reference;
  const canDelete = !params.has("viewer");
  const [target, setTarget] = useState<Row | undefined>();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<VolumeSnapshotDeleteProps["failure"]>();
  const opener = useRef<HTMLElement | null>(null);

  function submit(request: DeleteSnapshotRequest) {
    globalThis.s15Intents.push(request);
    if (params.has("fail")) {
      setPending(true);
      setFailure({
        message: "This snapshot is still referenced by an open restore point.",
        requestId: "snapshot-409",
      });
    }
  }

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Storage navigation" items={[
      { id: "volumes", label: "Volumes", href: "/project/volumes/", icon: <HardDrive size={16} />, group: "Storage" },
      { id: "snapshots", label: "Snapshots", href: "/project/snapshots/", icon: <Camera size={16} />, current: "page", group: "Storage" },
      { id: "overview", label: "Project overview", href: "/project/overview/", icon: <LayoutGrid size={16} />, group: "Project" },
    ]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>ml</span>}
    search={<Input className="form-field-control" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={<StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={<Bell size={16} />} help={<CircleHelp size={16} />}
    account={<Button aria-label="Account">TK</Button>}>
    <main className="s15-fixture">
      <nav aria-label="Breadcrumb"><span>ml</span> › <span>Volume</span> › <span aria-current="page">Snapshots</span></nav>
      <header>
        <h1><span className="services-menu-icon" data-service="volumes" aria-hidden="true" />Snapshots</h1>
        <p>Point-in-time copies kept on the same pool. Fast, but lost if the node’s disks are lost.</p>
      </header>
      <section className="s15-panel" aria-labelledby="s15-snapshots-heading">
        <header>
          <h2 id="s15-snapshots-heading">Snapshots <span>({rows.length})</span></h2>
          <Button className="s15-plain" aria-label="Refresh snapshots" aria-disabled><RefreshCw size={14} aria-hidden="true" /></Button>
        </header>
        <div className="s15-filters">
          <Input aria-label="Filter snapshots" placeholder="Filter snapshots" readOnly />
          <Select aria-label="Filter by volume" value="volume" onValueChange={() => {}}>
            <SelectItem value="volume">Volume</SelectItem>
          </Select>
          <Button className="s15-plain s15-columns" aria-label="Columns" aria-disabled><Columns3 size={14} aria-hidden="true" /></Button>
        </div>
        <div className="s15-scroll" role="region" aria-label="Snapshot results" tabIndex={0}>
          <table aria-labelledby="s15-snapshots-heading">
            <thead><tr>
              <th scope="col">Name <ArrowDown size={12} aria-hidden="true" /></th>
              <th scope="col">Volume</th>
              <th scope="col">Orb</th>
              <th scope="col">Taken</th>
              <th scope="col">By</th>
              <th scope="col" className="s15-space">Space used</th>
              <th scope="col"><span className="sr-only">Actions</span></th>
            </tr></thead>
            <tbody>{rows.map(row => <tr key={row.id}>
              <th scope="row">{row.name}</th>
              <td>{row.volume.name}</td>
              <td>{row.orb ?? "—"}</td>
              <td>{row.taken ?? "—"}</td>
              <td>{row.by ?? "—"}</td>
              <td className="s15-space">{row.space}</td>
              <td><div className="s15-actions">{rowActions.map(({ id, label, icon: Icon }) =>
                <Button key={id} className="s15-plain" data-action={id}
                  aria-disabled={id !== "delete"} aria-label={id === "delete" ? `Delete ${row.name}` : `${label} ${row.name}`}
                  onClick={id === "delete" ? event => {
                    opener.current = event.currentTarget;
                    setPending(false);
                    setFailure(undefined);
                    setTarget(row);
                  } : undefined}>
                  <Icon size={14} aria-hidden="true" />{label}
                </Button>)}</div></td>
            </tr>)}</tbody>
          </table>
        </div>
        <footer className="s15-pagination">
          <div><label htmlFor="s15-page-size">Rows per page</label>
            <Select id="s15-page-size" value="25" onValueChange={() => {}}>
              <SelectItem value="25">25</SelectItem>
            </Select>
          </div>
          <div role="group" aria-label="Snapshot pages">
            <span>1–{rows.length} of {rows.length}</span>
            <Button className="s15-plain" aria-label="Previous page" aria-disabled><ChevronLeft size={14} aria-hidden="true" /></Button>
            <span aria-current="page" aria-label="Page 1">1</span>
            <Button className="s15-plain" aria-label="Next page" aria-disabled><ChevronRight size={14} aria-hidden="true" /></Button>
          </div>
        </footer>
      </section>
      {target && <VolumeSnapshotDelete project="project-ml" canDelete={canDelete} pending={pending}
        failure={failure} returnFocus={opener}
        snapshot={{ id: target.id, name: target.name, volume: target.volume, state: "ready" }}
        etag={params.has("stale") ? undefined : target.etag}
        onCancel={() => { setTarget(undefined); setPending(false); }}
        onDelete={submit} />}
    </main>
  </AppShell>;
}

globalThis.s15Intents = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
