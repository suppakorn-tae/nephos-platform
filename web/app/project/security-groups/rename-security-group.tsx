// Renders the N23 rename drawer from the owner's current group, draft and permissions.
"use client";

import { useId, useLayoutEffect, useRef } from "react";
import { FormField } from "../../../components/forms/form-field";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import type { Ref as ResourceRef } from "../../../data/contract";
import "../../admin/users/_edit-user/edit-user.css";
import "./rename-security-group.css";

/** Name-only updateSecurityGroup intent. The owner sends the patch with If-Match. */
export type RenameSecurityGroupIntent = {
  projectId: string;
  groupId: string;
  ifMatch: string;
  patch: { name: string };
};

type Props = {
  projectId: string;
  group: ResourceRef;
  vpc: ResourceRef;
  etag: string;
  draftName: string;
  canRename: boolean;
  pending?: boolean;
  failure?: readonly string[];
  returnFocusTo: HTMLButtonElement;
  onNameChange: (name: string) => void;
  onSubmit: (intent: RenameSecurityGroupIntent) => void;
  onCancel: () => void;
};

export function RenameSecurityGroup({
  projectId, group, vpc, etag, draftName, canRename, pending = false, failure,
  returnFocusTo, onNameChange, onSubmit, onCancel,
}: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const hasFailure = Boolean(failure?.length);
  const editable = canRename && !pending;
  const canSave = editable && Boolean(etag && draftName.trim())
    && draftName !== group.name && draftName.length <= 63;

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    name.current?.focus();
    name.current?.select();
    return () => {
      element?.close();
      returnFocusTo.focus();
    };
  }, [returnFocusTo]);

  useLayoutEffect(() => {
    if (failure?.length) name.current?.focus();
  }, [failure]);

  return <ModalDialog ref={dialog} className="edit-user-drawer rename-security-group-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-hint`}
    onCancel={event => { event.preventDefault(); onCancel(); }}>
    <form className="edit-user-form" autoComplete="off" onSubmit={event => {
      event.preventDefault();
      if (canSave) onSubmit({ projectId, groupId: group.id, ifMatch: etag, patch: { name: draftName } });
    }}>
      <header className="edit-user-header">
        <div>
          <h2 id={`${id}-title`}>Rename security group</h2>
          <p>Networking / Save name</p>
        </div>
        <Button aria-label="Close rename security group" title="Close" onClick={onCancel}>×</Button>
      </header>
      <div className="rename-security-group-body">
        <dl className="rename-security-group-context"><dt>Group</dt><dd>{group.name}</dd></dl>
        <FormField id={`${id}-name`} label="New name">
          {control => <Input {...control} ref={name} type="text" value={draftName} required maxLength={63}
            readOnly={!editable} aria-describedby={hasFailure ? `${id}-failure` : undefined}
            onChange={event => onNameChange(event.target.value)} />}
        </FormField>
        <dl className="rename-security-group-context"><dt>VPC</dt><dd>{vpc.name}</dd></dl>
        <p id={`${id}-hint`} className="rename-security-group-hint">
          Existing assignments and rules stay with this group.
        </p>
        <ValidationMessage id={`${id}-failure`} scope="form" messages={failure ?? []} />
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" pending={pending} pendingLabel="Saving…"
          aria-disabled={!canSave}>Save name</Button>
      </footer>
    </form>
  </ModalDialog>;
}
