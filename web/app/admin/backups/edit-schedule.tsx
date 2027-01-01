// Renders A79 over the backup inventory and emits candidate schedule intents only.
"use client";

import { Check, Clock, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { FormField } from "../../../components/forms/form-field";
import { Input } from "../../../components/ui/input";
import { Select, SelectItem } from "../../../components/ui/select";
import { ValidationMessage } from "../../../components/forms/validation-message";
import "../../project/operations/operations.css";
import type { SystemBackupPolicy } from "./backups-view";
import "./edit-schedule.css";

export type ScheduleMode = "daily" | "weekly" | "monthly" | "custom";
export type ScheduleDraft = {
  mode: ScheduleMode;
  dayOfWeek: number;
  dayOfMonth: number;
  time: string;
  cron: string;
  // False stages a null cron: manual runs and existing backups stay available.
  scheduled: boolean;
};
export type ScheduleFailure = { message: string; conflict: boolean };

type Props = {
  policy: SystemBackupPolicy;
  ifMatch?: string;
  destinationName?: string;
  draft: ScheduleDraft;
  saving?: boolean;
  failure?: ScheduleFailure | null;
  onDraftChange: (draft: ScheduleDraft) => void;
  onSaveSchedule: (policy: SystemBackupPolicy, ifMatch?: string) => void;
  onReloadPolicy: () => void;
  onClose: () => void;
};

export const dayOfWeekLabels = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const months = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const suggestions = [
  { mode: "daily", dayOfWeek: 0, dayOfMonth: 1, time: "02:00", label: "Daily at 02:00" },
  { mode: "weekly", dayOfWeek: 0, dayOfMonth: 1, time: "03:00", label: "Weekly on Sunday at 03:00" },
  { mode: "monthly", dayOfWeek: 0, dayOfMonth: 1, time: "04:00", label: "Monthly on the 1st at 04:00" },
] as const;

function ordinal(day: number) {
  if (day % 100 >= 11 && day % 100 <= 13) return `${day}th`;
  const suffix = day % 10 === 1 ? "st" : day % 10 === 2 ? "nd" : day % 10 === 3 ? "rd" : "th";
  return `${day}${suffix}`;
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function monthsWithout(day: number) {
  if (day === 29) return [2];
  if (day === 30) return [2];
  if (day >= 31) return [2, 4, 6, 9, 11];
  return [];
}

export function skippedMonthsLabel(day: number) {
  const skipped = monthsWithout(day);
  if (!skipped.length) return "";
  const names = skipped.map(index => months[index - 1]);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  const leap = day === 29 ? " outside leap years" : "";
  return `${list} ${skipped.length === 1 ? "skips" : "skip"} this day${leap}.`;
}

// Parses a supported five-field UTC cron expression into field sets, or null when invalid.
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

function nextRun(cron: string, now: Date) {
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

export function nextRunForDraft(draft: ScheduleDraft, now: Date) {
  if (!draft.scheduled) return null;
  if (draft.mode === "custom") return nextRun(draft.cron, now);
  return nextRun(cronForDraft(draft)!, now);
}

export function formatNextRun(at: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric",
    month: "long", year: "numeric" }).formatToParts(at);
  const pick = (type: string) => parts.find(part => part.type === type)?.value ?? "";
  return `${pick("weekday")}, ${pick("day")} ${pick("month")} ${pick("year")} at ${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())} UTC`;
}

export function cronForDraft(draft: ScheduleDraft) {
  if (!draft.scheduled) return null;
  const [hour, minute] = draft.time.split(":").map(Number);
  switch (draft.mode) {
    case "daily": return `${minute} ${hour} * * *`;
    case "weekly": return `${minute} ${hour} * * ${draft.dayOfWeek}`;
    case "monthly": return `${minute} ${hour} ${draft.dayOfMonth} * *`;
    case "custom": return draft.cron.trim();
  }
}

export function policyForDraft(policy: SystemBackupPolicy, draft: ScheduleDraft): SystemBackupPolicy {
  return { destination_id: policy.destination_id, revision: policy.revision,
    public_recipient: policy.public_recipient, keep_last: policy.keep_last,
    cron_expr: cronForDraft(draft) };
}

export function scheduleIssues(draft: ScheduleDraft) {
  if (!draft.scheduled) return {};
  if (draft.mode !== "custom" && !timePattern.test(draft.time)) {
    return { time: "Enter a UTC time as HH:MM." };
  }
  if (draft.mode === "custom" && !cronSets(draft.cron)) {
    return { cron: "Enter a five-field UTC cron expression, such as 0 3 * * 0." };
  }
  return {};
}

export function draftForPolicy(policy: SystemBackupPolicy): ScheduleDraft {
  const draft: ScheduleDraft = { mode: "weekly", dayOfWeek: 0, dayOfMonth: 1, time: "03:00",
    cron: "", scheduled: policy.cron_expr != null };
  const cron = policy.cron_expr;
  if (cron == null) return draft;
  const fields = cron.trim().split(/\s+/);
  const time = fields.length === 5 && /^\d{1,2}$/.test(fields[0]) && /^\d{1,2}$/.test(fields[1])
    && Number(fields[0]) < 60 && Number(fields[1]) < 24
    ? `${pad(Number(fields[1]))}:${pad(Number(fields[0]))}` : null;
  if (time == null) return { ...draft, mode: "custom", cron: cron.trim() };
  if (fields[2] === "*" && fields[3] === "*" && /^\d$/.test(fields[4])) {
    return { ...draft, mode: "weekly", dayOfWeek: Number(fields[4]), time };
  }
  if (fields[2] === "*" && fields[3] === "*" && fields[4] === "*") return { ...draft, mode: "daily", time };
  if (fields[2] !== "*" && fields[3] === "*" && fields[4] === "*" && /^\d{1,2}$/.test(fields[2])) {
    return { ...draft, mode: "monthly", dayOfMonth: Number(fields[2]), time };
  }
  return { ...draft, mode: "custom", cron: cron.trim() };
}

function selectedFor(draft: ScheduleDraft, suggestion: typeof suggestions[number]) {
  return draft.mode === suggestion.mode && draft.dayOfWeek === suggestion.dayOfWeek
    && draft.dayOfMonth === suggestion.dayOfMonth && draft.time === suggestion.time;
}

export function EditSchedule({ policy, ifMatch, destinationName, draft, saving, failure,
  onDraftChange, onSaveSchedule, onReloadPolicy, onClose }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const issues = scheduleIssues(draft);
  const nextRunAt = nextRunForDraft(draft, new Date());
  const skipped = draft.scheduled && draft.mode === "monthly" ? skippedMonthsLabel(draft.dayOfMonth) : "";

  useLayoutEffect(() => {
    const drawer = dialog.current!;
    const opener = document.activeElement;
    drawer.showModal();
    heading.current?.focus();
    return () => {
      drawer.close();
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  function setMode(mode: ScheduleMode) {
    onDraftChange({ ...draft, mode });
  }

  return <ModalDialog ref={dialog} className="operations-drawer edit-schedule" aria-labelledby={id}
    aria-describedby={`${id}-summary`} onCancel={event => { event.preventDefault(); onClose(); }}>
    <form className="operations-layout" onSubmit={event => {
      event.preventDefault();
      if (!saving && !Object.keys(issues).length) onSaveSchedule(policyForDraft(policy, draft), ifMatch);
    }}>
      <header className="operations-header">
        <div>
          <h2 id={id} ref={heading} tabIndex={-1}>Edit schedule</h2>
          <p id={`${id}-summary`}>{`System backup · ${destinationName ?? "Unavailable"}`}</p>
        </div>
        <Button className="operations-close" aria-label="Close edit schedule" onClick={onClose}>
          <X aria-hidden="true" />
        </Button>
      </header>
      <div className="operations-body">
        <div className="edit-schedule-block">
          <h3 id={`${id}-frequency`}>Frequency</h3>
          <div role="group" aria-labelledby={`${id}-frequency`} className="edit-schedule-modes">
            {(["daily", "weekly", "monthly", "custom"] as const).map(mode =>
              <Button key={mode} aria-pressed={draft.mode === mode} disabled={saving}
                onClick={() => setMode(mode)}>{mode[0].toUpperCase() + mode.slice(1)}</Button>)}
          </div>
        </div>
        {draft.mode === "weekly" && <div className="edit-schedule-fields">
          <FormField id={`${id}-day`} label="Day of week">
            {control => <Select {...control} disabled={saving} value={String(draft.dayOfWeek)}
              onValueChange={value => onDraftChange({ ...draft, dayOfWeek: Number(value) })}>
              {dayOfWeekLabels.map((label, day) => <SelectItem key={label} value={String(day)}>{label}</SelectItem>)}
            </Select>}
          </FormField>
          <TimeField id={`${id}-time`} draft={draft} saving={saving} issue={issues.time}
            onChange={time => onDraftChange({ ...draft, time })} />
        </div>}
        {draft.mode === "monthly" && <div className="edit-schedule-fields">
          <FormField id={`${id}-date`} label="Day of month" hint={skipped || undefined}>
            {control => <Select {...control} disabled={saving} value={String(draft.dayOfMonth)}
              onValueChange={value => onDraftChange({ ...draft, dayOfMonth: Number(value) })}>
              {Array.from({ length: 31 }, (_, index) => index + 1)
                .map(day => <SelectItem key={day} value={String(day)}>{ordinal(day)}</SelectItem>)}
            </Select>}
          </FormField>
          <TimeField id={`${id}-time`} draft={draft} saving={saving} issue={issues.time}
            onChange={time => onDraftChange({ ...draft, time })} />
        </div>}
        {draft.mode === "daily" && <div className="edit-schedule-fields">
          <TimeField id={`${id}-time`} draft={draft} saving={saving} issue={issues.time}
            onChange={time => onDraftChange({ ...draft, time })} />
        </div>}
        {draft.mode === "custom" && <FormField id={`${id}-cron`} label="Cron expression (UTC)"
          messages={issues.cron ? [issues.cron] : []}>
          {control => <Input {...control} data-code="" disabled={saving} value={draft.cron} spellCheck={false}
            autoComplete="off" onChange={event => onDraftChange({ ...draft, cron: event.target.value })} />}
        </FormField>}
        <div className="edit-schedule-block">
          <h3 id={`${id}-suggestions`}>Suggested schedules</h3>
          <div role="group" aria-labelledby={`${id}-suggestions`} className="edit-schedule-suggestions">
            {suggestions.map(suggestion => <Button key={suggestion.label}
              className="edit-schedule-suggestion" aria-pressed={selectedFor(draft, suggestion)} disabled={saving}
              onClick={() => onDraftChange({ ...draft, mode: suggestion.mode, dayOfWeek: suggestion.dayOfWeek,
                dayOfMonth: suggestion.dayOfMonth, time: suggestion.time })}>
              <span>{suggestion.label}</span>
              {selectedFor(draft, suggestion) && <Check aria-hidden="true" />}
            </Button>)}
          </div>
          <p className="edit-schedule-helper">All times are in UTC. Choose Custom to enter a cron expression.</p>
        </div>
        <div className="operations-next edit-schedule-next">
          <p className="edit-schedule-label">Next backup</p>
          <p role="status" className="edit-schedule-value">
            {!draft.scheduled ? "Off — manual runs and existing backups stay available."
              : nextRunAt ? formatNextRun(nextRunAt) : "Enter a valid schedule to preview the next run."}
          </p>
          <Button className="edit-schedule-off" disabled={saving}
            onClick={() => onDraftChange({ ...draft, scheduled: !draft.scheduled })}>
            {draft.scheduled ? "Turn off schedule" : "Turn schedule on"}
          </Button>
        </div>
        {failure && <div className="edit-schedule-failure">
          <ValidationMessage scope="form" messages={[failure.message]} />
          {failure.conflict && <Button onClick={onReloadPolicy}>Reload policy</Button>}
        </div>}
      </div>
      <footer className="operations-footer">
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" aria-disabled={Object.keys(issues).length > 0}
          pending={saving === true} pendingLabel="Saving schedule">Save schedule</Button>
      </footer>
    </form>
  </ModalDialog>;
}

function TimeField({ id, draft, saving, issue, onChange }: {
  id: string; draft: ScheduleDraft; saving?: boolean; issue?: string; onChange: (time: string) => void;
}) {
  return <FormField id={id} label="Time (UTC)" messages={issue ? [issue] : []}>
    {control => <span className="edit-schedule-time">
      <Input {...control} type="text" inputMode="numeric" maxLength={5} disabled={saving} value={draft.time}
        autoComplete="off" onChange={event => onChange(event.target.value)} />
      <Clock aria-hidden="true" />
    </span>}
  </FormField>;
}
