// O18 renders the edit-dashboard draft from the saved dashboard and emits a
// scoped updateDashboard intent. It never calls the API itself.
"use client";

import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type FormEvent } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { FormField } from "../../../components/forms/form-field.tsx";
import { Button } from "../../../components/ui/button.tsx";
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import type { DashboardChartProjection, DashboardProjection } from "./save-to-dashboard.tsx";
import "../../admin/users/_edit-user/edit-user.css";
import "./edit-dashboard.css";

// Relative windows the owner maps onto DashboardChart.range (api/nephos-api.yaml).
// The empty value keeps every chart's saved range instead of stamping a new one.
const ranges = {
  "": "Each chart's saved range",
  "1h": "Last 1 hour",
  "6h": "Last 6 hours",
  "12h": "Last 12 hours",
  "1d": "Last 1 day",
  "2d": "Last 2 days",
  "7d": "Last 7 days",
  "14d": "Last 14 days",
  "30d": "Last 30 days",
} as const;

export type EditDashboardRange = keyof typeof ranges;

/** JSON Merge Patch body of updateDashboard; charts replaces the list. */
export type DashboardUpdateProjection = {
  name: string;
  charts: DashboardChartProjection[];
};

export type EditDashboardDraft = {
  name: string;
  /** Index of each saved chart per dashboard slot, in slot order. */
  slots: readonly string[];
  /** Window stamped onto every kept chart on save, or "" to keep saved ranges. */
  range: EditDashboardRange;
};

export type EditDashboardIntent = {
  projectId: string;
  dashboardId: string;
  /** Strong entity tag from getDashboard; the owner forwards it as If-Match and refreshes on 412. */
  ifMatch?: string;
  update: DashboardUpdateProjection;
};

export type EditDashboardFailure = { instruction: string; requestId?: string };

type Props = {
  projectId: string;
  projectName: string;
  /** Saved dashboard from getDashboard; supplies slot order, chart titles and the etag. */
  dashboard: DashboardProjection;
  draft: EditDashboardDraft;
  /** updateDashboard requires the member role; viewers only read dashboards. */
  canSave: boolean;
  pending?: boolean;
  failure?: EditDashboardFailure;
  onDraftChange: (draft: EditDashboardDraft) => void;
  onSubmit: (intent: EditDashboardIntent) => void;
  onClose: () => void;
};

const nameLimit = 100;

function invalidName(value: string) {
  return !value.trim() || Array.from(value.trim()).length > nameLimit;
}

export function EditDashboard({ projectId, projectName, dashboard, draft, canSave,
  pending = false, failure, onDraftChange, onSubmit, onClose }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const editable = canSave && !pending;

  // Chart slots keep their position; a refreshed dashboard may drop charts, so a
  // stale draft index falls back to the slot position instead of losing the edit.
  const slots = dashboard.charts.map((_, index) => {
    const picked = draft.slots[index];
    return picked !== undefined && Number.isInteger(Number(picked)) && Number(picked) < dashboard.charts.length
      ? picked : String(index);
  });
  const range: EditDashboardRange = draft.range in ranges ? draft.range : "";
  const chartLabel = (chart: DashboardChartProjection, index: number) =>
    chart.title?.trim() ? chart.title : `Chart ${index + 1}`;
  const nameInvalid = invalidName(draft.name);
  const canSubmit = editable && !nameInvalid;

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

  function setSlot(index: number, value: string) {
    onDraftChange({ ...draft, slots: slots.map((slot, position) => position === index ? value : slot) });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    const charts = slots.map(slot => {
      const chart = dashboard.charts[Number(slot)];
      return range ? { ...chart, range } : { ...chart };
    });
    onSubmit({
      projectId,
      dashboardId: dashboard.id,
      ...(dashboard.etag ? { ifMatch: dashboard.etag } : {}),
      update: { name: draft.name.trim(), charts },
    });
  }

  return <ModalDialog ref={dialog} className="edit-user-drawer edit-dashboard-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-subtitle`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`}>Edit dashboard</h2>
        <p id={`${id}-subtitle`}>Project {projectName} / Save dashboard</p>
      </div>
      <Button aria-label="Close edit dashboard" title="Close" aria-disabled={pending} onClick={onClose}>
        <X size={16} aria-hidden="true" />
      </Button>
    </header>
    <form className="edit-user-form" autoComplete="off" onSubmit={submit}>
      <div className="edit-dashboard-body">
        {failure && <Alert tone="error"><strong>Couldn’t save the dashboard. </strong>
          {failure.instruction}
          {failure.requestId && <> Request ID {failure.requestId}.</>}
        </Alert>}
        <FormField id={`${id}-name`} label="Dashboard name"
          messages={nameInvalid ? ["Enter a dashboard name with 1 to 100 characters."] : undefined}>
          {control => <Input {...control} ref={nameField} maxLength={nameLimit} value={draft.name}
            readOnly={!editable} aria-invalid={nameInvalid || undefined}
            onChange={event => onDraftChange({ ...draft, name: event.target.value })} />}
        </FormField>
        {dashboard.charts.map((chart, index) =>
          <FormField key={`chart-${index}`} id={`${id}-chart-${index}`} label={`Chart ${index + 1}`}>
            {control => <Select {...control} value={slots[index]} disabled={!editable}
              onValueChange={value => setSlot(index, value)}>
              {dashboard.charts.map((item, position) =>
                <SelectItem key={`option-${position}`} value={String(position)}>{chartLabel(item, position)}</SelectItem>)}
            </Select>}
          </FormField>)}
        <FormField id={`${id}-range`} label="Time range">
          {control => <Select {...control} value={range} disabled={!editable}
            onValueChange={value => onDraftChange({ ...draft, range: value as EditDashboardRange })}>
            {Object.entries(ranges).map(([value, label]) =>
              <SelectItem key={value || "saved"} value={value}>{label}</SelectItem>)}
          </Select>}
        </FormField>
        {!canSave && <p className="edit-dashboard-permission">You need permission to edit dashboards.</p>}
        <p className="edit-dashboard-hint">Changing a saved chart leaves the underlying metric samples intact.</p>
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onClose} aria-disabled={pending}>Cancel</Button>
        <Button type="submit" variant="primary" pending={pending} pendingLabel="Saving…"
          aria-disabled={!canSubmit}>Save dashboard</Button>
      </footer>
    </form>
  </ModalDialog>;
}
