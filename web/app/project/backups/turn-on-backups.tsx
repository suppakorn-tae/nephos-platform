// S9 renders the Turn on backups drawer from the Backups row entry and emits policy intents only.
"use client";

import { Info, Minus, Plus, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type FormEvent, type RefObject } from "react";
import { ErrorState } from "../../../components/feedback/read-state";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { RadioGroup, RadioGroupItem } from "../../../components/ui/radio-group";
import { Select, SelectItem } from "../../../components/ui/select";
import type { Ref } from "../../../data/contract";
import type { BackupPolicyState } from "../orbs/turn-off-backups";
import "../../admin/users/_edit-user/edit-user.css";
import "./turn-on-backups.css";

// Local projections of the Backups contract in api/nephos-api.yaml. The owner
// performs getBackupPolicy, listWorkloadDestinations and setBackupPolicy,
// supplies the Idempotency-Key and tracks any accepted Operation; this drawer
// renders the owner's draft and emits intents without fetching or redispatching.

/** The S9 projection of BackupPolicySet plus the destination pick. */
export type TurnOnBackupsDraft = {
  destination_id: string;
  mode: "interval" | "cron";
  every_n: number;
  unit: "day" | "week" | "month";
  cron_expr: string;
  keep_last: number;
  start_now: boolean;
};

/**
 * setBackupPolicy: PUT /projects/{project}/orbs/{orb}/backup-policy. If-Match
 * carries the current getBackupPolicy ETag, including on first enablement; the
 * owner sends the Idempotency-Key and commits the policy and start_now atomically.
 */
export type SetBackupPolicyIntent = {
  project: string;
  orb: string;
  ifMatch: string;
  destination_id: string;
  keep_last: number;
  start_now: boolean;
} & (
  | { mode: "interval"; every_n: number; unit: "day" | "week" | "month" }
  | { mode: "cron"; cron_expr: string }
);

/** A disk every run includes; the capacity is shown read-only without mount details. */
export type IncludedDisk = { role: "root" | "data"; volume: Ref; size_bytes: number };

export type TurnOnBackupsProps = {
  project: string;
  orb: Pick<Ref, "id" | "name">;
  /** getBackupPolicy result; a disabled policy carries the ETag used on first enablement. */
  policy: BackupPolicyState;
  /** listWorkloadDestinations page: approved destination IDs and names only. */
  destinations: readonly Ref[];
  /** Disks included in every run, read-only. */
  disks: readonly IncludedDisk[];
  /** The owner's estimate of the first run's size; unknown renders as unknown. */
  estimated_bytes?: number;
  /** Owner clock the schedule previews are computed from. */
  now: string;
  draft: TurnOnBackupsDraft;
  /** setBackupPolicy is member-only. Omit the callback when the role cannot save. */
  onSave?: (intent: SetBackupPolicyIntent) => void;
  pending?: boolean;
  /** The owner's 412 or transport failure; the draft stays open for review. */
  failure?: { message: string; requestId?: string };
  returnFocus: RefObject<HTMLElement | null>;
  onDraftChange: (draft: TurnOnBackupsDraft) => void;
  onCancel: () => void;
};

const strongEtag = /^"[^"\s]*"$/;
const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function gib(bytes: number) {
  return `${Math.round((bytes / 1024 ** 3) * 10) / 10} GiB`;
}

// Adds a whole interval in UTC. Months use the UTC enablement day and clamp to
// the last day of a shorter month, matching the BackupPolicy interval contract.
function intervalRun(now: Date, every_n: number, unit: "day" | "week" | "month") {
  const next = new Date(now);
  if (unit === "month") {
    const day = next.getUTCDate();
    next.setUTCDate(1);
    next.setUTCMonth(next.getUTCMonth() + every_n);
    const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
    next.setUTCDate(Math.min(day, last));
  } else {
    next.setUTCDate(next.getUTCDate() + every_n * (unit === "week" ? 7 : 1));
  }
  return next;
}

// Parses the supported five-field UTC cron subset into field sets, or null when
// invalid. This is the S9 preview projection of the cron_expr contract.
function cronSets(cron: string) {
  const fields = cron.trim().split(/\s+/);
  if (fields.length !== 5) return null;
  const bounds = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];
  const sets = fields.map((field, index) => {
    const [min, max] = bounds[index];
    const values = new Set<number>();
    for (const part of field.split(",")) {
      const [range, step] = part.split("/");
      const size = step == null ? 1 : Number(step);
      if ((range !== "*" && !/^\d+(?:-\d+)?$/.test(range))
        || !(step == null || /^\d+$/.test(step)) || size < 1) return null;
      const [from, to] = range.includes("-") ? range.split("-").map(Number) : range === "*"
        ? [min, max] : [Number(range), Number(range)];
      if (from > to || from < min || to > max) return null;
      for (let value = from; value <= to; value += size) values.add(value);
    }
    if (index === 4 && values.has(7)) {
      values.delete(7);
      values.add(0);
    }
    return values;
  });
  if (sets.some(value => value == null)) return null;
  return sets as [Set<number>, Set<number>, Set<number>, Set<number>, Set<number>];
}

function cronRun(cron: string, now: Date) {
  const sets = cronSets(cron);
  if (!sets) return null;
  const [minutes, hours, doms, monthSet, dows] = sets;
  const cursor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(),
    now.getUTCHours(), now.getUTCMinutes() + 1));
  const fields = cron.trim().split(/\s+/);
  const domRestricted = fields[2] !== "*";
  const dowRestricted = fields[4] !== "*";
  for (let offset = 0; offset < 400; offset++) {
    const day = new Date(cursor);
    day.setUTCDate(day.getUTCDate() + offset);
    if (!monthSet.has(day.getUTCMonth() + 1)) continue;
    const domOk = doms.has(day.getUTCDate());
    const dowOk = dows.has(day.getUTCDay());
    // Vixie cron matches either field when both day-of-month and day-of-week are restricted.
    if (domRestricted && dowRestricted ? !(domOk || dowOk) : !(domOk && dowOk)) continue;
    for (const hour of [...hours].sort((a, b) => a - b)) {
      if (offset === 0 && hour < cursor.getUTCHours()) continue;
      for (const minute of [...minutes].sort((a, b) => a - b)) {
        if (offset === 0 && hour === cursor.getUTCHours() && minute < cursor.getUTCMinutes()) continue;
        return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour, minute));
      }
    }
  }
  return null;
}

/** The owner previews and commits the same next-run computation; exported for the Backups owner. */
export function nextRunFor(draft: TurnOnBackupsDraft, now: Date) {
  if (draft.mode === "cron") return cronSets(draft.cron_expr) ? cronRun(draft.cron_expr, now) : null;
  if (!Number.isInteger(draft.every_n) || draft.every_n < 1) return null;
  return intervalRun(now, draft.every_n, draft.unit);
}

const calendarDay = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric",
});

function previewLabel(at: Date) {
  return `${calendarDay.format(at)} at ${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())} UTC`;
}

// The Weekly calendar choice names the five-field UTC expression it stages.
function calendarLabel(cron_expr: string) {
  const fields = cron_expr.trim().split(/\s+/);
  if (fields.length === 5 && /^\d{1,2}$/.test(fields[0]) && /^\d{1,2}$/.test(fields[1])
    && Number(fields[0]) < 60 && Number(fields[1]) < 24
    && fields[2] === "*" && fields[3] === "*" && /^[0-7]$/.test(fields[4])) {
    return `${weekdays[Number(fields[4])]}s at ${pad(Number(fields[1]))}:${pad(Number(fields[0]))} UTC`;
  }
  return `Cron ${cron_expr}`;
}

export function TurnOnBackups({
  project, orb, policy, destinations, disks, estimated_bytes, now, draft, onSave, pending = false,
  failure, returnFocus, onDraftChange, onCancel,
}: TurnOnBackupsProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const isPending = pending;
  const destination = destinations.find(item => item.id === draft.destination_id);
  // First enablement sends the disabled policy's ETag; a weak tag needs a fresh read.
  const current = !policy.enabled && strongEtag.test(policy.etag) ? policy.etag : undefined;
  const scheduleValid = draft.mode === "cron" ? cronSets(draft.cron_expr) != null
    : Number.isInteger(draft.every_n) && draft.every_n >= 1;
  const keepValid = Number.isInteger(draft.keep_last) && draft.keep_last >= 1;
  const canSave = !!onSave && !policy.enabled && !!current && !!destination
    && scheduleValid && keepValid && !isPending;
  const at = nextRunFor(draft, new Date(now));

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    close.current?.focus();
    return () => {
      element?.close();
      if (returnFocus.current?.isConnected) returnFocus.current.focus();
    };
  }, [returnFocus]);

  function dismiss() {
    if (!isPending) onCancel();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || !current || !destination) return;
    onSave?.({
      project, orb: orb.id, ifMatch: current,
      destination_id: draft.destination_id, keep_last: draft.keep_last, start_now: draft.start_now,
      ...(draft.mode === "cron"
        ? { mode: "cron" as const, cron_expr: draft.cron_expr.trim() }
        : { mode: "interval" as const, every_n: draft.every_n, unit: draft.unit }),
    });
  }

  function setKeep(value: string) {
    const parsed = value === "" ? 0 : Number(value);
    onDraftChange({ ...draft, keep_last: Number.isFinite(parsed) ? parsed : 0 });
  }

  return <ModalDialog ref={dialog} className="edit-user-drawer s9-turn-on"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-subtitle`}
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`}>Turn on backups for {orb.name}</h2>
        <p id={`${id}-subtitle`}>Back up all disks attached to this Orb.</p>
      </div>
      <Button ref={close} aria-label="Close" title="Close" aria-disabled={isPending} onClick={dismiss}>
        <X size={16} aria-hidden="true" />
      </Button>
    </header>
    <form className="edit-user-form" autoComplete="off" onSubmit={submit}>
      <div className="edit-user-body s9-turn-on-body">
        {failure && <ErrorState title="Could not turn on backups"
          instruction={failure.message} requestId={failure.requestId} />}
        {!policy.enabled && failure &&
          <p role="status" className="s9-turn-on-note">Backups are still off for {orb.name} with a refreshed
            policy. Your draft is preserved — review it and turn on again to retry.</p>}
        {policy.enabled &&
          <p role="status" className="s9-turn-on-note">Backups are already on for {orb.name}. Close this
            drawer to review the committed schedule.</p>}
        {!policy.enabled && !current && !failure &&
          <p role="status" className="s9-turn-on-note">Refresh the policy to verify its ETag before turning
            on backups.</p>}
        {!onSave && <p role="status" className="s9-turn-on-note">You don’t have permission to turn on
          backups for this Orb.</p>}
        {policy.enabled === false && destinations.length === 0 &&
          <p role="status" className="s9-turn-on-note">No approved destination is available yet.</p>}
        <FormField id={`${id}-destination`} label="Destination">
          {control => <Select {...control} value={draft.destination_id} disabled={isPending}
            onValueChange={value => onDraftChange({ ...draft, destination_id: value })}>
            {destinations.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
          </Select>}
        </FormField>
        <div>
          <h3 className="s9-turn-on-label" id={`${id}-schedule`}>Recurring schedule</h3>
          <RadioGroup aria-labelledby={`${id}-schedule`} value={draft.mode} className="s9-turn-on-modes"
            disabled={isPending}
            onValueChange={value => onDraftChange({ ...draft, mode: value === "cron" ? "cron" : "interval" })}>
            <Label className="s9-turn-on-choice">
              <RadioGroupItem value="interval" id={`${id}-interval`} />
              <span className="s9-turn-on-choice-title">Daily interval</span>
              <span className="s9-turn-on-hint">Every {draft.every_n} {draft.unit}{draft.every_n === 1 ? "" : "s"} from enablement</span>
            </Label>
            <Label className="s9-turn-on-choice">
              <RadioGroupItem value="cron" id={`${id}-calendar`} />
              <span className="s9-turn-on-choice-title">Weekly calendar</span>
              <span className="s9-turn-on-hint">{calendarLabel(draft.cron_expr)}</span>
            </Label>
          </RadioGroup>
        </div>
        <div>
          <h3 className="s9-turn-on-label">Next scheduled run</h3>
          <p role="status" className="s9-turn-on-value">
            {at ? previewLabel(at) : "Enter a valid schedule to preview the next run."}
          </p>
          <p className="s9-turn-on-hint">Estimated until you turn on backups.</p>
        </div>
        <div>
          <Label className="s9-turn-on-label" htmlFor={`${id}-keep`}>Keep</Label>
          <div className="s9-turn-on-keep">
            <span className="s9-turn-on-keep-value">
              <Input id={`${id}-keep`} type="text" inputMode="numeric" autoComplete="off"
                disabled={isPending} value={String(draft.keep_last)}
                aria-describedby={`${id}-keep-hint`} onChange={event => setKeep(event.target.value)} />
              <span aria-hidden="true">copies</span>
            </span>
            <Button className="s9-turn-on-keep-step" aria-label="Remove one copy"
              aria-disabled={isPending || draft.keep_last <= 1}
              onClick={() => { if (draft.keep_last > 1) onDraftChange({ ...draft, keep_last: draft.keep_last - 1 }); }}>
              <Minus size={14} aria-hidden="true" />
            </Button>
            <Button className="s9-turn-on-keep-step" aria-label="Add one copy" aria-disabled={isPending}
              onClick={() => onDraftChange({ ...draft, keep_last: draft.keep_last + 1 })}>
              <Plus size={14} aria-hidden="true" />
            </Button>
          </div>
          <p className="s9-turn-on-hint" id={`${id}-keep-hint`}>Older copies are deleted after a new one finishes.</p>
        </div>
        <div>
          <h3 className="s9-turn-on-label">Disks included</h3>
          <ul className="s9-turn-on-disks" role="list">
            {disks.map(disk => <li key={disk.volume.id}>
              {disk.role === "root" ? "Root" : "Data"} · {disk.volume.name} ({gib(disk.size_bytes)})
            </li>)}
          </ul>
          <p className="s9-turn-on-hint">Disks attached later are included in future backups.</p>
        </div>
        <div>
          <h3 className="s9-turn-on-label" id={`${id}-first`}>First backup</h3>
          <Label className="s9-turn-on-start" htmlFor={`${id}-start`}>
            <Checkbox id={`${id}-start`} checked={draft.start_now} disabled={isPending}
              onCheckedChange={checked => onDraftChange({ ...draft, start_now: checked === true })} />
            <span>Start now</span>
          </Label>
          <p className="s9-turn-on-hint s9-turn-on-indent">Queue a backup now and keep the recurring schedule above.</p>
        </div>
        <Alert tone="info" className="feedback-alert s9-turn-on-estimate">
          <p><Info size={15} aria-hidden="true" /><strong>Estimated backup size for the disks above: {estimated_bytes == null ? "unknown" : gib(estimated_bytes)}.</strong></p>
          <p>One compressed file per disk. {orb.name} keeps running.</p>
        </Alert>
      </div>
      <footer className="edit-user-footer">
        <Button aria-disabled={isPending} onClick={dismiss}>Cancel</Button>
        <Button type="submit" variant="primary" aria-disabled={!canSave} pending={isPending}
          pendingLabel="Turning on…">Turn on</Button>
      </footer>
    </form>
  </ModalDialog>;
}
