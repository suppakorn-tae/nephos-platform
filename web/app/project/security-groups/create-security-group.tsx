// Renders the N22 drawer from the security-group owner's current choices and draft.
"use client";

import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { useId, useLayoutEffect, useRef } from "react";
import { FormField } from "../../../components/forms/form-field";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { Button } from "../../../components/ui/button";
import type { Ref as ResourceRef } from "../../../data/contract";
import "../../admin/users/_edit-user/edit-user.css";
import "./create-security-group.css";

export type CreateSecurityGroupDraft = {
  name: string;
  vpc_id: string;
  description: string;
};

type Props = {
  /** VPCs the owner currently makes available for creation. */
  vpcs: readonly ResourceRef[];
  draft: CreateSecurityGroupDraft;
  pending?: boolean;
  failure?: readonly string[];
  returnFocusTo?: HTMLButtonElement;
  onDraftChange: (draft: CreateSecurityGroupDraft) => void;
  /** The owner maps the draft to SecurityGroupCreate and performs the write. */
  onSubmit: (draft: CreateSecurityGroupDraft) => void;
  onCancel: () => void;
};

export function CreateSecurityGroup({
  vpcs, draft, pending = false, failure = [], returnFocusTo, onDraftChange, onSubmit, onCancel,
}: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const hasVpc = vpcs.some(vpc => vpc.id === draft.vpc_id);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    name.current?.focus();
    return () => {
      element?.close();
      returnFocusTo?.focus();
    };
  }, [returnFocusTo]);

  return <ModalDialog ref={dialog} className="edit-user-drawer create-security-group-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-hint`}
    onCancel={event => { event.preventDefault(); onCancel(); }}>
    <form className="edit-user-form" autoComplete="off" onSubmit={event => {
      event.preventDefault();
      if (hasVpc && !pending) onSubmit(draft);
    }}>
      <header className="edit-user-header">
        <div>
          <h2 id={`${id}-title`}>Create security group</h2>
          <p>Networking / Create group</p>
        </div>
        <Button aria-label="Close create security group" title="Close" onClick={onCancel}>×</Button>
      </header>
      <div className="create-security-group-body">
        <div className="create-security-group-fields">
          <FormField id={`${id}-name`} label="Name"
            hint={draft.name === "" ? "A name will be assigned when you create this resource." : undefined}>
            {control => <Input {...control} ref={name} type="text" value={draft.name} maxLength={63}
              readOnly={pending} onChange={event => onDraftChange({ ...draft, name: event.target.value })} />}
          </FormField>
          <FormField id={`${id}-vpc`} label="VPC">
            {control => <Select {...control} value={hasVpc ? draft.vpc_id : ""} required disabled={pending || !vpcs.length}
              onValueChange={next => onDraftChange({ ...draft, vpc_id: next })}>
              {!hasVpc && <SelectItem value="" disabled>{vpcs.length ? "Select a VPC" : "No VPCs available"}</SelectItem>}
              {vpcs.map(vpc => <SelectItem key={vpc.id} value={vpc.id}>{vpc.name}</SelectItem>)}
            </Select>}
          </FormField>
          <FormField id={`${id}-description`} label="Description">
            {control => <Input {...control} type="text" value={draft.description}
              readOnly={pending} onChange={event => onDraftChange({ ...draft, description: event.target.value })} />}
          </FormField>
        </div>
        <p id={`${id}-hint`} className="create-security-group-hint">
          The group belongs to one VPC. Add rules before attaching it to workloads.
        </p>
        <ValidationMessage scope="form" messages={failure} />
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" pending={pending} pendingLabel="Creating…"
          disabled={!hasVpc}>Create group</Button>
      </footer>
    </form>
  </ModalDialog>;
}
