// Renders the A65 conflict drawer from the network owner's observed reserved-range read.
// The owner maps getReservedRange (admin) → 200 ReservedRange onto RangeConflictState;
// this component only renders typed props and emits callbacks.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Fragment, useEffect, useId, useRef } from "react";
import { ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import type { ReservedRange } from "../../../data/contract";
import "../users/_edit-user/edit-user.css";
import "./range-conflict.css";

// `projects` names each affected VPC's project when the owner has an authorized
// source for it; the MVP 1 ReservedRange contract carries only VPC refs, so the
// row stays unavailable until the owner can resolve a project.
export type RangeConflictState =
  | { kind: "loading"; name: string }
  | { kind: "error"; message: string; requestId?: string }
  | { kind: "denied" }
  | { kind: "ready"; range: ReservedRange; projects?: Record<string, string> };

type Props = {
  state: RangeConflictState;
  onClose: () => void;
  onRetry: () => void;
};

export function RangeConflict({ state, onClose, onRetry }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => element?.close();
  }, []);

  const conflicts = state.kind === "ready" ? state.range.conflicting_vpcs ?? [] : [];

  return <ModalDialog ref={dialog} className="edit-user-drawer range-conflict-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-subtitle`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 ref={heading} tabIndex={-1} id={`${id}-title`}>Range conflict</h2>
        <p id={`${id}-subtitle`}>Reserved networks</p>
      </div>
      <Button aria-label="Close range conflict" title="Close" onClick={onClose}>
        <span aria-hidden="true">×</span>
      </Button>
    </header>
    <div className="edit-user-body range-conflict-body">
      {state.kind === "loading" && <Skeleton label={`Loading conflict for ${state.name}…`} />}
      {state.kind === "error" && <ErrorState title="Could not load the range conflict."
        instruction={`${state.message} Retry the read or close to return to network settings.`}
        requestId={state.requestId}
        action={<Button onClick={() => { heading.current?.focus(); onRetry(); }}>Retry</Button>} />}
      {state.kind === "denied" && <ErrorState title="Range conflict access unavailable."
        instruction="Only administrators can review reserved-range conflicts." />}
      {state.kind === "ready" && <>
        <dl className="range-conflict-fields">
          <dt>Range</dt><dd><code>{state.range.cidr}</code></dd>
          <dt>Label</dt><dd>{state.range.label}</dd>
          {conflicts.length ? conflicts.map(vpc => <Fragment key={vpc.id}>
            <dt>Affected VPC</dt><dd>{vpc.name}</dd>
            <dt>Project</dt><dd>{state.projects?.[vpc.id] ?? "Unavailable"}</dd>
          </Fragment>) : <>
            <dt>Affected VPC</dt><dd>Unavailable</dd>
            <dt>Project</dt><dd>Unavailable</dd>
          </>}
        </dl>
        <section className="range-conflict-next">
          <h3>Next step</h3>
          <p>The VPC continues running. Review the reservation before adding another network in this range.</p>
        </section>
      </>}
    </div>
    <footer className="edit-user-footer"><Button onClick={onClose}>Close</Button></footer>
  </ModalDialog>;
}
