// Mounts S18 from S8-style Backups row actions with synthetic getBackupPolicy reads.
import { Bell, CircleHelp, Database, EllipsisVertical, LayoutGrid } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  TurnOffBackups, type BackupPolicyState, type DisableBackupsRequest,
} from "../../app/project/orbs/turn-off-backups";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import "./orbs-loading.css";
import "./turn-off-backups.css";

export type BackupRow = {
  orb: { id: string; name: string };
  policy: BackupPolicyState;
  canDisable: boolean;
};

type FixtureData = {
  project: string;
  projectName: string;
  rows: BackupRow[];
  reject?: string;
};

declare global {
  var s18Data: FixtureData;
  var s18Actions: unknown[][];
  var s18SetRows: (rows: BackupRow[]) => void;
}

function policyLabel(policy: BackupPolicyState) {
  if (!policy.enabled) return "Off";
  if (policy.mode === "cron") return `Cron ${policy.cron_expr}`;
  return `Every ${policy.every_n} ${policy.unit}${policy.every_n === 1 ? "" : "s"}`;
}

function Fixture({ project, projectName, rows: initial, reject }: FixtureData) {
  const [rows, setRows] = useState(initial);
  const [openId, setOpenId] = useState<string | null>(null);
  const [selected, setSelected] = useState<BackupRow | null>(null);
  const [failure, setFailure] = useState<{ message: string; requestId?: string }>();
  const opener = useRef<HTMLElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const record = (action: string, input: unknown) => globalThis.s18Actions.push([action, input]);
  const target = rows.find(row => row.orb.id === openId);
  const compact = matchMedia("(width < 48rem)").matches;
  globalThis.s18SetRows = setRows;

  function open(row: BackupRow) {
    record("open", { project, orb: row.orb.id });
    setFailure(undefined);
    setOpenId(row.orb.id);
  }

  function close() {
    if (openId) record("cancel", { project, orb: openId });
    setOpenId(null);
    setFailure(undefined);
  }

  const disable = (request: DisableBackupsRequest) => {
    record("disableBackups", request);
    if (reject) setFailure({ message: reject, requestId: "request-412" });
    else {
      setOpenId(null);
      setFailure(undefined);
    }
  };

  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Storage" items={[
    { id: "volumes", label: "Volumes", href: "#volumes", group: "Storage", icon: <Database size={16} /> },
    { id: "backups", label: "Backups", href: "#backups", group: "Storage", icon: <Database size={16} />, current: "page" },
  ]} flyout={{ service: { label: "Storage", icon: <span className="services-menu-icon" data-service="volumes" /> } }}
    onActivate={(_, event) => event.preventDefault()} />}
    services={!compact && <Button className="t7-shell-control"><LayoutGrid size={14} />Services</Button>}
    project={<Button className="t7-shell-control">{projectName}</Button>}
    search={!compact && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={!compact && <Button className="t7-shell-control" aria-label="Notifications"><Bell size={16} /></Button>}
    help={!compact && <Button className="t7-shell-control" aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <main>
      <section className="route-shell" aria-labelledby="s18-heading">
        <h1 id="s18-heading">Backups</h1>
        <p>Copies of Orb disks on the NAS. They survive a lost node.</p>
        <ul className="s18-backup-rows" role="list" ref={list}>
          {rows.map(row => <li key={row.orb.id}>
            <span className="s18-row-name">{row.orb.name}</span>
            <StatusBadge variant={row.policy.enabled ? "info" : "neutral"}>{policyLabel(row.policy)}</StatusBadge>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button className="s18-row-menu" aria-label={`Actions for ${row.orb.name}`} data-hint="Actions">
                  <EllipsisVertical size={16} aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent aria-label={`Actions for ${row.orb.name}`} align="end" collisionPadding={12}
                onCloseAutoFocus={() => {
                  if (selected) {
                    // The menu returns focus only after its content unmounts, so
                    // resolve the trigger the same way the C39 fixture does.
                    opener.current = list.current?.querySelector<HTMLButtonElement>(
                      `[aria-label="Actions for ${selected.orb.name}"]`,
                    ) ?? null;
                    open(selected);
                    setSelected(null);
                  }
                }}>
                {row.policy.enabled
                  ? <DropdownMenuItem onSelect={() => setSelected(row)}>Turn off backups</DropdownMenuItem>
                  : <DropdownMenuItem onSelect={() => record("enable-intent", { project, orb: row.orb.id })}>
                    Turn on backups
                  </DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          </li>)}
        </ul>
      </section>
      {target && <TurnOffBackups project={project} orb={target.orb} policy={target.policy}
        onDisable={target.canDisable ? disable : undefined} failure={failure}
        returnFocus={opener} onCancel={close} />}
    </main>
  </AppShell>;
}

globalThis.s18Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.s18Data} />);
