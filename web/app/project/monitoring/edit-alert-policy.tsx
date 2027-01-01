// O22 displays the owner's alert policy draft and emits scoped edit intents.
"use client";

import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { ErrorState } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import { Select, SelectItem } from "../../../components/ui/select";
import type { AlertPolicyRow } from "./custom-alert-actions";
import "../../admin/users/_edit-user/edit-user.css";
import "./edit-alert-policy.css";

const fields = [
  { key: "metric", label: "Metric" },
  { key: "condition", label: "Condition" },
  { key: "duration", label: "Duration" },
  { key: "appliesTo", label: "Applies to" },
] as const;

type Field = (typeof fields)[number]["key"];
type Choice = { value: string; label: string };
type Selections = Record<Field, string>;

/** Selection keys supplied by the owner, including condition comparison and target filter choices. */
export type AlertPolicyEditDraft = Partial<Selections & { name: string }>;
type PolicyScope = { projectId: string; policyId: string };

/** The owner maps the reviewed draft to AlertPolicyUpdate and sends If-Match. */
export type AlertPolicyEditIntent = PolicyScope & { ifMatch: string; draft: AlertPolicyEditDraft };
export type AlertPolicyEditFeedback =
  | { kind: "rejected" | "stale"; instruction: string; requestId?: string }
  | { kind: "review" };

type Props = {
  projectId: string;
  projectName: string;
  policy: Pick<AlertPolicyRow, "id" | "name" | "built_in"> & { etag?: string };
  current: Selections;
  draft: AlertPolicyEditDraft;
  choices: Record<Field, readonly Choice[]>;
  /** The owner authorizes updateAlertPolicy for the current project and policy. */
  canEdit: boolean;
  pending?: boolean;
  feedback?: AlertPolicyEditFeedback;
  onDraftChange: (draft: AlertPolicyEditDraft) => void;
  /** After a 412, refresh the policy and etag before switching feedback to review. */
  onRefresh: (scope: PolicyScope) => void;
  onSave: (intent: AlertPolicyEditIntent) => void;
  onClose: () => void;
};

export function EditAlertPolicy({ projectId, projectName, policy, current, draft, choices, canEdit,
  pending = false, feedback, onDraftChange, onRefresh, onSave, onClose }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const refresh = useRef<HTMLButtonElement>(null);
  const scope = { projectId, policyId: policy.id };
  const permitted = canEdit && policy.built_in === null;
  const readOnly = !permitted || pending;
  const feedbackKind = feedback?.kind;
  const reviewing = feedbackKind === "review";
  const name = draft.name ?? policy.name;
  const invalidName = !name.trim();
  const changed = name !== policy.name || fields.some(({ key }) => (draft[key] ?? current[key]) !== current[key]);
  const available = fields.every(({ key }) => choices[key].some(choice => choice.value === (draft[key] ?? current[key])));
  const canSave = !readOnly && feedbackKind !== "stale" && !!policy.etag && available && changed && !invalidName;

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

  useLayoutEffect(() => {
    if (feedbackKind) (refresh.current ?? notice.current)?.focus();
  }, [feedbackKind, permitted]);

  const nameMessages = invalidName ? ["Enter a policy name."] : undefined;

  return <ModalDialog ref={dialog} className="edit-user-drawer edit-alert-policy-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-subtitle`}
    onCancel={event => { event.preventDefault(); if (!pending) onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`}>Edit alert policy</h2>
        <p id={`${id}-subtitle`}>Project {projectName} / Save policy</p>
      </div>
      <Button aria-label="Close edit alert policy" title="Close" aria-disabled={pending} onClick={onClose}>
        <X size={16} aria-hidden="true" />
      </Button>
    </header>
    <form className="edit-user-form" autoComplete="off" onSubmit={event => {
      event.preventDefault();
      if (canSave && policy.etag) onSave({ ...scope, ifMatch: policy.etag, draft });
    }}>
      <div className="edit-alert-policy-body">
        {feedback && <div ref={notice} tabIndex={-1}>
          {feedback.kind === "review"
            ? <Alert>The policy was refreshed. Review the saved values alongside your draft before saving.</Alert>
            : <ErrorState title="Couldn’t save the alert policy" instruction={feedback.instruction}
              requestId={feedback.requestId}
              action={feedback.kind === "stale" && permitted && <Button ref={refresh} aria-disabled={pending}
                onClick={() => onRefresh(scope)}>Refresh and review</Button>} />}
        </div>}
        <FormField id={`${id}-name`} label="Policy name" messages={nameMessages}
          hint={reviewing && name !== policy.name ? `Saved value: ${policy.name}` : undefined}>
          {control => <Input {...control} ref={nameField} value={name} readOnly={readOnly}
            onChange={event => onDraftChange({ ...draft, name: event.target.value })} />}
        </FormField>
        {fields.map(({ key, label }) => {
          const value = draft[key] ?? current[key];
          const options = choices[key];
          const saved = options.find(choice => choice.value === current[key]);
          const isAvailable = options.some(choice => choice.value === value);
          const hint = reviewing && value !== current[key] ? `Saved value: ${saved?.label ?? "Unavailable"}` : undefined;
          return <FormField key={key} id={`${id}-${key}`} label={label} hint={hint}
            messages={isAvailable ? undefined : ["Choose an available value."]}>
            {control => <Select {...control} value={value} disabled={readOnly || options.length === 0}
              onValueChange={selection => onDraftChange({ ...draft, [key]: selection })}>
              {!isAvailable && <SelectItem value={value} disabled>Unavailable</SelectItem>}
              {options.map(choice => <SelectItem key={choice.value} value={choice.value}>{choice.label}</SelectItem>)}
            </Select>}
          </FormField>;
        })}
        <p className="form-field-hint edit-alert-policy-duration">
          A sustained breach opens an incident. Short spikes do not satisfy the duration.
        </p>
        {!permitted && <Alert>{policy.built_in === null
          ? "You need permission to edit this policy." : "Built-in policies can only be switched on or off."}</Alert>}
        {permitted && !policy.etag && <Alert>The policy revision is unavailable. Reopen the editor after refreshing the policy list.</Alert>}
      </div>
      <footer className="edit-user-footer">
        <Button aria-disabled={pending} onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" pending={pending} pendingLabel="Saving…"
          aria-disabled={!canSave}>Save policy</Button>
      </footer>
    </form>
  </ModalDialog>;
}
