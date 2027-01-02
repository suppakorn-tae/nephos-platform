// Renders the C17 custom range editor over the C15 toolbar and emits the chosen window.
"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useId, useState, type ReactElement } from "react";
import { FormField } from "../../../components/forms/form-field";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { DashboardPopover } from "../../../components/ui/popover";
import { Select, SelectItem } from "../../../components/ui/select";

// The owner owns queryMetrics and access checks; this editor only drafts and emits instants.
export type OrbRangeWindow = { start: string; end: string };
export type OrbRangeZone = { id: string; label: string };

type Wall = { year: number; month: number; day: number; hour: number; minute: number };
type Endpoint = "start" | "end";

const MONTHS_FULL = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];
// The C17 board starts weeks on Monday and shows short weekday initials.
const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const FORMAT_HINT = "Use the format 18 Dec 2026 06:00.";
const ORDER_HINT = "The end must be after the start.";

// Zone walls convert between the fields a reader sees and the UTC instants MetricQuery stores.
function wallOf(timeZone: string, instant: number): Wall {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(new Date(instant));
  const value = (type: string) => Number(parts.find(part => part.type === type)?.value ?? "0");
  return {
    year: value("year"), month: value("month"), day: value("day"),
    hour: value("hour") % 24, minute: value("minute"),
  };
}

function zoneOffsetMs(timeZone: string, instant: number): number {
  const w = wallOf(timeZone, instant);
  return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute) - Math.floor(instant / 60_000) * 60_000;
}

// Two passes settle the offset across a zone boundary such as a DST change.
function toInstant(timeZone: string, w: Wall): number {
  const utc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute);
  const first = utc - zoneOffsetMs(timeZone, utc);
  return utc - zoneOffsetMs(timeZone, first);
}

function formatWall(timeZone: string, instant: number): string {
  const w = wallOf(timeZone, instant);
  const month = MONTHS_FULL[w.month - 1].slice(0, 3);
  return `${w.day} ${month} ${w.year} ${String(w.hour).padStart(2, "0")}:${String(w.minute).padStart(2, "0")}`;
}

function parseWall(text: string, timeZone: string): number | null {
  const match = /^(\d{1,2}) ([A-Za-z]{3,9}) (\d{4}) (\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const month = MONTHS_FULL.findIndex(name => name.slice(0, 3).toLowerCase() === match[2].slice(0, 3).toLowerCase());
  const wall = {
    year: Number(match[3]), month: month + 1, day: Number(match[1]),
    hour: Number(match[4]), minute: Number(match[5]),
  };
  if (month < 0 || wall.day < 1 || wall.day > 31 || wall.hour > 23 || wall.minute > 59 || wall.year < 1970) return null;
  // Date.UTC normalizes impossible dates such as 31 Feb into the next month, so only
  // accept a wall time whose date components survive the round trip unchanged.
  const probe = new Date(Date.UTC(wall.year, wall.month - 1, wall.day));
  if (probe.getUTCFullYear() !== wall.year || probe.getUTCMonth() !== wall.month - 1 ||
    probe.getUTCDate() !== wall.day) return null;
  return toInstant(timeZone, wall);
}

function startOfDay(timeZone: string, instant: number): number {
  const w = wallOf(timeZone, instant);
  return toInstant(timeZone, { ...w, hour: 0, minute: 0 });
}

function shiftDays(timeZone: string, instant: number, days: number): number {
  const w = wallOf(timeZone, instant);
  const shifted = new Date(Date.UTC(w.year, w.month - 1, w.day + days));
  return toInstant(timeZone, {
    year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate(),
    hour: w.hour, minute: w.minute,
  });
}

function startOfWeek(timeZone: string, instant: number): number {
  const w = wallOf(timeZone, instant);
  const sinceMonday = (new Date(Date.UTC(w.year, w.month - 1, w.day)).getUTCDay() + 6) % 7;
  return startOfDay(timeZone, shiftDays(timeZone, instant, -sinceMonday));
}

function zoneLabel(timeZone: string): string {
  if (timeZone === "UTC") return "UTC";
  const offset = new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "shortOffset" })
    .formatToParts(Date.now()).find(part => part.type === "timeZoneName")?.value ?? "GMT";
  return `${offset.replace("GMT", "UTC")} · ${timeZone.split("/").pop() ?? timeZone}`;
}

const iso = (instant: number) => new Date(instant).toISOString();

// Quick ranges read the account clock in the selected zone, so the owner can freeze it in tests.
function quickRanges(zone: string, now: number): Readonly<Record<string, () => OrbRangeWindow>> {
  const today = startOfDay(zone, now);
  const week = startOfWeek(zone, now);
  return {
    today: () => ({ start: iso(today), end: iso(now) }),
    yesterday: () => ({ start: iso(shiftDays(zone, today, -1)), end: iso(today) }),
    "this-week": () => ({ start: iso(week), end: iso(now) }),
    "last-week": () => ({ start: iso(shiftDays(zone, week, -7)), end: iso(week) }),
    "last-90-days": () => ({ start: iso(shiftDays(zone, today, -90)), end: iso(now) }),
    "last-year": () => {
      const w = wallOf(zone, today);
      return { start: iso(toInstant(zone, { ...w, year: w.year - 1 })), end: iso(now) };
    },
  };
}

const QUICK_RANGES = [
  ["today", "Today"], ["yesterday", "Yesterday"], ["this-week", "This week"],
  ["last-week", "Last week"], ["last-90-days", "Last 90 days"], ["last-year", "Last 1 year"],
] as const;

export type OrbCustomRangeProps = {
  trigger: ReactElement;
  /** The applied window; it seeds the draft each time the editor opens. */
  window: OrbRangeWindow;
  /** The account zone. It is the default zone and the fallback zone list. */
  timeZone: string;
  zones?: readonly OrbRangeZone[];
  onApply: (window: OrbRangeWindow) => void;
};

export function OrbCustomRange({ trigger, window: applied, timeZone, zones, onApply }: OrbCustomRangeProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(applied);
  const [zone, setZone] = useState(timeZone);
  const [view, setView] = useState(() => {
    const w = wallOf(timeZone, Date.parse(applied.start));
    return { year: w.year, month: w.month };
  });
  const [editing, setEditing] = useState<Partial<Record<Endpoint, string>>>({});
  const [errors, setErrors] = useState<Partial<Record<Endpoint, string>>>({});
  const [endpoint, setEndpoint] = useState<Endpoint>("start");
  const options = zones?.length ? zones : [{ id: timeZone, label: zoneLabel(timeZone) }];

  // Reopening always drafts from the applied window; a dismissal never mutates the scope.
  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    setDraft(applied);
    setZone(timeZone);
    const w = wallOf(timeZone, Date.parse(applied.start));
    setView({ year: w.year, month: w.month });
    setEditing({});
    setErrors({});
    setEndpoint("start");
  };

  const applyDraft = (next: OrbRangeWindow) => {
    setDraft(next);
    const w = wallOf(zone, Date.parse(next.start));
    setView({ year: w.year, month: w.month });
  };

  const commit = (side: Endpoint, raw: string) => {
    setEditing(previous => {
      const next = { ...previous };
      delete next[side];
      return next;
    });
    const instant = parseWall(raw, zone);
    if (instant === null) {
      setErrors(previous => ({ ...previous, [side]: FORMAT_HINT }));
      return;
    }
    setErrors(previous => {
      const next = { ...previous };
      delete next[side];
      return next;
    });
    applyDraft({ ...draft, [side]: iso(instant) });
  };

  // The calendar edits the focused endpoint so a range can be corrected without retyping.
  const pickDay = (day: number) => {
    const base = wallOf(zone, Date.parse(draft[endpoint]));
    const next: OrbRangeWindow = { ...draft, [endpoint]: iso(toInstant(zone, { ...base, day })) };
    if (Date.parse(next.start) > Date.parse(next.end)) {
      [next.start, next.end] = [next.end, next.start];
    }
    applyDraft(next);
  };

  const orderError = Date.parse(draft.start) >= Date.parse(draft.end) ? ORDER_HINT : null;
  const invalid = Boolean(orderError || errors.start || errors.end);
  const startWall = wallOf(zone, Date.parse(draft.start));
  const endWall = wallOf(zone, Date.parse(draft.end));
  const startDayStart = startOfDay(zone, Date.parse(draft.start));
  const endDayStart = startOfDay(zone, Date.parse(draft.end));
  const lead = (new Date(Date.UTC(view.year, view.month - 1, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(view.year, view.month, 0)).getUTCDate();
  const now = Date.now();

  const fieldProps = (side: Endpoint) => ({
    value: editing[side] ?? formatWall(zone, Date.parse(draft[side])),
    onChange: (event: { target: { value: string } }) =>
      setEditing(previous => ({ ...previous, [side]: event.target.value })),
    onFocus: () => setEndpoint(side),
    onBlur: (event: { target: { value: string } }) => commit(side, event.target.value),
    onKeyDown: (event: { key: string; currentTarget: HTMLInputElement }) => {
      if (event.key !== "Enter") return;
      commit(side, event.currentTarget.value);
      event.currentTarget.blur();
    },
  });

  return <DashboardPopover id={id} role="group" open={open} onOpenChange={changeOpen} trigger={trigger}
    onVisibility={() => {}} aria-label="Custom range" className="orb-custom-range">
    <div className="orb-custom-range-fields">
      <FormField id={`${id}-start`} label="Start" messages={errors.start ? [errors.start] : []}>
        {control => <div className="orb-custom-range-field">
          <CalendarDays size={14} aria-hidden="true" />
          <Input {...control} {...fieldProps("start")} />
        </div>}
      </FormField>
      <FormField id={`${id}-end`} label="End" messages={errors.end ? [errors.end] : []}>
        {control => <div className="orb-custom-range-field">
          <CalendarDays size={14} aria-hidden="true" />
          <Input {...control} {...fieldProps("end")} />
        </div>}
      </FormField>
    </div>
    <ValidationMessage scope="form" messages={orderError ? [orderError] : []} />
    <div className="orb-custom-range-body">
      <div className="orb-custom-range-calendar" role="group"
        aria-label={`${MONTHS_FULL[view.month - 1]} ${view.year}`}>
        <header>
          <strong>{MONTHS_FULL[view.month - 1]} {view.year}</strong>
          <span>
            <Button className="orb-custom-range-icon" aria-label="Previous month"
              onClick={() => setView(previous => previous.month === 1
                ? { year: previous.year - 1, month: 12 } : { ...previous, month: previous.month - 1 })}>
              <ChevronLeft size={14} aria-hidden="true" />
            </Button>
            <Button className="orb-custom-range-icon" aria-label="Next month"
              onClick={() => setView(previous => previous.month === 12
                ? { year: previous.year + 1, month: 1 } : { ...previous, month: previous.month + 1 })}>
              <ChevronRight size={14} aria-hidden="true" />
            </Button>
          </span>
        </header>
        <div className="orb-custom-range-week" aria-hidden="true">
          {WEEKDAYS.map((day, index) => <span key={index}>{day}</span>)}
        </div>
        <div className="orb-custom-range-days">
          {Array.from({ length: lead }, (_, index) => <span key={`lead-${index}`} aria-hidden="true" />)}
          {Array.from({ length: days }, (_, index) => {
            const day = index + 1;
            const dayInstant = toInstant(zone, { year: view.year, month: view.month, day, hour: 0, minute: 0 });
            const selected = (startWall.year === view.year && startWall.month === view.month && startWall.day === day) ||
              (endWall.year === view.year && endWall.month === view.month && endWall.day === day);
            const between = dayInstant > startDayStart && dayInstant < endDayStart;
            return <Button key={day} className="orb-custom-range-day"
              aria-label={`${day} ${MONTHS_FULL[view.month - 1]} ${view.year}`}
              aria-current={selected ? "date" : undefined} data-between={between || undefined}
              onClick={() => pickDay(day)}>{day}</Button>;
          })}
        </div>
      </div>
      <div className="orb-custom-range-quick" role="group" aria-label="Quick ranges">
        <strong>Quick ranges</strong>
        {QUICK_RANGES.map(([quickId, label]) => <Button key={quickId} className="orb-custom-range-link"
          onClick={() => applyDraft(quickRanges(zone, now)[quickId]())}>{label}</Button>)}
      </div>
    </div>
    <footer>
      <div className="orb-custom-range-zone">
        <span aria-hidden="true">Zone</span>
        <Select aria-label="Zone" value={zone} onValueChange={setZone}>
          {options.map(option => <SelectItem key={option.id} value={option.id}>{option.label}</SelectItem>)}
        </Select>
      </div>
      <Button onClick={() => changeOpen(false)}>Cancel</Button>
      <Button variant="primary" disabled={invalid}
        onClick={() => { onApply(draft); changeOpen(false); }}>Apply</Button>
    </footer>
  </DashboardPopover>;
}
