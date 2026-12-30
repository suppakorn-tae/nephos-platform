// Renders N16 when the VPC detail owner reports a blocked deleteSubnet.
"use client";

import { TriangleAlert, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import "../../admin/users/_edit-user/edit-user.css";
import "./subnet-in-use.css";

type Props = {
  /** The selected subnet from an authorized read. */
  subnet: { id: string; name: string; cidr: string };
  /** Count from the owner's current attachment data, when available. */
  orbCount?: number;
  onClose: () => void;
  /** Omit when the selected subnet's details are no longer accessible. */
  onBackToDetails?: (subnetId: string) => void;
};

export function SubnetInUse({ subnet, orbCount, onClose, onBackToDetails }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => element?.close();
  }, []);

  const workloadSummary = orbCount === undefined ? "Orb count unavailable"
    : `${orbCount} ${orbCount === 1 ? "Orb" : "Orbs"}`;

  return <ModalDialog ref={dialog} className="edit-user-drawer subnet-in-use"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-reason`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 ref={heading} tabIndex={-1} id={`${id}-title`}>Subnet in use</h2>
        <p>Delete subnet</p>
      </div>
      <Button aria-label="Close subnet in use" title="Close" onClick={onClose}><X size={16} aria-hidden="true" /></Button>
    </header>
    <div className="edit-user-body subnet-in-use-body">
      <dl className="subnet-in-use-fields">
        <dt>Subnet</dt><dd><strong>{subnet.name}</strong></dd>
        <dt>Range</dt><dd><code>{subnet.cidr}</code></dd>
        <dt>Orbs</dt><dd>{orbCount ?? "Unavailable"}</dd>
      </dl>
      <Alert className="feedback-alert subnet-in-use-alert" tone="error">
        <h3><TriangleAlert size={16} aria-hidden="true" />
          {orbCount === 1 ? "An attached Orb blocks deletion" : "Attached Orbs block deletion"}</h3>
        <p id={`${id}-reason`}>Remove the resources using this subnet before deleting it.</p>
        {!onBackToDetails && <p>You no longer have access to this subnet’s details.</p>}
      </Alert>
      <div className="subnet-in-use-dependency" role="group" aria-label="Subnet workload dependency">
        <div><span>Subnet</span><strong>{subnet.name}</strong></div>
        <span className="subnet-in-use-connector" aria-hidden="true" />
        <div><span>Attached workloads</span><strong>{workloadSummary}</strong></div>
      </div>
    </div>
    <footer className="edit-user-footer">
      <Button onClick={onClose}>Close</Button>
      <Button variant="primary" aria-disabled={!onBackToDetails}
        onClick={() => onBackToDetails?.(subnet.id)}>Back to subnet details</Button>
    </footer>
  </ModalDialog>;
}
