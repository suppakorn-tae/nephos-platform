// Supplies the S6 snapshot-list backdrop and row actions to storage drawer tests.
import type { ReactNode } from "react";
import {
  ArrowDown, Bell, Camera, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Columns3,
  HardDrive, RefreshCw, RotateCw, Search, ShieldCheck, Trash2,
} from "lucide-react";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { Select, SelectItem } from "../../components/ui/select";
import { StatusBadge } from "../../components/ui/status-badge";
import type { Ref } from "../../data/contract";
import "./snapshot-list.css";

export type SnapshotRow = {
  id: string;
  name: string;
  volume: Ref;
  orb?: string;
  taken?: string;
  by?: string;
  space: string;
  etag?: string;
};

const reference: readonly SnapshotRow[] = [
  { id: "snapshot-upgrade-root", name: "before-upgrade", volume: { id: "volume-dev-1-root", name: "dev-1-root" },
    orb: "dev-1", taken: "Today, 09:02", by: "Tae", space: "1.2 GiB", etag: '"snap-upgrade-root-1"' },
  { id: "snapshot-upgrade-data", name: "before-upgrade", volume: { id: "volume-dev-1-data", name: "dev-1-data" },
    orb: "dev-1", taken: "Today, 09:02", by: "Tae", space: "0.4 GiB", etag: '"snap-upgrade-data-1"' },
  { id: "snapshot-nightly-1217", name: "nightly-1217", volume: { id: "volume-db-1-data", name: "db-1-data" },
    orb: "db-1", taken: "17 Dec, 02:00", by: "Mai", space: "6.1 GiB", etag: '"snap-nightly-1217-1"' },
  { id: "snapshot-clean-install", name: "clean-install", volume: { id: "volume-dev-1-root", name: "dev-1-root" },
    orb: "dev-1", taken: "2 Dec 2026, 10:15", by: "Tae", space: "3.8 GiB", etag: '"snap-clean-install-1"' },
];
const alternate: readonly SnapshotRow[] = [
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

export function SnapshotListFixture({ useAlternate, projectName = "ml", actions, children }: {
  useAlternate: boolean;
  projectName?: string;
  actions: Partial<Record<typeof rowActions[number]["id"], (row: SnapshotRow, opener: HTMLButtonElement) => void>>;
  children: ReactNode;
}) {
  const rows = useAlternate ? alternate : reference;
  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Storage navigation" flyout={{
      service: { label: "Volume", icon: <span className="services-menu-icon" data-service="volumes" /> },
      footerGroup: "Settings",
    }} items={[
      { id: "volumes", label: "Volumes", href: "/project/volumes/", icon: <HardDrive size={16} />, group: "Storage" },
      { id: "snapshots", label: "Snapshots", href: "/project/snapshots/", icon: <Camera size={16} />, current: "page", group: "Storage" },
      { id: "settings", label: "Project settings", href: "/project/settings/", icon: <ShieldCheck size={16} />, group: "Settings" },
    ]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span className="s6-project">
      <span className="project-initial" aria-hidden="true">{projectName[0].toUpperCase()}</span>
      <strong>{projectName}</strong>
      {projectName === "ml" && <span>Model training</span>}
      <ChevronDown size={14} aria-hidden="true" />
    </span>}
    search={<div className="s6-shell-search">
      <Search size={14} aria-hidden="true" />
      <Input className="form-field-control" aria-label="Search resources, services and docs"
        placeholder="Search resources, services and docs" readOnly />
      <kbd aria-hidden="true">/</kbd>
    </div>}
    cluster={<StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={<Bell size={16} />} help={<CircleHelp size={16} />}
    account={<Button aria-label="Account">TK</Button>}>
    <main className="s6-fixture">
      <nav aria-label="Breadcrumb"><span>{projectName}</span> › <span>Volume</span> › <span aria-current="page">Snapshots</span></nav>
      <header>
        <h1><span className="services-menu-icon" data-service="volumes" aria-hidden="true" />Snapshots</h1>
        <p>Point-in-time copies kept on the same pool. Fast, but lost if the node’s disks are lost.</p>
      </header>
      <section className="s6-panel" aria-labelledby="s6-snapshots-heading">
        <header>
          <h2 id="s6-snapshots-heading">Snapshots <span>({rows.length})</span></h2>
          <Button className="s6-plain" aria-label="Refresh snapshots" aria-disabled><RefreshCw size={14} aria-hidden="true" /></Button>
        </header>
        <div className="s6-filters">
          <div className="s6-search">
            <Search size={14} aria-hidden="true" />
            <Input className="form-field-control" aria-label="Filter snapshots" placeholder="Filter snapshots" readOnly />
          </div>
          <Select aria-label="Filter by volume" value="volume" onValueChange={() => {}}>
            <SelectItem value="volume">Volume</SelectItem>
          </Select>
          <Button className="s6-plain s6-columns" aria-label="Columns" aria-disabled><Columns3 size={14} aria-hidden="true" /></Button>
        </div>
        <div className="s6-scroll" role="region" aria-label="Snapshot results" tabIndex={0}>
          <table aria-labelledby="s6-snapshots-heading">
            <thead><tr>
              <th scope="col"><Checkbox aria-label="Select all snapshots" disabled /></th>
              <th scope="col">Name <ArrowDown size={12} aria-hidden="true" /></th>
              <th scope="col">Volume</th>
              <th scope="col">Orb</th>
              <th scope="col">Taken</th>
              <th scope="col">By</th>
              <th scope="col" className="s6-space">Space used</th>
              <th scope="col"><span className="sr-only">Actions</span></th>
            </tr></thead>
            <tbody>{rows.map(row => <tr key={row.id}>
              <td><Checkbox aria-label={`Select ${row.name} on ${row.volume.name}`} /></td>
              <th scope="row">{row.name}</th>
              <td className="s6-resource">{row.volume.name}</td>
              <td className="s6-resource">{row.orb ?? "—"}</td>
              <td>{row.taken ?? "—"}</td>
              <td>{row.by ?? "—"}</td>
              <td className="s6-space">{row.space}</td>
              <td><div className="s6-actions">{rowActions.map(({ id, label, icon: Icon }) =>
                <Button key={id} className="s6-plain" data-action={id}
                  aria-disabled={!actions[id]} aria-label={`${label} ${row.name}`}
                  onClick={event => actions[id]?.(row, event.currentTarget)}>
                  <Icon size={14} aria-hidden="true" />{label}
                </Button>)}</div></td>
            </tr>)}</tbody>
          </table>
        </div>
        <footer className="s6-pagination">
          <div><Label htmlFor="s6-page-size">Rows per page</Label>
            <Select id="s6-page-size" value="25" onValueChange={() => {}}>
              <SelectItem value="25">25</SelectItem>
            </Select>
          </div>
          <div role="group" aria-label="Snapshot pages">
            <span>1–{rows.length} of {rows.length}</span>
            <Button className="s6-plain" aria-label="Previous page" aria-disabled><ChevronLeft size={14} aria-hidden="true" /></Button>
            <span aria-current="page" aria-label="Page 1">1</span>
            <Button className="s6-plain" aria-label="Next page" aria-disabled><ChevronRight size={14} aria-hidden="true" /></Button>
          </div>
        </footer>
      </section>
      {children}
    </main>
  </AppShell>;
}
