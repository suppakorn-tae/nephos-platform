// Renders the O25 confirmation. The incident owner authorizes and submits the action.
"use client";

import { Check, TriangleAlert, X } from "lucide-react";
import { ValidationMessage } from "../../../components/forms/validation-message";
import * as AlertDialog from "../../../components/ui/alert-dialog";
import { Button } from "../../../components/ui/button";
import type { Incident } from "../../../data/contract";
import "./acknowledge-incident.css";

type AcknowledgeIncidentProps = {
  project: string;
  incident: Pick<Incident, "id" | "kind" | "message" | "status">;
  /** The owner checks the member permission for acknowledgeIncident. */
  canAcknowledge: boolean;
  open: boolean;
  pending?: boolean;
  failure?: string;
  onOpenChange: (open: boolean) => void;
  /** acknowledgeIncident takes path parameters and returns the updated Incident. */
  onAcknowledge: (target: { project: string; incident: string }) => void;
};

export function AcknowledgeIncident({
  project, incident, canAcknowledge, open, pending = false, failure, onOpenChange, onAcknowledge,
}: AcknowledgeIncidentProps) {
  const eligible = canAcknowledge && incident.status === "open";
  const backup = incident.kind === "backup_failed";

  if (!eligible && !open) return null;

  function changeOpen(next: boolean) {
    if (!pending && (!next || eligible)) onOpenChange(next);
  }

  return <AlertDialog.Root open={open} onOpenChange={changeOpen}>
    <AlertDialog.Trigger asChild>
      <Button aria-disabled={!eligible}><Check size={14} aria-hidden="true" /> Acknowledge</Button>
    </AlertDialog.Trigger>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="confirm-overlay" />
      <AlertDialog.Content className="confirm-dialog acknowledge-incident-dialog"
        onEscapeKeyDown={event => { if (pending) event.preventDefault(); }}>
        <header className="acknowledge-incident-header">
          <TriangleAlert size={16} aria-hidden="true" />
          <AlertDialog.Title className="confirm-dialog-title">
            {backup ? "Acknowledge the failed backup?" : "Acknowledge this incident?"}
          </AlertDialog.Title>
          <Button className="acknowledge-incident-close" aria-label="Close" aria-disabled={pending}
            onClick={() => changeOpen(false)}><X size={14} aria-hidden="true" /></Button>
        </header>
        <div className="acknowledge-incident-body">
          <AlertDialog.Description className="confirm-dialog-description">
            {backup
              ? "This records that you are investigating. The backup still needs attention. Open Backups to review the failure."
              : <>{incident.message}<br />This records that you are investigating. The incident still needs attention.</>}
          </AlertDialog.Description>
          {failure && <ValidationMessage scope="form" messages={[failure]} />}
        </div>
        <footer className="confirm-dialog-actions acknowledge-incident-footer">
          <AlertDialog.Cancel asChild><Button aria-disabled={pending}>Cancel</Button></AlertDialog.Cancel>
          <Button variant="primary" aria-disabled={!eligible} pending={pending} pendingLabel="Acknowledging…"
            onClick={() => onAcknowledge({ project, incident: incident.id })}>Acknowledge</Button>
        </footer>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}
