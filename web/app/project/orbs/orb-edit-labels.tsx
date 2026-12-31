// Renders C35 over C12. The details owner supplies the draft and handles updateOrb.
"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { DrawerContent } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import "./orb-edit-labels.css";

type OrbTarget = { project: string; orb: string };
export type OrbLabelRow = { key: string; value: string };

// The labels-only projection of OpenAPI's updateOrb request.
export type UpdateOrbLabels = {
  target: OrbTarget;
  ifMatch: string;
  body: { labels: Record<string, string | null> };
};

type EditState = {
  /** The owner supplies stable row IDs and keeps the draft when a save fails. */
  rows: readonly (OrbLabelRow & { id: string })[];
  ifMatch: string;
  pending?: boolean;
  failure?: string;
  onChange: (id: string, row: OrbLabelRow) => void;
  /** Supply when the current draft can be saved, including after reviewing a refreshed Orb. */
  onSave?: (request: UpdateOrbLabels) => void;
  onCancel: (target: OrbTarget) => void;
};

export type OrbEditLabelsProps = {
  target: OrbTarget;
  labels: Readonly<Record<string, string>>;
  /** Supply when the owner permits entering C35. */
  onEdit?: (target: OrbTarget) => void;
  edit?: EditState;
};

export function OrbEditLabels({ target, labels, onEdit, edit }: OrbEditLabelsProps) {
  const trigger = useRef<HTMLButtonElement>(null);

  return <>
    {onEdit && <Button ref={trigger} className="orb-edit-labels-trigger" aria-haspopup="dialog"
      onClick={() => onEdit(target)}>Edit labels</Button>}
    {edit && <LabelsDrawer key={JSON.stringify([target.project, target.orb])}
      target={target} labels={labels} edit={edit} trigger={trigger} />}
  </>;
}

function LabelsDrawer({ target, labels, edit, trigger }: {
  target: OrbTarget;
  labels: OrbEditLabelsProps["labels"];
  edit: EditState;
  trigger: RefObject<HTMLButtonElement | null>;
}) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [attempted, setAttempted] = useState(false);
  const { rows, ifMatch, pending, failure, onChange, onSave, onCancel } = edit;
  const editable = !!onSave && !pending;
  const values = new Map(rows.map(row => [row.key, row.value]));
  const patch = new Map<string, string | null>();
  for (const key of Object.keys(labels)) {
    if (!values.has(key)) patch.set(key, null);
  }
  for (const [key, value] of values) {
    if (!Object.hasOwn(labels, key) || labels[key] !== value) patch.set(key, value);
  }
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const { key } of rows) {
    if (seen.has(key)) duplicates.add(key);
    seen.add(key);
  }
  const errors = rows.map(({ key, value }) => ({
    key: !/^[a-z][a-z0-9_-]{0,62}$/.test(key)
      ? ["Use 1–63 lowercase letters, digits, underscores or dashes, starting with a letter."]
      : duplicates.has(key)
        ? ["Use a unique key."]
        : undefined,
    value: !/^[a-z0-9_-]{0,63}$/.test(value)
      ? ["Use up to 63 lowercase letters, digits, underscores or dashes."]
      : undefined,
  }));

  useEffect(() => {
    const opener = trigger.current;
    const control = form.current?.querySelector<HTMLInputElement>("input:not([readonly])") ?? close.current;
    control?.focus();
    return () => opener?.focus();
  }, [trigger]);

  function dismiss() {
    if (!pending) onCancel(target);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!onSave || pending || !patch.size) return;
    setAttempted(true);
    const firstError = errors.findIndex(error => error.key || error.value);
    if (firstError >= 0) {
      const field = errors[firstError].key ? "key" : "value";
      document.getElementById(`${id}-${firstError}-${field}`)?.focus();
      return;
    }
    if (rows.length > 64) return;

    onSave({ target, ifMatch, body: { labels: Object.fromEntries(patch) } });
  }

  return <>
    <div className="orb-labels-overlay" aria-hidden="true" />
    <DrawerContent className="orb-labels-drawer" aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-subtitle`} onDismiss={dismiss}>
      <header className="orb-labels-header">
        <div>
          <h2 id={`${id}-title`}>Edit labels</h2>
          <p id={`${id}-subtitle`}>Orbs / Save labels</p>
        </div>
        <Button ref={close} className="orb-labels-close" aria-label="Close" aria-disabled={pending} onClick={dismiss}>
          <X size={14} aria-hidden="true" />
        </Button>
      </header>
      <form ref={form} className="orb-labels-form" onSubmit={submit}>
        <div className="orb-labels-fields">
          {failure && <Alert tone="error">{failure}</Alert>}
          {attempted && rows.length > 64 && <Alert tone="error">An Orb can have up to 64 labels.</Alert>}
          {rows.map((row, index) => <div key={row.id} className="orb-labels-row" role="group" aria-label={`Label ${index + 1}`}>
            <FormField id={`${id}-${index}-key`} label="Key" messages={attempted ? errors[index].key : undefined}>
              {control => <Input {...control} autoComplete="off" spellCheck={false} readOnly={!editable} value={row.key}
                onChange={event => onChange(row.id, { key: event.currentTarget.value, value: row.value })} />}
            </FormField>
            <FormField id={`${id}-${index}-value`} label="Value" messages={attempted ? errors[index].value : undefined}>
              {control => <Input {...control} autoComplete="off" spellCheck={false} readOnly={!editable} value={row.value}
                onChange={event => onChange(row.id, { key: row.key, value: event.currentTarget.value })} />}
            </FormField>
          </div>)}
          <p className="orb-labels-hint">Labels help you filter Orbs and select targets for alert policies.</p>
        </div>
        <footer className="orb-labels-footer">
          <Button aria-disabled={pending} onClick={dismiss}>Cancel</Button>
          <Button type="submit" variant="primary" aria-disabled={!editable || !patch.size}
            pending={pending ?? false} pendingLabel="Saving…">Save labels</Button>
        </footer>
      </form>
    </DrawerContent>
  </>;
}
