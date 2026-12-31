// Renders the owner-controlled N2 draft and its range feedback.
"use client";

import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { FormField } from "../../../components/forms/form-field";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { Switch } from "../../../components/ui/switch";
import "../../admin/users/_edit-user/edit-user.css";
import "./create-vpc.css";

// Local mirrors of VpcCreate and RangeSuggestion in OpenAPI.
export type VpcCreateDraft = {
  name?: string;
  cidr: string;
  first_subnet?: { name?: string; cidr: string };
  nat?: boolean;
};

export type VpcRangeSuggestion = {
  cidr: string;
  first_subnet_cidr?: string;
  reason?: string;
};

export type CreateVpcEditor = {
  draft: VpcCreateDraft;
  suggestion?: VpcRangeSuggestion;
  rangeError?: string;
  failure?: string;
  pending?: boolean;
  onDraftChange: (draft: VpcCreateDraft) => void;
  onSuggestAnother?: () => void;
  /** The owner validates the draft, resolves automatic names and dispatches createVpc. */
  onSubmit?: (draft: VpcCreateDraft) => void;
  onClose: () => void;
};

const automaticNameHint = "A name will be assigned when you create this resource.";

export function CreateVpc({ projectName, editor }: { projectName: string; editor: CreateVpcEditor }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const range = useRef<HTMLInputElement>(null);
  const { draft, suggestion, rangeError, failure, pending, onDraftChange, onSubmit, onClose } = editor;
  const canSubmit = !!onSubmit && !pending && !rangeError;

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    name.current?.focus();
    return () => element?.close();
  }, []);

  useLayoutEffect(() => {
    if (rangeError) range.current?.focus();
  }, [rangeError]);

  return <ModalDialog ref={dialog} className="edit-user-drawer create-vpc-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-owner`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <form className="edit-user-form" onSubmit={event => {
      event.preventDefault();
      if (canSubmit) onSubmit(draft);
    }}>
      <header className="edit-user-header">
        <div>
          <h2 id={`${id}-title`}>Create VPC</h2>
          <p id={`${id}-owner`}>Owned by {projectName}. You can share it into other projects later.</p>
        </div>
        <Button aria-label="Close" title="Close" onClick={onClose}><X size={14} aria-hidden="true" /></Button>
      </header>
      <div className="create-vpc-body">
        <FormField id={`${id}-name`} label="Name" hint={draft.name ? undefined : automaticNameHint}>
          {control => <Input {...control} ref={name} value={draft.name ?? ""} maxLength={63}
            onChange={event => onDraftChange({ ...draft, name: event.target.value })} />}
        </FormField>
        <FormField id={`${id}-range`} label="Range" messages={rangeError ? [rangeError] : undefined}
          hint={!rangeError && suggestion?.cidr === draft.cidr ? suggestion.reason : undefined}>
          {control => <div className="create-vpc-range">
            <Input {...control} ref={range} data-cidr value={draft.cidr} spellCheck={false} autoComplete="off" required
              onChange={event => onDraftChange({ ...draft, cidr: event.target.value })} />
            <Button disabled={!editor.onSuggestAnother || pending} onClick={editor.onSuggestAnother}>Suggest another</Button>
          </div>}
        </FormField>
        <FormField id={`${id}-subnet-range`} label="First subnet range">
          {control => <Input {...control} data-cidr value={draft.first_subnet?.cidr ?? ""} spellCheck={false} autoComplete="off"
            onChange={event => onDraftChange({ ...draft, first_subnet: { ...draft.first_subnet, cidr: event.target.value } })} />}
        </FormField>
        <FormField id={`${id}-subnet-name`} label="First subnet name"
          hint={draft.first_subnet?.name ? undefined : automaticNameHint}>
          {control => <Input {...control} value={draft.first_subnet?.name ?? ""} maxLength={63}
            onChange={event => onDraftChange({ ...draft, first_subnet: {
              cidr: draft.first_subnet?.cidr ?? "", name: event.target.value,
            } })} />}
        </FormField>
        <Label className="edit-user-switch">
          <Switch checked={draft.nat ?? true} onCheckedChange={nat => onDraftChange({ ...draft, nat })} />NAT to the internet
        </Label>
        {!onSubmit && <p>You do not have permission to create a VPC.</p>}
        <ValidationMessage scope="form" messages={failure ? [failure] : []} />
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" aria-disabled={!canSubmit} pending={pending}>Create VPC</Button>
      </footer>
    </form>
  </ModalDialog>;
}
