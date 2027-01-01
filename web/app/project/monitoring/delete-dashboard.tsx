// O19 renders the delete-dashboard confirmation from the saved dashboard and emits a
// scoped deleteDashboard intent. It never calls the API itself.
"use client";

import { TriangleAlert, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { Button } from "../../../components/ui/button.tsx";
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import type { DashboardProjection } from "./save-to-dashboard.tsx";
import "./delete-dashboard.css";

export type DeleteDashboardIntent = {
  projectId: string;
  dashboardId: string;
  /** Strong entity tag from getDashboard; the owner forwards it as If-Match and refreshes on 412. */
  ifMatch?: string;
};

export type DeleteDashboardFailure = { instruction: string; requestId?: string };

type Props = {
  projectId: string;
  projectName: string;
  /** Saved dashboard from getDashboard; supplies the title and the etag. */
  dashboard: DashboardProjection;
  /** deleteDashboard requires the member role; viewers only read dashboards. */
  canDelete: boolean;
  pending?: boolean;
  failure?: DeleteDashboardFailure;
  onDelete: (intent: DeleteDashboardIntent) => void;
  onCancel: () => void;
};

export function DeleteDashboard({ projectId, projectName, dashboard, canDelete,
  pending = false, failure, onDelete, onCancel }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const editable = canDelete && !pending;

  // The confirmation opens on Cancel so an accidental Enter never deletes; closing
  // restores the entry action's focus without submitting anything.
  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    cancel.current?.focus();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  function confirm() {
    if (!editable) return;
    onDelete({
      projectId,
      dashboardId: dashboard.id,
      ...(dashboard.etag ? { ifMatch: dashboard.etag } : {}),
    });
  }

  return <ModalDialog ref={dialog} role="alertdialog" aria-modal="true"
    className="confirm-dialog delete-dashboard-dialog"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-impact`}
    onCancel={event => { event.preventDefault(); onCancel(); }}>
    <header className="delete-dashboard-header">
      <TriangleAlert size={16} aria-hidden="true" />
      <h2 className="confirm-dialog-title" id={`${id}-title`}>Delete {dashboard.name}?</h2>
      <Button aria-label="Close" title="Close" aria-disabled={pending} onClick={onCancel}>
        <X size={14} aria-hidden="true" />
      </Button>
    </header>
    <div className="delete-dashboard-body">
      <p className="confirm-dialog-description" id={`${id}-impact`}>
        The dashboard and its saved chart queries will be removed from {projectName}. Recorded metrics and alert policies stay available.
      </p>
      {failure && <Alert tone="error"><strong>Couldn’t delete the dashboard. </strong>
        {failure.instruction}
        {failure.requestId && <> Request ID {failure.requestId}.</>}
      </Alert>}
      {!canDelete && <p className="delete-dashboard-permission">You need permission to delete dashboards.</p>}
    </div>
    <footer className="confirm-dialog-actions">
      <Button ref={cancel} onClick={onCancel} aria-disabled={pending}>Cancel</Button>
      <Button variant="destructive" aria-disabled={!editable} pending={pending} pendingLabel="Deleting…"
        onClick={confirm}>Delete</Button>
    </footer>
  </ModalDialog>;
}
