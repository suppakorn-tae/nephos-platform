"use client";

import { TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { createSubmitGuard } from "../../../components/forms/submit-guard";
import { ValidationMessage } from "../../../components/forms/validation-message";
import * as AlertDialog from "../../../components/ui/alert-dialog";
import { Button } from "../../../components/ui/button";
import type { OrbRowAction } from "./orbs-list";
import "./orb-restart.css";

export type OrbRestartIntent = Omit<OrbRowAction, "operation"> & { operation: "restartOrb" };

type RestartAvailability =
  | { kind: "ready"; ifMatch: string; idempotencyKey: string }
  | { kind: "blocked"; reason: string };

export type OrbRestartRequest = {
  intent: OrbRestartIntent;
  ifMatch: string;
  idempotencyKey: string;
  // restartOrb uses StopRequest. C34 leaves its graceful settings at the API defaults.
  body: { force?: never; timeout_s?: never };
};

type Props = {
  intent: OrbRestartIntent;
  name: string;
  /** The owner's current permission, Orb state and reviewed preconditions. */
  availability: RestartAvailability;
  failure?: string;
  /** Dispatch the request and hand the accepted operation ID to the progress owner. */
  onRestart: (request: OrbRestartRequest) => Promise<void>;
  onRestartError: (error: unknown) => void;
  onDismiss: () => void;
  restoreFocus: () => void;
};

export function OrbRestart({ intent, name, availability, failure, onRestart, onRestartError,
  onDismiss, restoreFocus }: Props) {
  const [pending, setPending] = useState(false);
  const [submit] = useState(() => createSubmitGuard(setPending));

  return <AlertDialog.Root open onOpenChange={open => {
    if (!open && !pending) onDismiss();
  }}>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="confirm-overlay" />
      <AlertDialog.Content className="confirm-dialog orb-restart-dialog"
        onEscapeKeyDown={event => {
          if (pending) event.preventDefault();
        }}
        onCloseAutoFocus={event => {
          event.preventDefault();
          restoreFocus();
        }}>
        <header className="orb-restart-header">
          <AlertDialog.Title className="confirm-dialog-title">
            <TriangleAlert size={16} aria-hidden="true" /> Restart {name}?
          </AlertDialog.Title>
          <Button className="orb-restart-close" aria-label="Close" aria-disabled={pending} onClick={onDismiss}>
            <X size={14} aria-hidden="true" />
          </Button>
        </header>
        <div className="orb-restart-body">
          <AlertDialog.Description className="confirm-dialog-description">
            Connections to {name} will close during the restart. Its disks and network addresses stay attached.
          </AlertDialog.Description>
          {availability.kind === "blocked" && <p role="status">{availability.reason}</p>}
          <ValidationMessage scope="form" messages={failure ? [failure] : []} />
        </div>
        <footer className="confirm-dialog-actions orb-restart-footer">
          <AlertDialog.Cancel asChild><Button aria-disabled={pending}>Cancel</Button></AlertDialog.Cancel>
          <Button className="orb-restart-confirm" variant="primary" aria-disabled={availability.kind === "blocked" || !!failure}
            pending={pending} pendingLabel="Restarting…" onClick={() => {
              if (availability.kind !== "ready" || failure) return;
              const { ifMatch, idempotencyKey } = availability;
              void submit(() => onRestart({ intent, ifMatch, idempotencyKey, body: {} })).catch(onRestartError);
            }}>Restart</Button>
        </footer>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}
