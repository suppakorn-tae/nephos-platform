// Renders O26 from the activity owner's authorized projection of the selected event.
"use client";

import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { ErrorState } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import type { AuditEvent, Problem } from "../../../data/contract";
import "../../project/operations/operations.css";
import "./audit-event-details.css";

// listAuditEvents returns AuditEventList for the project (viewer role). The owner supplies
// the approved display fields from the event detail; this component renders props only.
type AuditEventDetailsRead =
  | {
      kind: "ready";
      event: Pick<AuditEvent, "id" | "actor" | "resource_id" | "resource_name" | "summary">;
      // The project display name under the title, e.g. "Project ml".
      project?: string;
      // The owner-approved action label, e.g. "Snapshot created".
      eventLabel?: string;
      // The owner-approved resource label when the raw name needs context.
      resourceLabel?: string;
      fields?: readonly { label: string; value: string }[];
      nextStep?: string;
    }
  | { kind: "error" | "denied"; requestId?: Problem["request_id"] };

export type AuditEventDetailsProps = {
  read: AuditEventDetailsRead;
  onClose: () => void;
};

export function AuditEventDetails({ read, onClose }: AuditEventDetailsProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const project = read.kind === "ready" ? read.project : undefined;

  useLayoutEffect(() => {
    const drawer = dialog.current!;
    drawer.showModal();
    heading.current?.focus();
    return () => drawer.close();
  }, []);

  function dismiss() {
    dialog.current?.close();
    onClose();
  }

  return <ModalDialog ref={dialog} className="operations-drawer audit-event-details" aria-labelledby={id}
    aria-describedby={project ? `${id}-project` : undefined}
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <div className="operations-layout">
      <header className="operations-header">
        <div>
          <h2 id={id} ref={heading} tabIndex={-1}>Audit event details</h2>
          {project && <p id={`${id}-project`}>Project {project}</p>}
        </div>
        <Button className="operations-close" aria-label="Close audit event details" title="Close"
          onClick={dismiss}><X size={14} aria-hidden="true" /></Button>
      </header>
      <div className="operations-body" role="region" aria-label="Audit event details" tabIndex={0}>
        {read.kind === "ready" ? <>
          <dl className="operation-refusal-metadata">
            <div><dt>Event</dt><dd><strong>{read.eventLabel || read.event.summary || "Unavailable"}</strong></dd></div>
            <div><dt>Actor</dt><dd>{read.event.actor.name}</dd></div>
            <div><dt>Resource</dt><dd>{read.resourceLabel || read.event.resource_name || read.event.resource_id}</dd></div>
            {read.fields?.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
          {read.nextStep && <section className="operations-next">
            <h3>Next step</h3>
            <p>{read.nextStep}</p>
          </section>}
        </> : <ErrorState title="Could not load audit event"
          instruction={read.kind === "denied"
            ? "You don’t have permission to view audit events in this project."
            : "Close this view and open the event from Event history again."}
          requestId={read.requestId} />}
      </div>
      <footer className="operations-footer">
        <Button onClick={dismiss}>Close</Button>
      </footer>
    </div>
  </ModalDialog>;
}
