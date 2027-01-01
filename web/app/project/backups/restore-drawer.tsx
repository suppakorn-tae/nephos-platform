// S10 opens the restore drawer from a finished restore point and picks its destination.
"use client";

import { useId, useLayoutEffect, useRef, type FormEvent } from "react";
import { TriangleAlert, X } from "lucide-react";
import { ErrorState } from "../../../components/feedback/read-state";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { RadioGroup, RadioGroupItem } from "../../../components/ui/radio-group";
import { Select, SelectItem } from "../../../components/ui/select";
import type { Ref } from "../../../data/contract";
import { restoreTakenLabel, type RestoreNode, type RestorePoint } from "./restore-points-view";
import "../../admin/users/_edit-user/edit-user.css";
import "./restore.css";

// The generated bindings do not yet include restoreBackup. This is the S10 projection of
// RestoreRequest's new_orb branch; replace is reviewed in S21 and never submitted here.
export type RestoreRequestProjection = {
  mode: "new_orb";
  new_orb_name: string;
  node_id: string;
};
export type RestoreDraft = { new_orb_name: string; node_id: string };
type Props = {
  backup: RestorePoint;
  /** The Orb the backup was taken from. */
  orb: Ref;
  /** Current state of the source Orb; "unknown" adds the safe-choice warning. */
  sourceState: "running" | "stopped" | "unknown";
  /** Name of the node that is not answering, used by the warning copy. */
  downNode?: string;
  nodes: readonly RestoreNode[];
  now: string;
  draft: RestoreDraft;
  canRestore: boolean;
  pending?: boolean;
  failure?: string;
  returnFocus: React.RefObject<HTMLElement | null>;
  /** Restore focus to the Replace choice when the owner returns from S21. */
  focusReplaceOnOpen?: boolean;
  onDraftChange: (draft: RestoreDraft) => void;
  onRestore: (request: RestoreRequestProjection) => void;
  /** Selecting Replace hands the choice to S21; S10 never submits a replacement. */
  onReviewReplace: () => void;
  onCancel: () => void;
};

const namePattern = /^[a-z][a-z0-9-]{0,62}$/;

export function RestoreDrawer({ backup, orb, sourceState, downNode, nodes, now, draft,
  canRestore, pending, failure, returnFocus, focusReplaceOnOpen, onDraftChange, onRestore, onReviewReplace, onCancel }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const replace = useRef<HTMLButtonElement>(null);
  const isPending = pending ?? false;
  const editable = canRestore && !isPending;
  const taken = restoreTakenLabel(backup.finished_at ?? backup.started_at, now);
  const nameInvalid = draft.new_orb_name !== "" && !namePattern.test(draft.new_orb_name);
  const nodeValid = nodes.some(node => node.id === draft.node_id);
  const canSubmit = editable && !nameInvalid && nodeValid;

  useLayoutEffect(() => {
    const element = dialog.current;
    // The native dialog keeps the Select portal inside the top layer.
    element?.showModal();
    (focusReplaceOnOpen && !replace.current?.disabled ? replace.current : close.current)?.focus();
    return () => {
      if (element?.open) element.close();
      if (returnFocus.current?.isConnected) returnFocus.current.focus();
    };
  }, [returnFocus, focusReplaceOnOpen]);

  function dismiss() {
    if (!isPending) onCancel();
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    onRestore({ mode: "new_orb", new_orb_name: draft.new_orb_name, node_id: draft.node_id });
  }

  return <ModalDialog ref={dialog} className="edit-user-drawer s10-restore-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-subtitle`}
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`}>Restore {orb.name} from {taken.charAt(0).toLowerCase() + taken.slice(1)}</h2>
        <p id={`${id}-subtitle`}>Pick where the copy goes. The backup itself is never changed.</p>
      </div>
      <Button ref={close} aria-label="Close restore drawer" title="Close" aria-disabled={isPending} onClick={dismiss}>
        <X size={16} aria-hidden="true" />
      </Button>
    </header>
    <form className="edit-user-form" autoComplete="off" onSubmit={submit}>
      <div className="s10-restore-body">
        {failure && <ErrorState title="Couldn’t start the restore" instruction={failure} />}
        <div className="s10-restore-mode">
          <p className="s10-restore-group" id={`${id}-mode`}>Restore as</p>
          <RadioGroup aria-labelledby={`${id}-mode`} value="new_orb" className="s10-restore-modes"
            onValueChange={value => { if (value === "replace") onReviewReplace(); }}>
            <Label className="s10-restore-choice">
              <RadioGroupItem value="new_orb" id={`${id}-new`} disabled={!editable}
                aria-label={`A new Orb. Safe: ${orb.name} keeps running untouched.`} />
              <span className="s10-restore-choice-title"><strong>A new Orb</strong></span>
              <span className="s10-restore-hint">Safe: {orb.name} keeps running untouched.</span>
            </Label>
            <Label className="s10-restore-choice">
              <RadioGroupItem ref={replace} value="replace" id={`${id}-replace`} disabled={!editable}
                aria-label={`Replace ${orb.name}’s disks. ${orb.name} stops; its current disks are lost.`} />
              <span className="s10-restore-choice-title"><strong>Replace {orb.name}’s disks</strong></span>
              <span className="s10-restore-hint">{orb.name} stops; its current disks are lost.</span>
            </Label>
          </RadioGroup>
        </div>
        <FormField id={`${id}-name`} label="New Orb name"
          messages={nameInvalid ? ["Use lowercase letters, digits and dashes, starting with a letter."] : undefined}>
          {control => <Input {...control} value={draft.new_orb_name} readOnly={!editable}
            onChange={event => onDraftChange({ ...draft, new_orb_name: event.target.value })} />}
        </FormField>
        <FormField id={`${id}-node`} label="Node">
          {control => <Select {...control} value={draft.node_id} disabled={!editable}
            onValueChange={nodeId => onDraftChange({ ...draft, node_id: nodeId })}>
            {nodes.map(node => <SelectItem key={node.id} value={node.id}>
              {node.note ? `${node.name} (${node.note})` : node.name}
            </SelectItem>)}
          </Select>}
        </FormField>
        {sourceState === "unknown" && <Alert tone="warning" className="s10-restore-warning">
          <span className="s10-restore-warning-text">
            <TriangleAlert size={16} aria-hidden="true" />
            <span><strong>{orb.name} is Unknown right now.</strong> A new Orb is the safe choice while {downNode ?? "the node"} is down.</span>
          </span>
        </Alert>}
      </div>
      <footer className="edit-user-footer">
        <Button aria-disabled={isPending} onClick={dismiss}>Cancel</Button>
        <Button type="submit" variant="primary" pending={isPending} pendingLabel="Restoring…" aria-disabled={!canSubmit}>
          Restore
        </Button>
      </footer>
    </form>
  </ModalDialog>;
}
