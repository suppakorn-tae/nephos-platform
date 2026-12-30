// Renders the N14 add-subnet drawer from the owner's VPC read and current draft.
"use client";

import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { useId, useLayoutEffect, useRef } from "react";
import { FormField } from "../../../components/forms/form-field";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { Button } from "../../../components/ui/button";
import "../../admin/users/_edit-user/edit-user.css";
import "./add-subnet.css";

export type AddSubnetDraft = {
  /** Name for SubnetCreate. Empty lets the owner generate subnet-YYYYMMDD-HHmm. */
  name: string;
  /** Range for SubnetCreate. The owner checks it inside the VPC before writing. */
  cidr: string;
};

type Props = {
  /** Name and CIDR from the owner's authorized getVpc read. */
  vpc: { name: string; cidr: string };
  /** The owner's current draft. The form renders it and emits changes, never edits it itself. */
  draft: AddSubnetDraft;
  /** Owner-supplied rejection messages. The draft stays editable so input is kept safe. */
  failure?: readonly string[];
  onNameChange: (name: string) => void;
  onCidrChange: (cidr: string) => void;
  /** Emits the current draft on explicit submit only. The owner calls createSubnet. */
  onSubmit: (draft: AddSubnetDraft) => void;
  onCancel: () => void;
};

export function AddSubnet({ vpc, draft, failure, onNameChange, onCidrChange, onSubmit, onCancel }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const name = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    name.current?.focus();
    return () => element?.close();
  }, []);

  return <ModalDialog ref={dialog} className="edit-user-drawer add-subnet-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-range-hint`}
    onCancel={event => { event.preventDefault(); onCancel(); }}>
    <form onSubmit={event => { event.preventDefault(); onSubmit(draft); }}>
      <header className="edit-user-header">
        <div>
          <h2 id={`${id}-title`}>Add subnet</h2>
          <p>Networking / Add subnet</p>
        </div>
        <Button aria-label="Close add subnet" title="Close" onClick={onCancel}>×</Button>
      </header>
      <div className="add-subnet-body">
        <dl className="add-subnet-vpc">
          <dt>VPC</dt>
          <dd>{vpc.name} · <code>{vpc.cidr}</code></dd>
        </dl>
        <FormField id={`${id}-name`} label="Name">
          {control => <Input {...control} type="text" ref={name} value={draft.name} maxLength={63}
            onChange={event => onNameChange(event.target.value)} />}
        </FormField>
        <FormField id={`${id}-range`} label="Range"
          hint={`Use a range inside ${vpc.name} that does not overlap another subnet.`}>
          {control => <Input {...control} type="text" className="form-field-control add-subnet-cidr"
            value={draft.cidr} spellCheck={false} autoComplete="off"
            onChange={event => onCidrChange(event.target.value)} />}
        </FormField>
        <ValidationMessage scope="form" messages={failure ?? []} />
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary">Add subnet</Button>
      </footer>
    </form>
  </ModalDialog>;
}
