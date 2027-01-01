// O17 renders the save-to-dashboard draft from the Metrics explorer and emits a
// scoped createDashboard intent. It never calls the API itself.
"use client";

import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type FormEvent } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { FormField } from "../../../components/forms/form-field.tsx";
import { Button } from "../../../components/ui/button.tsx";
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import type { Page, Ref } from "../../../data/contract.ts";
import "../../admin/users/_edit-user/edit-user.css";
import "./save-to-dashboard.css";

// The generated web bindings do not yet include the dashboards family
// (listDashboards GET /projects/{project}/dashboards and createDashboard
// POST /projects/{project}/dashboards in api/nephos-api.yaml). These are O17
// projections of MetricQuery, DashboardChart, Dashboard, DashboardCreate and
// DashboardList; the owner handles reads, the Idempotency-Key header and retries.
export type MetricQueryProjection = {
  metric: string;
  filter?: {
    resource_ids?: string[];
    node_ids?: string[];
    labels?: Record<string, string>;
  };
  group_by?: string[];
  aggregation?: "mean" | "max" | "min" | "sum" | "count" | "p50" | "p95" | "p99";
  alignment_period_s?: number;
  aligner?: "mean" | "max" | "min" | "rate" | "delta";
  start: string;
  end: string;
};

export type DashboardChartProjection = {
  title?: string;
  query: MetricQueryProjection;
  /** Optional relative window, e.g. 1h, 24h, 7d. */
  range?: string;
};

export type DashboardProjection = {
  id: string;
  project_id: string;
  name: string;
  charts: DashboardChartProjection[];
  created_by?: Ref | null;
  created_at: string;
  updated_at: string;
  etag?: string;
};

export type DashboardListProjection = Page & { items: DashboardProjection[] };

export type DashboardCreateProjection = {
  name: string;
  charts?: DashboardChartProjection[];
};

export type SaveToDashboardDraft = {
  chartName: string;
  /** "new" or the id of a dashboard returned by listDashboards. */
  destination: string;
  dashboardName: string;
};

export type SaveToDashboardIntent = {
  projectId: string;
  /** Client-made UUID forwarded as the Idempotency-Key header. */
  idempotencyKey: string;
  /** The saved chart: the drafted title plus the explorer's query and grouping. */
  chart: DashboardChartProjection;
  /** Set when the destination is new; the owner POSTs createDashboard with this name. */
  create?: { name: string };
  /** Set when appending; the owner patches the existing dashboard (O18 owns updateDashboard). */
  appendTo?: string;
};

export type SaveToDashboardFailure = { instruction: string; requestId?: string };

type Props = {
  projectId: string;
  projectName: string;
  /** The explorer panel being saved; its query and grouping travel with the chart. */
  chart: DashboardChartProjection;
  /** Existing dashboards for the Destination picker, from listDashboards. */
  dashboards: readonly DashboardProjection[];
  draft: SaveToDashboardDraft;
  /** createDashboard requires the member role; viewers only read dashboards. */
  canSave: boolean;
  pending?: boolean;
  failure?: SaveToDashboardFailure;
  onDraftChange: (draft: SaveToDashboardDraft) => void;
  onSubmit: (intent: SaveToDashboardIntent) => void;
  onClose: () => void;
};

const NEW_DESTINATION = "new";
const nameLimit = 100;

function invalidName(value: string) {
  return !value.trim() || Array.from(value.trim()).length > nameLimit;
}

export function SaveToDashboard({ projectId, projectName, chart, dashboards, draft,
  canSave, pending = false, failure, onDraftChange, onSubmit, onClose }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const idempotencyKey = useRef(crypto.randomUUID()).current;
  const editable = canSave && !pending;

  const destination = draft.destination === NEW_DESTINATION
    || dashboards.some(item => item.id === draft.destination)
    ? draft.destination : NEW_DESTINATION;
  const creating = destination === NEW_DESTINATION;
  const target = dashboards.find(item => item.id === destination);
  const chartInvalid = invalidName(draft.chartName);
  const dashboardInvalid = creating && invalidName(draft.dashboardName);
  const canSubmit = editable && !chartInvalid && !dashboardInvalid;

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    nameField.current?.focus();
    nameField.current?.select();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    const saved: DashboardChartProjection = {
      title: draft.chartName.trim(),
      query: chart.query,
      ...(chart.range ? { range: chart.range } : {}),
    };
    onSubmit({
      projectId,
      idempotencyKey,
      chart: saved,
      ...(creating ? { create: { name: draft.dashboardName.trim() } } : { appendTo: destination }),
    });
  }

  return <ModalDialog ref={dialog} className="edit-user-drawer save-to-dashboard-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-subtitle`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`}>Save to dashboard</h2>
        <p id={`${id}-subtitle`}>Project {projectName} / Save chart</p>
      </div>
      <Button aria-label="Close save to dashboard" title="Close" aria-disabled={pending} onClick={onClose}>
        <X size={16} aria-hidden="true" />
      </Button>
    </header>
    <form className="edit-user-form" autoComplete="off" onSubmit={submit}>
      <div className="save-to-dashboard-body">
        {failure && <Alert tone="error"><strong>Couldn’t save the chart. </strong>
          {failure.instruction}
          {failure.requestId && <> Request ID {failure.requestId}.</>}
        </Alert>}
        <FormField id={`${id}-chart`} label="Chart name"
          messages={chartInvalid ? ["Enter a chart name with 1 to 100 characters."] : undefined}>
          {control => <Input {...control} ref={nameField} maxLength={nameLimit} value={draft.chartName}
            readOnly={!editable} aria-invalid={chartInvalid || undefined}
            onChange={event => onDraftChange({ ...draft, chartName: event.target.value })} />}
        </FormField>
        <FormField id={`${id}-destination`} label="Destination">
          {control => <Select {...control} value={destination} disabled={!editable}
            onValueChange={value => onDraftChange({ ...draft, destination: value })}>
            <SelectItem value={NEW_DESTINATION}>New dashboard</SelectItem>
            {dashboards.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
          </Select>}
        </FormField>
        {creating
          ? <FormField id={`${id}-dashboard`} label="Dashboard name"
            messages={dashboardInvalid ? ["Enter a dashboard name with 1 to 100 characters."] : undefined}>
            {control => <Input {...control} maxLength={nameLimit} value={draft.dashboardName}
              readOnly={!editable} aria-invalid={dashboardInvalid || undefined}
              onChange={event => onDraftChange({ ...draft, dashboardName: event.target.value })} />}
          </FormField>
          : <p className="save-to-dashboard-note">The chart is added to {target?.name ?? destination}.</p>}
        {!canSave && <p className="save-to-dashboard-permission">You need permission to save charts to a dashboard.</p>}
        <dl className="save-to-dashboard-project">
          <div>
            <dt>Project</dt>
            <dd>{projectName}</dd>
          </div>
        </dl>
        <p className="save-to-dashboard-hint">The chart saves the metric query and grouping so the dashboard can fetch current values.</p>
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onClose} aria-disabled={pending}>Cancel</Button>
        <Button type="submit" variant="primary" pending={pending} pendingLabel="Saving…"
          aria-disabled={!canSubmit}>Save chart</Button>
      </footer>
    </form>
  </ModalDialog>;
}
