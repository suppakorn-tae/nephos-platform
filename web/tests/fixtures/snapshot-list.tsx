// Supplies the S6 snapshot-list backdrop and row actions to storage drawer tests.
import { useState, type ReactNode } from "react";
import {
  Bell, Camera, ChevronDown, CircleHelp, HardDrive, Search, ShieldCheck,
} from "lucide-react";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { SnapshotsView, type SnapshotActions, type SnapshotRow, type SnapshotsViewProps } from "../../app/project/volumes/snapshots-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import "./snapshot-list.css";

export type { SnapshotRow };

const reference: readonly SnapshotRow[] = [
  { id: "snapshot-upgrade-root", name: "before-upgrade", volume: { id: "volume-dev-1-root", name: "dev-1-root" },
    volumeHref: "/project/volumes/#volume-dev-1-root",
    workload: { id: "orb-dev-1", name: "dev-1" },
    workloadHref: "/project/orbs/#orb-dev-1", created_at: "2026-12-18T09:02:00Z",
    takenLabel: "Today, 09:02", created_by: { id: "user-Tae", name: "Tae" },
    space_used_bytes: Math.round(1.2 * 2 ** 30), state: "ready", etag: '"snap-upgrade-root-1"' },
  { id: "snapshot-upgrade-data", name: "before-upgrade", volume: { id: "volume-dev-1-data", name: "dev-1-data" },
    volumeHref: "/project/volumes/#volume-dev-1-data",
    workload: { id: "orb-dev-1", name: "dev-1" },
    workloadHref: "/project/orbs/#orb-dev-1", created_at: "2026-12-18T09:02:00Z",
    takenLabel: "Today, 09:02", created_by: { id: "user-Tae", name: "Tae" },
    space_used_bytes: Math.round(0.4 * 2 ** 30), state: "ready", etag: '"snap-upgrade-data-1"' },
  { id: "snapshot-nightly-1217", name: "nightly-1217", volume: { id: "volume-db-1-data", name: "db-1-data" },
    volumeHref: "/project/volumes/#volume-db-1-data",
    workload: { id: "orb-db-1", name: "db-1" },
    workloadHref: "/project/orbs/#orb-db-1", created_at: "2026-12-17T02:00:00Z",
    takenLabel: "17 Dec, 02:00", created_by: { id: "user-Mai", name: "Mai" },
    space_used_bytes: Math.round(6.1 * 2 ** 30), state: "ready", etag: '"snap-nightly-1217-1"' },
  { id: "snapshot-clean-install", name: "clean-install", volume: { id: "volume-dev-1-root", name: "dev-1-root" },
    volumeHref: "/project/volumes/#volume-dev-1-root",
    workload: { id: "orb-dev-1", name: "dev-1" },
    workloadHref: "/project/orbs/#orb-dev-1", created_at: "2026-12-02T10:15:00Z",
    takenLabel: "2 Dec 2026, 10:15", created_by: { id: "user-Tae", name: "Tae" },
    space_used_bytes: Math.round(3.8 * 2 ** 30), state: "ready", etag: '"snap-clean-install-1"' },
];
const alternate: readonly SnapshotRow[] = [
  { id: "snapshot-weekly-1209", name: "weekly-1209", volume: { id: "volume-train-data", name: "train-data" },
    volumeHref: "/project/volumes/#volume-train-data",
    workload: { id: "orb-train-3", name: "train-3" },
    workloadHref: "/project/orbs/#orb-train-3", created_at: "2026-12-09T03:00:00Z",
    takenLabel: "9 Dec, 03:00", created_by: { id: "user-Mai", name: "Mai" },
    space_used_bytes: Math.round(12.4 * 2 ** 30), state: "ready", etag: '"snap-weekly-1209-1"' },
  { id: "snapshot-pre-restore", name: "pre-restore", volume: { id: "volume-archive-data", name: "archive-data" },
    volumeHref: "/project/volumes/#volume-archive-data",
    created_at: "2026-12-05T22:40:00Z",
    takenLabel: "5 Dec, 22:40", created_by: { id: "user-Tae", name: "Tae" },
    space_used_bytes: Math.round(88 * 2 ** 30), state: "ready", etag: '"snap-pre-restore-1"' },
];

export function SnapshotListFixture({ useAlternate, projectName = "ml", actions, children, enterFromRail = false,
  viewProps, selection }: {
  useAlternate: boolean;
  projectName?: string;
  actions: SnapshotActions | SnapshotsViewProps["actionsForRow"];
  children?: ReactNode;
  enterFromRail?: boolean;
  viewProps?: Partial<Pick<SnapshotsViewProps, "query" | "sort" | "onRefresh" | "error">>;
  /** Owner-supplied row selection; without it the list renders its checkboxes disabled. */
  selection?: SnapshotsViewProps["selection"];
}) {
  const [entered, setEntered] = useState(!enterFromRail);
  const source = useAlternate ? alternate : reference;
  const term = viewProps?.query?.value.trim().toLowerCase() ?? "";
  const rows = source.filter(row => row.name.toLowerCase().includes(term) || row.volume.name.toLowerCase().includes(term));
  const order = viewProps?.sort?.order;
  if (order) rows.sort((left, right) => order === "ascending"
    ? left.name.localeCompare(right.name) : right.name.localeCompare(left.name));
  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Storage navigation" flyout={{
      service: { label: "Volume", icon: <span className="services-menu-icon" data-service="volumes" /> },
      footerGroup: "Settings",
    }} items={[
      { id: "volumes", label: "Volumes", href: "/project/volumes/", icon: <HardDrive size={16} />, group: "Storage" },
      { id: "snapshots", label: "Snapshots", href: "/project/snapshots/", icon: <Camera size={16} />, current: entered ? "page" : undefined, group: "Storage" },
      { id: "settings", label: "Project settings", href: "/project/settings/", icon: <ShieldCheck size={16} />, group: "Settings" },
    ]} onActivate={(item, event) => {
      event.preventDefault();
      if (item.id === "snapshots") setEntered(true);
    }} />}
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
    <main>
      {entered && <SnapshotsView projectName={projectName} page={{ items: rows, total_size: rows.length }}
        pagination={{ size: 25, number: 1, offset: 0 }}
        actionsForRow={typeof actions === "function" ? actions : () => actions}
        {...viewProps} selection={selection} />}
      {children}
    </main>
  </AppShell>;
}
