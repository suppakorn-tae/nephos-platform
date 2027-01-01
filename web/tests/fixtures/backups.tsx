// Mounts A21 inside shared dashboard chrome with typed, in-memory action handoffs.
import { Archive, LayoutGrid, Server, Settings } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { BackupsView, type BackupAction, type BackupDestination } from "../../app/admin/backups/backups-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Close, Content, Portal, Root, Title } from "../../components/ui/dialog";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";

type Data = Omit<ComponentProps<typeof BackupsView>, "onAction">;

declare global {
  var a21Actions: BackupAction[];
}

const giB = 1024 ** 3;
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

const previews: Partial<Record<BackupAction["kind"], string>> = {
  addDestination: "Add destination",
  editSchedule: "Edit backup schedule",
  removeDestination: "Review destination removal",
  viewRun: "Backup run details",
};

function Fixture() {
  const path = "/admin/backups/";
  const open = location.pathname === path;
  const data = new URLSearchParams(location.search).has("alternate") ? alternate : ready;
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
createRoot(document.getElementById("fixture")!).render(<Fixture />);
