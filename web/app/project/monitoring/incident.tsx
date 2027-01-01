// Renders O8 from the owner's incident read and emits intents scoped to the selected incident.
"use client";

import { useLayoutEffect, useRef, type ComponentProps } from "react";
import { EllipsisVertical, Maximize2 } from "lucide-react";
import { NoPermission } from "../../../components/feedback/no-permission";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { RouteShell } from "../../../components/route-shell";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { Incident } from "../../../data/contract";
import { OrbMetricPlot } from "../orbs/orb-metric-plot";
import "../orbs/orb-observability.css";
import { AcknowledgeIncident } from "./acknowledge-incident";
import type { AlertsTab } from "./alerts-incidents";
import "./incident.css";

type IncidentResource = { type?: string; id?: string; name?: string };
type Event = { at: string; event: string };
// getIncident extends Incident with a timeline. Metric samples and notification details come from the owner.
type IncidentDetail = Omit<Incident, "resource"> & { resource?: IncidentResource | null; timeline?: readonly Event[] };
type Chart = Omit<ComponentProps<typeof OrbMetricPlot>, "timeZone" | "onZoom"> & { description?: string };
type Target = { project: string; incident: string; tab: AlertsTab };

export type IncidentAction = Target & (
  | { kind: "back" | "openProject" | "openMonitoring" | "refresh" | "acknowledgeIncident" | "expandChart" | "openChartMenu" }
  | { kind: "editPolicy" | "openPolicy"; policyId: string }
  | { kind: "openMetrics" | "openResource"; resource: IncidentResource & { id: string } }
  | { kind: "setAcknowledgementOpen"; open: boolean }
);

type Ready = {
  kind: "ready";
  detail: IncidentDetail;
  chart?: Chart;
  peakLabel?: string;
  notificationSummary?: string;
  canOpenResource?: boolean;
  canOpenMetrics?: boolean;
  canOpenPolicy?: boolean;
  canEditPolicy?: boolean;
  canAcknowledge?: boolean;
  acknowledgement?: { open: boolean; pending?: boolean; failure?: string };
};

export type IncidentState = Ready | { kind: "loading" }
  | { kind: "denied" | "error"; instruction: string; requestId?: string };

type Props = Target & {
  projectName: string;
  state: IncidentState;
  timeZone: string;
  now?: Date;
  onAction: (action: IncidentAction) => void;
};

const statusVariant = { open: "warning", acknowledged: "info", resolved: "success" } as const;
const statusLabel = { open: "Open", acknowledged: "Acknowledged", resolved: "Resolved" } as const;

// Pairs the zone with its UTC offset as the profile picker does, e.g. "UTC+7" for Asia/Bangkok.
function zoneLabel(zone: string) {
  try {
    const offset = new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "shortOffset" })
      .formatToParts(new Date(0)).find(part => part.type === "timeZoneName")?.value ?? "";
    return offset.replace(/^GMT/, "UTC").replace(/^UTC([+-])0$/, "UTC") || zone;
  } catch {
    return zone;
  }
}

function IncidentTime({ value, timeZone, now }: { value?: string | null; timeZone: string; now: Date }) {
  if (!value) return "—";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  const day = new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short", year: "numeric" });
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" });
  const dateLabel = day.format(date) === day.format(now) ? "Today" : day.format(date);
  return <time dateTime={value}>{dateLabel}, {clock.format(date)}</time>;
}

function IncidentDetails({ state, target, onAction, timeZone, now }: {
  state: Ready; target: Target; onAction: Props["onAction"]; timeZone: string; now: Date;
}) {
  const { detail, chart } = state;
  const { policy } = detail;
  const plot = chart?.traces.some(trace => trace.segments.some(segment => segment.length > 0)) ? chart : undefined;
  const resource = detail.resource?.id ? { ...detail.resource, id: detail.resource.id } : undefined;
  const events = detail.timeline?.slice().sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const time = (value?: string | null) => <IncidentTime value={value} timeZone={timeZone} now={now} />;

  return <>
    <div className="o8-panels">
      <section className="o8-panel">
        <h2>Incident</h2>
        <dl>
          <dt>Policy</dt><dd>{policy?.id && state.canOpenPolicy
            ? <Button className="o8-link" onClick={() => onAction({ ...target, kind: "openPolicy", policyId: policy.id })}>{policy.name || policy.id}</Button>
            : policy?.name ?? "—"}</dd>
          <dt>Resource</dt><dd>{resource?.id && state.canOpenResource
            ? <Button className="o8-link" onClick={() => onAction({ ...target, kind: "openResource", resource })}>{resource.name || resource.id}</Button>
            : detail.resource?.name || detail.resource?.id || "—"}</dd>
          <dt>Started</dt><dd>{time(detail.raised_at)}</dd>
          <dt>Ended</dt><dd>{time(detail.resolved_at)}</dd>
          <dt>Peak</dt><dd>{state.peakLabel ?? detail.peak ?? "—"}</dd>
          <dt>Notified</dt><dd>{state.notificationSummary ?? "Unavailable"}</dd>
        </dl>
      </section>
      <section className="o8-panel orb-observability-card">
        {chart && <header>
          <div>
            <h2>{chart.title}</h2>
            {chart.description && <p className="o8-chart-description">{chart.description}</p>}
          </div>
          <div className="orb-observability-card-actions">
            <Button className="orb-observability-icon" aria-label={`Expand ${chart.title}`} disabled={!plot}
              onClick={() => onAction({ ...target, kind: "expandChart" })}>
              <Maximize2 size={14} aria-hidden="true" />
            </Button>
            <Button className="orb-observability-icon" aria-label={`${chart.title} options`} disabled={!plot}
              onClick={() => onAction({ ...target, kind: "openChartMenu" })}>
              <EllipsisVertical size={14} aria-hidden="true" />
            </Button>
          </div>
        </header>}
        {plot ? <OrbMetricPlot {...plot} timeZone={timeZone} /> :
          <EmptyState title="No metric samples" message="Metric data is unavailable for this incident." />}
      </section>
    </div>
    <section className="o8-panel o8-timeline">
      <h2>Timeline{events && <span> ({events.length})</span>}</h2>
      {events?.length ? <table aria-label="Incident timeline">
        <thead><tr><th scope="col">When ({zoneLabel(timeZone)}) ↓</th><th scope="col">Event</th></tr></thead>
        <tbody>{events.map(({ at, event }, index) => <tr key={index}><td>{time(at)}</td><td>{event}</td></tr>)}</tbody>
      </table> : <EmptyState message={events ? "No timeline events" : "Timeline unavailable"} />}
    </section>
  </>;
}

export function IncidentView({ project, incident, tab, projectName, state: read, timeZone, now = new Date(), onAction }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const stale = read.kind === "ready" && (read.detail.id !== incident
    || (read.detail.project_id != null && read.detail.project_id !== project));
  const state = stale ? { kind: "loading" } as const : read;
  const viewKind = state.kind;
  useLayoutEffect(() => { heading.current?.focus(); }, [project, incident, viewKind]);
  const target = { project, incident, tab };
  const back = () => onAction({ ...target, kind: "back" });
  const detail = state.kind === "ready" ? state.detail : undefined;
  const title = detail?.message ?? "Incident";
  const resource = detail?.resource?.id ? { ...detail.resource, id: detail.resource.id } : undefined;
  const policyId = detail?.policy?.id;

  return <RouteShell scope="public" className="o8">
    <nav className="o8-breadcrumb" aria-label="Breadcrumb">
      <Button className="o8-link" onClick={() => onAction({ ...target, kind: "openProject" })}>{projectName}</Button>
      <span aria-hidden="true">›</span>
      <Button className="o8-link" onClick={() => onAction({ ...target, kind: "openMonitoring" })}>Monitoring</Button>
      <span aria-hidden="true">›</span>
      <Button className="o8-link" onClick={back}>Alerts</Button>
      <span aria-hidden="true">›</span>
      <span aria-current="page">{title}</span>
    </nav>
    <header className="o8-heading">
      <div>
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        {detail && <StatusBadge variant={statusVariant[detail.status]}>{statusLabel[detail.status]}</StatusBadge>}
      </div>
      {state.kind === "ready" && <div className="o8-actions">
        {resource && state.canOpenMetrics && <Button onClick={() => onAction({ ...target, kind: "openMetrics", resource })}>
          Open in Metrics explorer
        </Button>}
        {policyId && state.canEditPolicy &&
          <Button variant="primary" onClick={() => onAction({ ...target, kind: "editPolicy", policyId })}>Edit policy</Button>}
        <AcknowledgeIncident project={project} incident={state.detail} canAcknowledge={Boolean(state.canAcknowledge)}
          open={state.acknowledgement?.open ?? false} pending={state.acknowledgement?.pending}
          failure={state.acknowledgement?.failure}
          onOpenChange={open => onAction({ ...target, kind: "setAcknowledgementOpen", open })}
          onAcknowledge={() => onAction({ ...target, kind: "acknowledgeIncident" })} />
      </div>}
    </header>
    <NoPermission access={state.kind === "denied" ? { ...state, kind: "denied",
      exit: { label: "Back to Alerts", onExit: back } } : { kind: "allowed" }}>
      {state.kind === "loading" && <Skeleton label="Loading incident…" />}
      {state.kind === "error" && <ErrorState title="Incident failed to load" instruction={state.instruction}
        requestId={state.requestId} action={<Button onClick={() => onAction({ ...target, kind: "refresh" })}>Retry</Button>} />}
      {state.kind === "ready" && <IncidentDetails state={state} target={target} onAction={onAction} timeZone={timeZone} now={now} />}
    </NoPermission>
  </RouteShell>;
}
