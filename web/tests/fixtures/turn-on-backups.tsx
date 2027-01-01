// U34-S9 test owner for the Turn on backups entry, draft, conflict review and committed row.
import { Bell, CircleHelp, LayoutGrid, Power } from "lucide-react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  TurnOnBackups, nextRunFor, type IncludedDisk, type SetBackupPolicyIntent, type TurnOnBackupsDraft,
} from "../../app/project/backups/turn-on-backups";
import { StatusBadge } from "../../components/ui/status-badge";
import { Button } from "../../components/ui/button";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Input } from "../../components/ui/input";
import type { Ref } from "../../data/contract";
import "./orbs-loading.css";
import "../../app/project/backups/turn-on-backups.css";

type FixtureRow = {
  orb: { id: string; name: string };
  enabled: boolean;
  etag: string;
  /** Committed schedule badge and next run, shown once a save succeeds. */
  schedule?: string;
  next?: string;
};

type FixtureData = {
  project: string;
  projectName: string;
  now: string;
  canWrite: boolean;
  /** Simulates a role change between the entry grant and the policy read. */
  openDenied?: boolean;
  /** The first setBackupPolicy attempt reports 412 and refreshes the policy ETag. */
  staleFirstSave?: boolean;
  rejectMessage?: string;
  rows: FixtureRow[];
  destinations: readonly Ref[];
  disks: readonly IncludedDisk[];
  estimated_bytes?: number;
};

declare global {
  var s9Data: FixtureData;
  var s9Events: unknown[];
  var s9SetData: (data: FixtureData) => void;
}

const pad = (value: number) => String(value).padStart(2, "0");
const day = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric",
});
function committedLabel(at: Date) {
  return `${day.format(at)} at ${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())} UTC`;
}

function Fixture({ data }: { data: FixtureData }) {
  const [rows, setRows] = useState(data.rows);
  const [draft, setDraft] = useState<TurnOnBackupsDraft>();
  const [openId, setOpenId] = useState<string | null>(null);
  const [etag, setEtag] = useState<string>();
  const [failure, setFailure] = useState<{ message: string; requestId?: string }>();
  const [pending, setPending] = useState(false);
  const attempts = useRef(0);
  const opener = useRef<HTMLElement | null>(null);
  const record = (kind: string, detail: object) => globalThis.s9Events.push({ kind, ...detail });
  const row = rows.find(item => item.orb.id === openId);

  function open(target: FixtureRow) {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    record("open", { project: data.project, orb: target.orb.id });
    record("getBackupPolicy", { project: data.project, orb: target.orb.id });
    record("listWorkloadDestinations", { project: data.project });
    attempts.current = 0;
    setFailure(undefined);
    setEtag(target.etag);
    setOpenId(target.orb.id);
    setDraft({
      destination_id: data.destinations[0]?.id ?? "", mode: "interval", every_n: 1, unit: "day",
      cron_expr: "0 3 * * 1", keep_last: 7, start_now: false,
    });
  }

  function close() {
    if (openId) record("cancel", { project: data.project, orb: openId });
    setOpenId(null);
    setDraft(undefined);
    setFailure(undefined);
    setPending(false);
  }

  function save(intent: SetBackupPolicyIntent) {
    record("setBackupPolicy", intent);
    if (data.staleFirstSave && attempts.current === 0) {
      // A concurrent writer moved the representation; the owner re-reads the
      // disabled policy and keeps the draft for review before retrying.
      attempts.current += 1;
      setFailure({
        message: data.rejectMessage ?? "The policy changed since this draft opened. Review the refreshed policy before retrying.",
        requestId: "s9-412",
      });
      const base = intent.ifMatch.replace(/^"|"$/g, "");
      setEtag(`"${base}-refreshed"`);
      return;
    }
    attempts.current += 1;
    setPending(true);
    // The owner commits the policy and the immediate run, then the row shows
    // the server's committed schedule and next run.
    const at = nextRunFor(intent.mode === "cron"
      ? { destination_id: "", mode: "cron", every_n: 1, unit: "day", cron_expr: intent.cron_expr, keep_last: 1, start_now: false }
      : { destination_id: "", mode: "interval", every_n: intent.every_n, unit: intent.unit, cron_expr: "", keep_last: 1, start_now: false },
      new Date(data.now));
    const schedule = intent.mode === "cron" ? `Cron ${intent.cron_expr}`
      : `Every ${intent.every_n} ${intent.unit}${intent.every_n === 1 ? "" : "s"}`;
    setRows(current => current.map(item => item.orb.id === intent.orb ? {
      ...item, enabled: true, etag: `"policy-${intent.orb}"`, schedule,
      next: at ? committedLabel(at) : undefined,
    } : item));
    setPending(false);
    setOpenId(null);
    setDraft(undefined);
    setFailure(undefined);
  }

  const compact = matchMedia("(width < 48rem)").matches;
  return <AppShell menuPlacement="rail" menu={!compact && <NavRail label="Backups" items={[
    { id: "backups", label: "Backups", href: "#backups", icon: <Power size={16} />, group: "Backup", current: "page" },
  ]} flyout={{ service: { label: "Backups", icon: <span className="services-menu-icon" data-service="backups" /> } }}
    onActivate={(_, event) => event.preventDefault()} />}
    services={!compact && <Button className="t7-shell-control"><LayoutGrid size={14} />Services</Button>}
    project={<Button className="t7-shell-control">{data.projectName}</Button>}
    search={!compact && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!compact && <StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={!compact && <Button className="t7-shell-control" aria-label="Notifications"><Bell size={16} /></Button>}
    help={!compact && <Button className="t7-shell-control" aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <main>
      <section className="route-shell" aria-labelledby="s9-heading">
        <h1 id="s9-heading">Backups</h1>
        <p>Copies of Orb disks on the NAS. They survive a lost node.</p>
        <ul role="list" className="s9-turn-on-rows">
          {rows.map(item => <li key={item.orb.id}>
            <span className="s9-turn-on-row-name">{item.orb.name}</span>
            <StatusBadge variant={item.enabled ? "info" : "neutral"}>{item.schedule ?? "Off"}</StatusBadge>
            <span>{item.enabled ? item.next ?? "—" : "—"}</span>
            {!item.enabled && data.canWrite && <Button className="s9-turn-on-entry"
              onClick={() => open(item)}>
              <Power size={14} aria-hidden="true" /> Turn on backups
            </Button>}
          </li>)}
        </ul>
      </section>
      {row && draft && etag && <TurnOnBackups project={data.project} orb={row.orb}
        policy={{ workload: row.orb, enabled: false, etag }}
        destinations={data.destinations}
        disks={data.disks} estimated_bytes={data.estimated_bytes} now={data.now} draft={draft}
        onSave={data.openDenied ? undefined : save} pending={pending} failure={failure}
        returnFocus={opener} onDraftChange={setDraft} onCancel={close} />}
    </main>
  </AppShell>;
}

globalThis.s9Events = [];
function mount() {
  const root = createRoot(document.getElementById("fixture")!);
  let data = globalThis.s9Data;
  globalThis.s9SetData = next => { data = next; root.render(<Fixture data={next} />); };
  root.render(<Fixture data={data} />);
}
mount();
