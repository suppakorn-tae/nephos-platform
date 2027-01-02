// U34-S8 test owner for the Backup navigation entry and scoped policy responses.
import { Archive, Bell, CircleHelp, LayoutGrid, RotateCw } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "../../app/account/services-menu.css";
import { BackupPoliciesView, type BackupPoliciesViewProps, type BackupPolicyRow } from "../../app/project/backups/backup-policies-view";
import { TurnOffBackups, type BackupPolicyState } from "../../app/project/orbs/turn-off-backups";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import "./orbs-loading.css";

type View = BackupPoliciesViewProps;
type Ready = Extract<View["state"], { kind: "ready" }>;
type FixtureData = {
  projectId: string;
  projectName: string;
  rows: BackupPolicyRow[];
  now: string;
  canWrite: boolean;
  pageSize: number;
  selection?: string;
  failRead?: boolean;
  denied?: boolean;
};

declare global {
  var s8Data: FixtureData;
  var s8Events: unknown[];
}

function Fixture() {
  const { projectId, projectName, now, canWrite, pageSize, selection, failRead, denied, rows } = globalThis.s8Data;
  const [open, setOpen] = useState(location.hash === "#backups");
  const [query, setQuery] = useState<Ready["query"]>({ q: "", policy: "", order_by: "orb desc", page_size: pageSize });
  const [hiddenColumns, setHiddenColumns] = useState<Ready["hiddenColumns"]>([]);
  const [offset, setOffset] = useState(0);
  const [selectedOrbId, setSelectedOrbId] = useState(selection);
  const [failedRead, setFailedRead] = useState(failRead);
  const [policy, setPolicy] = useState<BackupPolicyState>();
  const [conflict, setConflict] = useState(false);
  const policyRevision = useRef(1);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const entry = useRef<HTMLElement | null>(null);
  const compact = matchMedia("(width < 48rem)").matches;
  const record = (event: unknown) => globalThis.s8Events.push(event);
  const filtered = rows.filter(row => row.workload.name.includes(query.q)
    && (!query.policy || row.enabled === (query.policy === "enabled")));
  // The fixture preserves response order to catch accidental local sorting in S8.
  if (query.order_by === "orb") filtered.reverse();
  const end = offset + query.page_size;
  const changeQuery: Ready["onQueryChange"] = next => {
    record({ kind: "query", query: next });
    setQuery(next);
    setOffset(0);
  };
  const ready: Ready = {
    kind: "ready", query, now, offset, pageNumber: offset / query.page_size + 1, hiddenColumns, selectedOrbId,
    result: { items: filtered.slice(offset, end), total_size: filtered.length, next_page_token: end < filtered.length ? `cursor:${end}` : null },
    previousPageToken: offset > 0 ? `cursor:${offset - query.page_size}` : undefined,
    allowedActions: row => row.enabled
      ? ["openOrb", "restorePoints", "openBackup", ...(canWrite ? ["editSchedule", "runNow", "reviewDisable"] as const : [])]
      : canWrite ? ["openOrb", "turnOn"] : ["openOrb"],
    onQueryChange: changeQuery,
    onPage: token => { record({ kind: "page", token }); setOffset(Number(token.split(":")[1])); },
    onColumnChange: (column, visible) => setHiddenColumns(current => visible
      ? current.filter(value => value !== column) : [...current, column]),
  };

  useLayoutEffect(() => {
    if (open) heading.current?.focus();
    else if (entry.current?.isConnected) entry.current.focus();
    else document.querySelector<HTMLElement>('[aria-label="Open Backups"]')?.focus();
  }, [open]);

  function enter() {
    entry.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    history.replaceState(null, "", "#backups");
    setOpen(true);
  }
  const onAction: View["onAction"] = action => {
    record(action);
    if (action.kind === "exit") {
      history.replaceState(null, "", location.pathname);
      setOpen(false);
    }
    if (action.kind === "refresh") setFailedRead(false);
    if (action.kind === "openOrb") setSelectedOrbId(action.orbId);
    if (action.kind === "reviewDisable") {
      const row = rows.find(row => row.workload.id === action.orbId);
      if (!row?.enabled || !canWrite) return;
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setConflict(false);
      record({ kind: "getBackupPolicy", projectId, orbId: action.orbId });
      setPolicy({
        ...row, etag: `"policy-${policyRevision.current}"`, destination_id: null, enabled_by: null, size_bytes: row.size_bytes ?? 0,
        last_backup: row.last_backup ? { ...row.last_backup, finished_at: row.last_backup.finished_at ?? null,
          error: row.last_backup.error ?? null } : null,
      });
    }
  };

  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Backup" items={[
    { id: "backups", label: "Backups", href: "#backups", icon: <Archive size={16} />, group: "Backup", current: open ? "page" : undefined },
    { id: "restores", label: "Restore points", href: "#restore", icon: <RotateCw size={16} />, group: "Backup" },
  ]} flyout={{ service: { label: "Backup", icon: <span className="services-menu-icon" data-service="backups" /> } }}
    onActivate={(item, event) => { event.preventDefault(); if (item.id === "backups") enter(); }} />}
    services={!compact && <Button className="t7-shell-control"><LayoutGrid size={14} />Services</Button>}
    project={<Button className="t7-shell-control">{projectName}</Button>}
    search={!compact && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={!compact && <Button className="t7-shell-control" aria-label="Notifications"><Bell size={16} /></Button>}
    help={!compact && <Button className="t7-shell-control" aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    {open ? <BackupPoliciesView projectId={projectId} projectName={projectName} headingRef={heading}
      onAction={onAction} state={denied
        ? { kind: "denied", instruction: "Ask a project owner to restore access." }
        : failedRead
          ? { kind: "error", instruction: "Try reading this project’s policies again.", requestId: "s8-read" }
          : ready} />
      : <main className="route-shell"><h1>Project overview</h1>
        <Button aria-label="Open Backups" onClick={enter}>Backups</Button></main>}
    {policy && <TurnOffBackups project={projectId} orb={policy.workload} policy={policy} returnFocus={opener}
      failure={conflict ? { message: "The policy changed. Reopen this review to read the current policy.", requestId: "s8-412" } : undefined}
      onCancel={() => setPolicy(undefined)} onDisable={request => {
        record({ kind: "disableBackups", ...request });
        policyRevision.current += 1;
        setConflict(true);
      }} />}
  </AppShell>;
}

globalThis.s8Events = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
