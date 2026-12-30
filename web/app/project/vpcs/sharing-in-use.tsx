// Renders N20 after the VPC sharing owner observes RESOURCE_IN_USE.
"use client";

import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import "../../admin/users/_edit-user/edit-user.css";
import "./sharing-in-use.css";

type Props = {
  /** Name from the parent's authorized getVpc read. */
  networkName: string;
  /** Name from the selected share in the consuming project. */
  projectName: string;
  /** Optional workload_count from the same share. Includes stopped Orbs. */
  workloadCount?: number;
  onClose: () => void;
  onBackToSharing: () => void;
};

export function SharingInUse({ networkName, projectName, workloadCount, onClose, onBackToSharing }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => element?.close();
  }, []);

  const orbLabel = workloadCount === 1 ? "Orb" : "Orbs";

  return <ModalDialog ref={dialog} className="edit-user-drawer sharing-in-use-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-reason`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 ref={heading} tabIndex={-1} id={`${id}-title`}>Sharing in use</h2>
        <p>Stop sharing VPC</p>
      </div>
      <Button aria-label="Close sharing in use" title="Close" onClick={onClose}>×</Button>
    </header>
    <div className="edit-user-body sharing-in-use-body">
      <dl className="sharing-in-use-fields">
        <dt>Network</dt><dd><strong>{networkName}</strong></dd>
        <dt>Shared with</dt><dd>{projectName}</dd>
        <dt>Attached Orbs</dt><dd>{workloadCount ?? "Unavailable"}</dd>
      </dl>
      <Alert className="feedback-alert sharing-in-use-alert" tone="error">
        <h3><span aria-hidden="true">⚠︎</span> Peer project still uses this network</h3>
        <p id={`${id}-reason`}>The other project must move or remove its Orbs before you can stop sharing this VPC.</p>
      </Alert>
      <div className="sharing-in-use-path" role="group" aria-label="Workloads using the shared VPC">
        <div><span>Shared VPC</span><strong>{networkName}</strong></div>
        <span className="sharing-in-use-link" aria-hidden="true" />
        <div><span>{projectName}</span><strong>{workloadCount === undefined
          ? "Orb count unavailable" : `${workloadCount} attached ${orbLabel}`}</strong></div>
      </div>
    </div>
    <footer className="edit-user-footer">
      <Button onClick={onClose}>Close</Button>
      <Button variant="primary" onClick={onBackToSharing}>Back to VPC sharing</Button>
    </footer>
  </ModalDialog>;
}
