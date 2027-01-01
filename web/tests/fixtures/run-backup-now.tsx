// Mounts S19, S30 and S31 from an S8-style list with a synthetic Backups owner.
import { Archive, ArrowDown, Bell, ChevronRight, CircleHelp, LayoutGrid, RotateCw, Search } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { BackupFailed, BackupProgress, type BackupProgressOperation } from "../../app/project/backups/backup-progress";
import { RunBackupNow, type RunBackupNowIntent } from "../../app/project/backups/run-backup-now";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Select, SelectItem } from "../../components/ui/select";
import { StatusBadge } from "../../components/ui/status-badge";
import type { Ref } from "../../data/contract";
import "../../app/project/backups/restore.css";
import "./orbs-loading.css";
import "./run-backup-now.css";

type Row = {
  orb: Ref;
  destination: Ref | null;
  disks: Ref[];
  schedule?: { label: string; last: string; outcome: string; next: string; kept: string; size: string };
  canRun: boolean;
};
type FixtureData = {
  project: string;
  projectName: string;
  rows: Row[];
  progress?: { operation: BackupProgressOperation | null; canView: boolean; showFailureDrawer?: boolean };
};
type Failure = { message: string; requestId?: string };

declare global {
  var s19Data: FixtureData;
  var s19Runs: RunBackupNowIntent[];
  var s19Reject: (failure: Failure) => void;
  var s19SetPermission: (allowed: boolean) => void;
  var s30UpdateOperation: (operation: BackupProgressOperation) => void;
  var s30Views: string[];
}

function Fixture({ project, projectName, rows, progress }: FixtureData) {
  const [selected, setSelected] = useState<Row | null>(null);
  const [filter, setFilter] = useState("");
  const [policy, setPolicy] = useState("all");
  const [canRun, setCanRun] = useState(true);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<Failure>();
  const [tracking, setTracking] = useState(false);
  const [operation, setOperation] = useState(progress?.operation ?? null);
  const opener = useRef<HTMLButtonElement>(null);
  const visible = rows.filter(row => row.orb.name.includes(filter) &&
    (policy === "all" || !!row.schedule === (policy === "on")));
  const compact = matchMedia("(width < 48rem)").matches;
  const onViewOperation = progress?.canView ? (id: string) => { globalThis.s30Views.push(id); } : undefined;

  globalThis.s19SetPermission = setCanRun;
  globalThis.s19Reject = error => { setPending(false); setFailure(error); };
  globalThis.s30UpdateOperation = setOperation;

  function run(intent: RunBackupNowIntent) {
    globalThis.s19Runs.push(intent);
    setFailure(undefined);
    if (progress) {
      setOperation(progress.operation);
      setTracking(true);
    } else {
      setPending(true);
    }
  }

  function closeTracking() {
    setTracking(false);
    setSelected(null);
  }

  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Backup" items={[
    { id: "backups", label: "Backups", href: "#backups", group: "Backup", icon: <Archive size={16} />, current: "page" },
    { id: "restore", label: "Restore points", href: "#restore", group: "Backup", icon: <RotateCw size={16} /> },
  ]} flyout={{ service: { label: "Backup", icon: <span className="services-menu-icon" data-service="volumes" /> } }}
    onActivate={(_, event) => event.preventDefault()} />}
    services={!compact && <Button className="t7-shell-control"><LayoutGrid size={14} />Services</Button>}
    project={<Button className="t7-shell-control">{projectName}</Button>}
    search={!compact && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={!compact && <Button className="t7-shell-control" aria-label="Notifications"><Bell size={16} /></Button>}
    help={!compact && <Button className="t7-shell-control" aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <main className="route-shell s10 s19-fixture">
      <nav aria-label="Breadcrumb">{projectName.split(" · ")[0]} <ChevronRight size={12} /> Backup
        <ChevronRight size={12} /> Backups</nav>
      <h1><span className="services-menu-icon" data-service="volumes" /> Backups</h1>
      <p className="s10-intro">Copies of Orb disks on the NAS. They survive a lost node.</p>
      <section className="s10-panel" aria-labelledby="s19-orbs">
        <header><h2 id="s19-orbs">Orbs <span>({visible.length})</span></h2></header>
        <div className="s10-tools">
          <div className="s10-search">
            <Search size={14} aria-hidden="true" />
            <Input className="form-field-control" aria-label="Filter by Orb" placeholder="Filter by Orb"
              value={filter} onChange={event => setFilter(event.target.value)} />
          </div>
          <Select aria-label="Policy" value={policy} onValueChange={setPolicy}>
            <SelectItem value="all">Policy</SelectItem><SelectItem value="on">On</SelectItem>
            <SelectItem value="off">Off</SelectItem>
          </Select>
        </div>
        <div className="s19-table">
          <table>
            <thead><tr><th scope="col">Orb <ArrowDown size={12} /></th><th scope="col">Policy</th>
              <th scope="col">Last backup</th><th scope="col">Next</th><th scope="col">Kept</th>
              <th scope="col">Size on NAS</th><th scope="col">Actions</th></tr></thead>
            <tbody>{visible.map(row => <tr key={row.orb.id}>
              <td className="s19-orb-name">{row.orb.name}</td>
              <td><StatusBadge variant={row.schedule ? "info" : "neutral"}>{row.schedule?.label ?? "Off"}</StatusBadge></td>
              <td>{row.schedule ? <><span className="s19-orb-name">{row.schedule.last}</span>
                <small>{row.schedule.outcome}</small></> : "—"}</td>
              <td>{row.schedule?.next ?? "—"}</td>
              <td>{row.schedule?.kept ?? "—"}</td>
              <td>{row.schedule?.size ?? "—"}</td>
              <td>{row.canRun && canRun && <Button aria-label={`Back up now for ${row.orb.name}`}
                onClick={event => {
                  opener.current = event.currentTarget;
                  setFailure(undefined);
                  setSelected(row);
                }}>Back up now</Button>}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <footer><span className="s10-page-size">Rows per page
          <Select aria-label="Rows per page" value="25" onValueChange={() => {}}><SelectItem value="25">25</SelectItem></Select>
        </span></footer>
      </section>
      {selected && tracking && (progress?.showFailureDrawer && operation?.state === "failed"
        ? <BackupFailed orbName={selected.orb.name} operation={{ ...operation, state: operation.state }}
          returnFocus={opener} onClose={closeTracking} onViewOperation={onViewOperation} />
        : <BackupProgress orbName={selected.orb.name} operation={operation}
          returnFocus={opener} onClose={closeTracking} onViewOperation={onViewOperation} />)}
      {selected && !tracking && <RunBackupNow project={project} orb={selected.orb} destination={selected.destination}
        disks={selected.disks} returnFocus={opener} onRun={canRun ? run : undefined}
        pending={pending} failure={failure} onCancel={() => setSelected(null)} />}
    </main>
  </AppShell>;
}

globalThis.s19Runs = [];
globalThis.s30Views = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.s19Data} />);
