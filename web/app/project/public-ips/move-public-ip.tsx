// Renders the N27 move drawer for the address selected by the owning list.
"use client";

import { ArrowRight, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { FormField } from "../../../components/forms/form-field";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Select, SelectItem } from "../../../components/ui/select";
import type { Ref as ResourceRef } from "../../../data/contract";
import "../../admin/users/_edit-user/edit-user.css";
import "./move-public-ip.css";

type Orb = ResourceRef & { nodeName?: string | null };

/** assignPublicIp intent. The owner revalidates access and sends the If-Match header. */
export type MovePublicIpIntent = {
  projectId: string;
  publicIpId: string;
  ifMatch: string;
  body: { workload_id: string };
};

export type MovePublicIpProps = {
  projectId: string;
  publicIp: { id: string; address: string; etag: string; currentOrb: Orb };
  /** The owner supplies Orbs eligible for this project's address and pool. */
  candidates: readonly Orb[];
  destinationId: string;
  canMove: boolean;
  pending?: boolean;
  failure?: readonly string[];
  onDestinationChange: (id: string) => void;
  onSubmit: (intent: MovePublicIpIntent) => void;
  onCancel: () => void;
};

function orbLabel(orb: Orb) {
  return orb.nodeName ? `${orb.name} · ${orb.nodeName}` : orb.name;
}

export function MovePublicIp({
  projectId, publicIp, candidates, destinationId, canMove, pending = false, failure,
  onDestinationChange, onSubmit, onCancel,
}: MovePublicIpProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const { currentOrb } = publicIp;
  const destinations = candidates.filter(orb => orb.id !== currentOrb.id);
  const destination = destinations.find(orb => orb.id === destinationId);
  const editable = canMove && !pending && destinations.length > 0;
  const canSubmit = editable && Boolean(publicIp.etag && destination);
  const impact = `Existing connections to ${currentOrb.name} can drop when the mapping changes.`;

  useLayoutEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    if (picker.current?.disabled) close.current?.focus();
    else picker.current?.focus();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  return (
    <ModalDialog ref={dialog} className="edit-user-drawer move-public-ip-drawer"
      aria-labelledby={`${id}-title`} aria-describedby={`${id}-destination-hint`}
      onCancel={event => { event.preventDefault(); onCancel(); }}>
      <form className="edit-user-form" onSubmit={event => {
        event.preventDefault();
        if (canSubmit && destination) onSubmit({
          projectId, publicIpId: publicIp.id, ifMatch: publicIp.etag,
          body: { workload_id: destination.id },
        });
      }}>
        <header className="edit-user-header">
          <div>
            <h2 id={`${id}-title`}>Move pseudo public IP</h2>
            <p>Networking / Move address</p>
          </div>
          <Button ref={close} aria-label="Close move address" title="Close" onClick={onCancel}>
            <X aria-hidden="true" size={14} />
          </Button>
        </header>
        <div className="edit-user-body move-public-ip-body">
          <dl className="move-public-ip-context">
            <dt>Address</dt><dd><code>{publicIp.address}</code></dd>
            <dt>Current Orb</dt><dd>{orbLabel(currentOrb)}</dd>
          </dl>
          <FormField id={`${id}-destination`} label="New Orb" hint={impact}>
            {control => (
              <Select {...control} ref={picker} value={destination?.id ?? ""} disabled={!editable}
                onValueChange={onDestinationChange}>
                <SelectItem value="" disabled>{destinations.length ? "Select an Orb" : "No eligible Orbs"}</SelectItem>
                {destinations.map(orb => <SelectItem key={orb.id} value={orb.id}>{orbLabel(orb)}</SelectItem>)}
              </Select>
            )}
          </FormField>
          <ValidationMessage scope="form" messages={failure ?? []} />
          {destination && <section className="move-public-ip-preview" aria-labelledby={`${id}-preview`}>
            <h3 id={`${id}-preview`}>Move <code>{publicIp.address}</code></h3>
            <div className="move-public-ip-mapping">
              <dl><dt>Current Orb</dt><dd>{currentOrb.name}</dd></dl>
              <ArrowRight aria-hidden="true" size={20} />
              <dl><dt>New Orb</dt><dd>{destination.name}</dd></dl>
            </div>
          </section>}
        </div>
        <footer className="edit-user-footer">
          <Button onClick={onCancel}>Cancel</Button>
          <Button type="submit" variant="primary" aria-disabled={!canSubmit}
            pending={pending} pendingLabel="Moving…">Move address</Button>
        </footer>
      </form>
    </ModalDialog>
  );
}
