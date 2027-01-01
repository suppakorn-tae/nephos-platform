// Mounts A21 inside shared dashboard chrome with typed, in-memory action handoffs.
import { Archive, LayoutGrid, Server, Settings } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { AddDestination, type DestinationDraft, type DestinationProbe } from "../../app/admin/backups/add-destination";
import { BackupFolderFull } from "../../app/admin/backups/backup-folder-full";
import { BackupsView, type BackupAction, type BackupDestination, type DestinationInput,
  type SystemBackupPolicy } from "../../app/admin/backups/backups-view";
import { DatabaseCopy, type DatabaseCopyOperation } from "../../app/admin/backups/database-copy";
import { EditSchedule, draftForPolicy, type ScheduleDraft, type ScheduleFailure } from "../../app/admin/backups/edit-schedule";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Close, Content, Portal, Root, Title } from "../../components/ui/dialog";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";

type Data = Omit<ComponentProps<typeof BackupsView>, "onAction">;

declare global {
  var a21Actions: BackupAction[];
  var a70ViewedOperations: string[];
  var a71ManagedDestinations: number;
  var a78Actions: { operation: "testBackupDestination" | "createBackupDestination"; candidate: DestinationInput }[];
  var a79Actions: ({ operation: "setSystemBackupPolicy"; policy: SystemBackupPolicy; ifMatch?: string }
    | { operation: "getSystemBackupPolicy" })[];
}

const runningCopy: DatabaseCopyOperation = {
  id: "0193e0a4-4fae-76ec-8b57-1e895523b0a4",
  state: "running",
  steps: [
    { seq: 1, name: "Check destination", state: "done" },
    { seq: 2, name: "Create a consistent database copy", state: "running" },
    { seq: 3, name: "Write the backup file", state: "pending" },
    { seq: 4, name: "Record the run", state: "pending" },
  ],
};
const failedCopy: DatabaseCopyOperation = {
  id: "0193e0a4-4fae-76ec-8b57-1e895523b0a5",
  state: "failed",
  error: { type: "about:blank", title: "Copy failed", status: 409, code: "FAILED_PRECONDITION",
    request_id: "fixture-copy-request" },
  steps: [{ seq: 1, name: "Check Recovery drive", state: "failed", error: "Recovery drive is unavailable." }],
};

const giB = 1024 ** 3;
const emptyDraft: DestinationDraft = {
  name: "", kind: "nfs4", external: false, server: "", exportPath: "", share: "", username: "", password: "",
  hostId: "", filesystemUuid: "", mountPath: "", expectedIdentity: "",
};
const connectedDraft: DestinationDraft = {
  ...emptyDraft, name: "Offsite NAS", server: "nas-backup.local", exportPath: "/volume1/nephos", external: true,
};
const connectedProbe: DestinationProbe = {
  state: "connected", candidate: { name: "Offsite NAS", kind: "nfs4", source: "nas-backup.local:/volume1/nephos", external: true },
  mountIdentity: "offsite-mount", verifiedNodes: 3, availableBytes: Math.round(1.8 * 1024 * giB),
};
const nas: BackupDestination = {
  id: "nas", revision: 3, etag: '"nas-3"', name: "Home NAS", kind: "nfs4",
  source: "nas.local:/nephos", external: true, mount_identity: "nas-mount",
  available_bytes: 0, totalBytes: 2048 * giB, status: "full",
};
const usb: BackupDestination = {
  id: "usb", revision: 2, etag: '"usb-2"', name: "Recovery drive", kind: "usb",
  source: "USB-02", sourceLabel: "forge-1 / USB-02", executor_id: "forge-1",
  external: true, mount_identity: "usb-mount", available_bytes: 296 * giB, totalBytes: 512 * giB,
  status: "available",
};

const ready: Data = {
  destinations: [nas, usb],
  systemBackup: {
    ifMatch: '"policy-1"',
    policy: { destination_id: usb.id, revision: usb.revision, public_recipient: "fixture-public-recipient",
      cron_expr: "0 3 * * 0", keep_last: 7 },
    scheduleLabel: "Weekly on Sunday at 03:00 UTC",
    nextRun: { at: "2026-12-27T03:00:00Z", label: "27 Dec 2026, 03:00 UTC" },
    recoveryKeyLabel: "Home lab · Public key",
  },
  runs: [
    { id: "run-1", kind: "workload", what: "web-1", destination_id: nas.id, state: "failed",
      started_at: "2026-12-21T13:51:00Z", startedLabel: "Today, 13:51", size_bytes: null },
    { id: "run-2", kind: "db_copy", what: "Nephos database", destination_id: nas.id, state: "succeeded",
      started_at: "2026-12-21T04:00:00Z", startedLabel: "Today, 04:00", size_bytes: 18 * 1024 ** 2 },
    { id: "run-3", kind: "workload", what: "db-1", destination_id: nas.id, state: "succeeded",
      started_at: "2026-12-21T03:12:00Z", startedLabel: "Today, 03:12", size_bytes: Math.round(5.4 * giB) },
    { id: "run-4", kind: "system", what: "System backup", destination_id: usb.id, state: "succeeded",
      started_at: "2026-12-20T03:00:00Z", startedLabel: "20 Dec, 03:00", size_bytes: 36 * 1024 ** 2 },
  ],
  settings: { backups: { bandwidth_bps: 1e9 }, etag: '"settings-4"' },
  canManage: true,
};
const alternate: Data = {
  destinations: [{ id: "vault", name: "Offsite vault", kind: "smb3", source: "vault.local/archive",
    external: true, revision: 1, mount_identity: "vault-mount", etag: '"vault-1"', available_bytes: null }],
  systemBackup: null,
  runs: [],
  settings: { backups: { bandwidth_bps: 250e6 } },
  canManage: false,
};

type FolderFull = Pick<ComponentProps<typeof BackupFolderFull>, "run" | "destination">;
const fullRun: FolderFull = {
  run: { ...ready.runs[0], project: { id: "project-ml", name: "ml" } },
  destination: nas,
};
const vault = { ...nas, id: "vault", name: "Offsite vault", available_bytes: 128 * giB, totalBytes: 512 * giB };
const changedRun = { ...ready.runs[0], what: "ci-worker", destination_id: vault.id,
  started_at: "2026-12-21T09:07:00Z", project: { id: "project-course", name: "course-sen201" } };
const changedHistory: Data = { ...ready, destinations: [vault, usb], runs: [changedRun, ...ready.runs.slice(1)] };

const previews: Partial<Record<BackupAction["kind"], string>> = {
  removeDestination: "Review destination removal",
  viewRun: "Backup run details",
};
const customScheduleCron = "0 6,18 * * 1-5";

function Fixture() {
  const path = "/admin/backups/";
  const open = location.pathname === path;
  const query = new URLSearchParams(location.search);
  const folderState = query.get("folder-full");
  const changed = folderState === "changed" || folderState === "unmeasured";
  const allowed = folderState !== "restricted";
  const data = query.has("alternate") ? alternate : changed ? changedHistory
    : allowed ? ready : { ...ready, canManage: false, runs: [] };
  const folderFailure = changed ? {
    run: changedRun,
    destination: folderState === "unmeasured" ? { ...vault, totalBytes: undefined } : vault,
  } : fullRun;
  const [showFolderFull, setShowFolderFull] = useState(false);
  const copyState = query.get("database-copy");
  const [showCopy, setShowCopy] = useState(false);
  const destinationState = query.get("add-destination");
  const [showDestination, setShowDestination] = useState(false);
  const [draft, setDraft] = useState(emptyDraft);
  const [probe, setProbe] = useState<DestinationProbe>();
  const [saveError, setSaveError] = useState<string>();
  const scheduleState = query.get("edit-schedule");
  const scheduleConflict = query.get("schedule-conflict") === "1";
  const scheduleSaveError = query.get("schedule-save-error") === "1";
  const [showSchedule, setShowSchedule] = useState(false);
  const [schedulePolicy, setSchedulePolicy] = useState<SystemBackupPolicy>();
  const [scheduleDraft, setScheduleDraft] = useState<ScheduleDraft>();
  const [scheduleFailure, setScheduleFailure] = useState<ScheduleFailure>();
  const copy = copyState === "failed" ? failedCopy : copyState === "pending" ? null : runningCopy;
  const [preview, setPreview] = useState("");
  const opener = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const heading = document.querySelector("main h1");
    if (heading instanceof HTMLElement) {
      heading.tabIndex = -1;
      heading.focus();
    }
  }, [open]);

  function onAction(action: BackupAction) {
    globalThis.a21Actions.push(action);
    if (action.kind === "addDestination") {
      setDraft(destinationState === "connected" ? connectedDraft : emptyDraft);
      setProbe(destinationState === "connected" ? connectedProbe : undefined);
      setSaveError(undefined);
      setShowDestination(true);
      return;
    }
    if (action.kind === "editSchedule" && action.body) {
      const cron = scheduleState === "off" ? null
        : scheduleState === "custom" ? customScheduleCron : action.body.cron_expr;
      setSchedulePolicy({ ...action.body, cron_expr: cron });
      setScheduleDraft(draftForPolicy({ ...action.body, cron_expr: cron }));
      setScheduleFailure(undefined);
      setShowSchedule(true);
      return;
    }
    if (folderState && allowed && action.kind === "viewRun" && action.runId === data.runs[0]?.id) {
      setShowFolderFull(true);
      return;
    }
    if (action.kind === "copyDatabaseNow" && copyState) {
      setShowCopy(true);
    }
    const title = previews[action.kind];
    if (title) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setPreview(title);
    }
  }

  return <AppShell menuPlacement="rail" menu={<NavRail label="Administration navigation" items={[
    { id: "overview", label: "Overview", href: "/admin/overview/", icon: <LayoutGrid />, group: "Cluster" },
    { id: "nodes", label: "Nodes", href: "/admin/nodes/", icon: <Server />, group: "Cluster" },
    { id: "backups", label: "Backups", href: path, icon: <Archive />, group: "Administration",
      current: open ? "page" : undefined },
  ]} onActivate={() => {}} />}
    project={<span><Settings size={14} /> Administration</span>}
    search={<Input aria-label="Search console" className="form-field-control" placeholder="Search resources, services and docs" />}
    cluster={<StatusBadge variant="warning">1 node down</StatusBadge>}>
    {open ? <BackupsView {...data} onAction={onAction} /> : <main className="route-shell"><h1>Cluster overview</h1></main>}
    {showDestination && <AddDestination draft={draft} probe={probe} saveError={saveError}
      onClose={() => setShowDestination(false)}
      onDraftChange={next => {
        setDraft(next);
        setProbe(undefined);
        setSaveError(undefined);
      }}
      onTestConnection={candidate => {
        globalThis.a78Actions.push({ operation: "testBackupDestination", candidate });
        setSaveError(undefined);
        if (destinationState === "pending") setProbe({ state: "pending", candidate });
        else if (candidate.source.startsWith("offline.example:")) {
          setProbe({ state: "failed", candidate, error: "The server is unreachable. Check the server and try again." });
        } else {
          setProbe({ state: "connected", candidate, mountIdentity: "verified-mount", verifiedNodes: 1,
            availableBytes: 64 * giB });
        }
      }}
      onCreateDestination={candidate => {
        globalThis.a78Actions.push({ operation: "createBackupDestination", candidate });
        setSaveError("The mount identity changed. Test the connection again.");
        setProbe(undefined);
      }} />}
    {showSchedule && schedulePolicy && scheduleDraft && <EditSchedule policy={schedulePolicy}
      ifMatch='"policy-1"' destinationName="Recovery drive" draft={scheduleDraft} failure={scheduleFailure}
      onClose={() => setShowSchedule(false)}
      onDraftChange={next => {
        setScheduleDraft(next);
        setScheduleFailure(undefined);
      }}
      onSaveSchedule={(policy, ifMatch) => {
        globalThis.a79Actions.push({ operation: "setSystemBackupPolicy", policy, ifMatch });
        if (scheduleSaveError) {
          setScheduleFailure({ message: "The destination changed. Review the schedule and save again.",
            conflict: false });
        } else if (scheduleConflict) {
          setScheduleFailure({ message: "The policy changed since this drawer opened. Reload and review the "
            + "current schedule before saving again.", conflict: true });
        } else {
          setShowSchedule(false);
        }
      }}
      onReloadPolicy={() => {
        globalThis.a79Actions.push({ operation: "getSystemBackupPolicy" });
        setScheduleFailure(undefined);
        if (schedulePolicy) setScheduleDraft(draftForPolicy(schedulePolicy));
      }} />}
    {showFolderFull && <BackupFolderFull {...folderFailure} onClose={() => setShowFolderFull(false)}
      onManageDestinations={() => {
        globalThis.a71ManagedDestinations++;
        setShowFolderFull(false);
        const heading = document.getElementById("a21-destinations");
        if (heading) {
          heading.tabIndex = -1;
          heading.focus();
        }
      }} />}
    {showCopy && <DatabaseCopy operation={copy} onClose={() => setShowCopy(false)}
      onViewOperation={query.has("no-operation-access") ? undefined : id => {
        globalThis.a70ViewedOperations.push(id);
        setShowCopy(false);
      }} />}
    <Root open={!!preview} onOpenChange={isOpen => { if (!isOpen) setPreview(""); }}>
      <Portal>
        <Content className="a21-fixture-dialog" aria-describedby={undefined} onCloseAutoFocus={event => {
          event.preventDefault();
          opener.current?.focus();
        }}>
          <Title>{preview}</Title>
          <Close asChild><Button>Cancel</Button></Close>
        </Content>
      </Portal>
    </Root>
  </AppShell>;
}

globalThis.a21Actions = [];
globalThis.a70ViewedOperations = [];
globalThis.a71ManagedDestinations = 0;
globalThis.a78Actions = [];
globalThis.a79Actions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);
