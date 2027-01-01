// Renders A72 from the audit owner's authorized projection of the selected event.
"use client";

import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { ErrorState } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import type { AuditEvent, Problem } from "../../../data/contract";
import "../../project/operations/operations.css";
import "./cluster-audit-event.css";

type ClusterAuditEventRead =
  | {
      kind: "ready";
      event: Pick<AuditEvent, "id" | "actor" | "resource_id" | "resource_name" | "summary">;
      category?: string;
      actionLabel?: string;
      resourceLabel?: string;
      // The owner supplies approved display fields from audit detail.
      fields?: readonly { label: string; value: string }[];
      nextStep?: string;
    }
  | { kind: "error" | "denied"; requestId?: Problem["request_id"] };

export function ClusterAuditEvent({ read, onClose }: {
  read: ClusterAuditEventRead;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const category = read.kind === "ready" ? read.category : undefined;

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

  return <ModalDialog ref={dialog} className="operations-drawer cluster-audit-event" aria-labelledby={id}
    aria-describedby={category ? `${id}-category` : undefined}
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <div className="operations-layout">
      <header className="operations-header">
        <div>
          <h2 id={id} ref={heading} tabIndex={-1}>Cluster audit event</h2>
          {category && <p id={`${id}-category`}>{category}</p>}
        </div>
        <Button className="operations-close" aria-label="Close cluster audit event" title="Close"
          onClick={dismiss}><X size={14} aria-hidden="true" /></Button>
      </header>
      <div className="operations-body" role="region" aria-label="Audit event details" tabIndex={0}>
        {read.kind === "ready" ? <>
          <dl className="operation-refusal-metadata">
            <div><dt>Action</dt><dd><strong>{read.actionLabel || read.event.summary || "Unavailable"}</strong></dd></div>
            <div><dt>Resource</dt><dd>{read.resourceLabel || read.event.resource_name || read.event.resource_id}</dd></div>
            <div><dt>Actor</dt><dd>{read.event.actor.name}</dd></div>
            {read.fields?.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
          {read.nextStep && <section className="operations-next">
            <h3>Next step</h3>
            <p>{read.nextStep}</p>
          </section>}
        </> : <ErrorState title="Could not load audit event"
          instruction={read.kind === "denied" ? "You need cluster administrator access to view this event."
            : "Close this view and open the event from the audit log again."}
          requestId={read.requestId} />}
      </div>
      <footer className="operations-footer">
        <Button onClick={dismiss}>Close</Button>
      </footer>
    </div>
  </ModalDialog>;
}
