// O7 displays the owner's draft and preview without issuing requests.
"use client";

import { Minus, Plus, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type ComponentProps } from "react";
import { Alert } from "../../../components/feedback/alert";
import { ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { Select, SelectItem } from "../../../components/ui/select";
import { MetricsExplorerChart, seriesColor } from "./metrics-explorer-chart";
import "../../admin/users/_edit-user/edit-user.css";
import "./metrics-explorer.css";
import "./create-alert-policy.css";

const comparisons = [{ value: "above", label: "Above" }, { value: "below", label: "Below" }] as const;
type Comparison = (typeof comparisons)[number]["value"];
type Choice<Value extends string = string> = { value: Value; label: string };
type ChoiceField = "metric" | "scope" | "aggregation" | "duration";

/** The owner resolves choice keys to the AlertCondition metric, filter, aggregation and duration_s. */
export type AlertConditionDraft = Record<ChoiceField, string> & { comparison: Comparison; threshold: string };
export type AlertPolicyCreateDraft = { name: string; condition: AlertConditionDraft };
type Rejection = { instruction: string; requestId?: string };
type PreviewChart = Pick<ComponentProps<typeof MetricsExplorerChart>,
  "series" | "query" | "threshold" | "interval" | "unit" | "timeZone">;
export type CreatePolicyPreview =
  | { kind: "idle" }
  | { kind: "loading" }
  | ({ kind: "failed" } & Rejection)
  | { kind: "ready"; wouldHaveTripped: number; chart?: PreviewChart };

type Props = {
  projectId: string;
  projectName: string;
  draft: AlertPolicyCreateDraft;
  choices: Record<ChoiceField, readonly Choice[]>;
  unit?: string;
  /** Supply the preview for the current condition. Invalidate it when that condition changes. */
  preview: CreatePolicyPreview;
  /** Current per-action authorization. Preview requires viewer and create requires member. */
  canPreview: boolean;
  canCreate: boolean;
  pending?: boolean;
  rejection?: Rejection;
  onDraftChange: (draft: AlertPolicyCreateDraft) => void;
  onPreview: (intent: { projectId: string; condition: AlertConditionDraft }) => void;
  /** The owner validates and sends AlertPolicyCreate with an Idempotency-Key. */
  onCreate: (intent: { projectId: string; draft: AlertPolicyCreateDraft }) => void;
  onClose: () => void;
};

export function CreateAlertPolicy({
  projectId, projectName, draft, choices, unit, preview, canPreview, canCreate, pending = false,
  rejection, onDraftChange, onPreview, onCreate, onClose,
}: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const { condition } = draft;
  const threshold = condition.threshold.trim() ? Number(condition.threshold) : NaN;
  const validThreshold = Number.isFinite(threshold);
  const conditionValid = validThreshold && (Object.keys(choices) as ChoiceField[]).every(
    key => choices[key].some(choice => choice.value === condition[key]),
  );
  const locked = pending || (!canCreate && !canPreview);
  const previewAllowed = canPreview && !pending && conditionValid;
  const createAllowed = canCreate && !pending && conditionValid && !!draft.name.trim();

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    (nameField.current?.readOnly ? closeButton.current : nameField.current)?.focus();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  useLayoutEffect(() => {
    if (rejection) notice.current?.focus();
  }, [rejection]);

  function updateCondition(change: Partial<AlertConditionDraft>) {
    onDraftChange({ ...draft, condition: { ...condition, ...change } });
  }

  function pick<Value extends string>(key: ChoiceField | "comparison", label: string,
    value: Value, options: readonly Choice<Value>[], onChange: (value: Value) => void) {
    const available = options.some(choice => choice.value === value);
    return <FormField id={`${id}-${key}`} label={label}
      messages={available || !value ? undefined : ["Choose an available value."]}>
      {control => <Select {...control} value={value} disabled={locked || !options.length}
        onValueChange={selection => {
          const selected = options.find(choice => choice.value === selection);
          if (selected) onChange(selected.value);
        }}>
        {!available && <SelectItem value={value} disabled>{value || !options.length ? "Unavailable" : "Choose…"}</SelectItem>}
        {options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
      </Select>}
    </FormField>;
  }

  return <ModalDialog ref={dialog} className="edit-user-drawer o7-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-subtitle`}
    onCancel={event => { event.preventDefault(); if (!pending) onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`}>Create alert policy</h2>
        <p id={`${id}-subtitle`}>Nephos checks this every minute and rings the bell when it trips.</p>
      </div>
      <Button ref={closeButton} aria-label="Close create alert policy" title="Close" aria-disabled={pending} onClick={onClose}>
        <X size={16} aria-hidden="true" />
      </Button>
    </header>
    <form className="edit-user-form" autoComplete="off" onSubmit={event => {
      event.preventDefault();
      if (createAllowed) onCreate({ projectId, draft });
    }}>
      <div className="o7-body">
        {rejection && <div ref={notice} tabIndex={-1}>
          <ErrorState title="Couldn’t create the alert policy" {...rejection} />
        </div>}
        {!canCreate && <Alert>You need permission to create alert policies.</Alert>}
        <FormField id={`${id}-name`} label="Name">
          {control => <Input {...control} ref={nameField} value={draft.name} readOnly={!canCreate || pending} required
            onChange={event => onDraftChange({ ...draft, name: event.target.value })} />}
        </FormField>
        {pick("metric", "Metric", condition.metric, choices.metric, metric => updateCondition({ metric }))}
        <div className="o7-scope">
          {pick("scope", "Applies to", condition.scope, choices.scope, scope => updateCondition({ scope }))}
          {pick("aggregation", "Aggregation", condition.aggregation, choices.aggregation, aggregation => updateCondition({ aggregation }))}
        </div>
        <fieldset className="o7-condition">
          <legend>Condition</legend>
          <div className="o7-condition-controls">
            {pick("comparison", "Comparison", condition.comparison, comparisons, comparison => updateCondition({ comparison }))}
            <FormField id={`${id}-threshold`} label="Threshold">
              {control => <div className="metrics-explorer-threshold-field">
                <Input {...control} type="number" step="any" value={condition.threshold} readOnly={locked} required
                  aria-describedby={unit ? `${id}-unit` : undefined}
                  onChange={event => updateCondition({ threshold: event.target.value })} />
                {unit && <span id={`${id}-unit`}>{unit}</span>}
                <Button aria-label="Decrease threshold" title="Decrease threshold" aria-disabled={locked}
                  onClick={() => updateCondition({ threshold: String((validThreshold ? threshold : 0) - 1) })}>
                  <Minus size={14} aria-hidden="true" />
                </Button>
                <Button aria-label="Increase threshold" title="Increase threshold" aria-disabled={locked}
                  onClick={() => updateCondition({ threshold: String((validThreshold ? threshold : 0) + 1) })}>
                  <Plus size={14} aria-hidden="true" />
                </Button>
              </div>}
            </FormField>
            <span aria-hidden="true">for</span>
            {pick("duration", "Duration", condition.duration, choices.duration, duration => updateCondition({ duration }))}
          </div>
        </fieldset>
        <section className="o7-preview" aria-labelledby={`${id}-preview`} aria-busy={canPreview && preview.kind === "loading"}>
          <h3 id={`${id}-preview`}>Preview · last 1 day</h3>
          {!canPreview ? <p>Preview is unavailable for your current access.</p> :
            <PolicyPreview preview={preview} available={previewAllowed}
              onPreview={() => onPreview({ projectId, condition })} />}
        </section>
        <fieldset className="o7-notify">
          <legend>Notify</legend>
          <Label htmlFor={`${id}-bell`}><Checkbox id={`${id}-bell`} checked disabled />
            Bell, for every member of {projectName}
          </Label>
          <Label htmlFor={`${id}-channels`}><Checkbox id={`${id}-channels`} checked={false} disabled />
            Email, Discord, webhook <span>Later</span>
          </Label>
        </fieldset>
      </div>
      <footer className="edit-user-footer">
        <Button aria-disabled={pending} onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" pending={pending} pendingLabel="Creating…" aria-disabled={!createAllowed}>
          Create policy
        </Button>
      </footer>
    </form>
  </ModalDialog>;
}

function PolicyPreview({ preview, available, onPreview }: {
  preview: CreatePolicyPreview; available: boolean; onPreview: () => void;
}) {
  if (preview.kind === "loading") return <Skeleton label="Loading policy preview…" />;
  if (preview.kind === "failed") return <ErrorState title="Policy preview failed" instruction={preview.instruction}
    requestId={preview.requestId} action={<Button aria-disabled={!available} onClick={onPreview}>Retry preview</Button>} />;
  if (preview.kind === "idle") return <Button aria-disabled={!available} onClick={onPreview}>Preview condition</Button>;
  const { wouldHaveTripped, chart } = preview;
  return <>
    <p role="status">Would have tripped {wouldHaveTripped} {wouldHaveTripped === 1 ? "time" : "times"}</p>
    {chart && <>
      <MetricsExplorerChart {...chart} chartType="line" />
      <ul className="o7-legend" aria-label="Metric series">
        {chart.series.map(({ id, label, colorIndex }) => <li key={id}>
          <span aria-hidden="true" style={{ background: seriesColor(colorIndex) }} />{label}
        </li>)}
      </ul>
    </>}
  </>;
}
