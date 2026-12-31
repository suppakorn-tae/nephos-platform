// Renders N17 from the owner's current VPC, rename draft and permissions.
"use client";

import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { ErrorState } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import type { Ref as ResourceRef } from "../../../data/contract";
import "../../admin/users/_edit-user/edit-user.css";
import "./rename-vpc.css";

type VpcScope = { projectId: string; vpcId: string };

/** The name-only updateVpc merge patch, with the ETag required by the rename flow. */
export type RenameVpcIntent = VpcScope & {
  ifMatch: string;
  patch: { name: string };
};

export type RenameVpcFailure = {
  instruction: string;
  requestId?: string;
} & ({ kind: "rejected" } | {
  kind: "review";
  actionLabel: "Retry" | "Refresh and review";
  /** Reconcile this VPC before allowing a new save. */
  onRecover?: (scope: VpcScope) => void;
});

type Props = {
  projectId: string;
  vpc: ResourceRef & { cidr: string };
  etag: string;
  draftName: string;
  canRename: boolean;
  pending?: boolean;
  failure?: RenameVpcFailure;
  returnFocusTo: HTMLElement;
  onNameChange: (name: string) => void;
  onSubmit: (intent: RenameVpcIntent) => void;
  onCancel: () => void;
};

export function RenameVpc({
  projectId, vpc, etag, draftName, canRename, pending = false, failure,
  returnFocusTo, onNameChange, onSubmit, onCancel,
}: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const recover = useRef<HTMLButtonElement>(null);
  const hadFailure = useRef(false);
  const scope = { projectId, vpcId: vpc.id };
  const editable = canRename && !pending;
  const changed = draftName !== vpc.name;
  const valid = Boolean(draftName.trim()) && Array.from(draftName).length <= 63;
  const canSave = editable && Boolean(etag) && changed && valid && !failure;
  const recovery = failure?.kind === "review" ? failure : undefined;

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
    if (failure || hadFailure.current) (recover.current ?? name.current)?.focus();
    hadFailure.current = Boolean(failure);
  }, [failure]);

  return <ModalDialog ref={dialog} className="edit-user-drawer rename-vpc-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-hint`}
    onCancel={event => { event.preventDefault(); onCancel(); }}>
    <form className="edit-user-form" autoComplete="off" onSubmit={event => {
      event.preventDefault();
      if (canSave) onSubmit({ ...scope, ifMatch: etag, patch: { name: draftName } });
    }}>
      <header className="edit-user-header">
        <div><h2 id={`${id}-title`}>Rename VPC</h2><p>Networking / Save name</p></div>
        <Button aria-label="Close rename VPC" title="Close" onClick={onCancel}><X size={16} aria-hidden="true" /></Button>
      </header>
      <div className="rename-vpc-body">
        <dl className="rename-vpc-context"><dt>Current name</dt><dd>{vpc.name}</dd></dl>
        <FormField id={`${id}-name`} label="New name"
          messages={changed && !valid ? ["Enter a name with 1 to 63 characters."] : undefined}>
          {control => <Input {...control} ref={name} type="text" value={draftName} required
            readOnly={!editable} onChange={event => onNameChange(event.target.value)} />}
        </FormField>
        <dl className="rename-vpc-context"><dt>Range</dt><dd><code>{vpc.cidr}</code></dd></dl>
        <p id={`${id}-hint`} className="rename-vpc-hint">
          The network range, subnets and connected resources stay the same.
        </p>
        {failure && <ErrorState title="Couldn’t rename VPC" instruction={failure.instruction}
          requestId={failure.requestId}
          action={recovery?.onRecover && canRename && <Button ref={recover} aria-disabled={pending}
            onClick={() => recovery.onRecover?.(scope)}>{recovery.actionLabel}</Button>} />}
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" pending={pending} pendingLabel="Saving…"
          aria-disabled={!canSave}>Save name</Button>
      </footer>
    </form>
  </ModalDialog>;
}
