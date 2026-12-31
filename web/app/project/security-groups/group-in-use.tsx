import { TriangleAlert, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import type { Problem } from "../../../data/contract";
import type { SecurityGroupRow } from "./security-group-actions";
import "../../admin/users/_edit-user/edit-user.css";
import "./group-in-use.css";

export type BlockedGroupDelete = {
  group: Pick<SecurityGroupRow, "id" | "name" | "vpc" | "members">;
  problem: Pick<Problem, "request_id"> & {
    status: 409;
    code: Extract<Problem["code"], "RESOURCE_IN_USE">;
  };
  onClose: () => void;
  /** Supplied when the owner permits returning to the selected group's details. */
  onBackToDetails?: (groupId: SecurityGroupRow["id"]) => void;
};

export function GroupInUse({ group, problem, onClose, onBackToDetails }: BlockedGroupDelete) {
  const titleId = useId();
  const reasonId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => element?.close();
  }, []);

  const { members } = group;
  const count = members?.length ?? 0;
  const attachment = count === 1 ? "the attached Orb" : count === 2 ? "both Orbs" : "all attached Orbs";

  return <ModalDialog ref={dialog} className="edit-user-drawer group-in-use"
    aria-labelledby={titleId} aria-describedby={reasonId}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 ref={heading} tabIndex={-1} id={titleId}>Group in use</h2>
        <p>Security groups</p>
      </div>
      <Button aria-label="Close group in use" title="Close" onClick={onClose}><X size={16} aria-hidden="true" /></Button>
    </header>
    <div className="edit-user-body group-in-use-body">
      <dl className="group-in-use-fields">
        <dt>Group</dt><dd><strong>{group.name}</strong></dd>
        <dt>VPC</dt><dd>{group.vpc.name}</dd>
        <dt>Attached to</dt><dd>{members?.map(orb => orb.name).join(", ") || "Unavailable"}</dd>
      </dl>
      <Alert className="feedback-alert group-in-use-alert" tone="error">
        <h3><TriangleAlert size={16} aria-hidden="true" />
          {count === 1 ? "An attached Orb blocks deletion" : "Attached Orbs block deletion"}</h3>
        <p id={reasonId}>Remove the group from {attachment} before deleting it. Check that the remaining rules still allow access.</p>
        {problem.request_id && <p>Request ID <code>{problem.request_id}</code></p>}
        {!onBackToDetails && <p>You no longer have access to this group’s details.</p>}
      </Alert>
      {Boolean(count) && <div className="group-in-use-relationships" role="group" aria-label="Security group attachments">
        <div className="group-in-use-source"><span>Security group</span><strong>{group.name}</strong></div>
        <ul className="group-in-use-orbs" role="list">
          {members?.map(orb => <li key={orb.id}><span>Attached Orb</span><strong>{orb.name}</strong></li>)}
        </ul>
      </div>}
    </div>
    <footer className="edit-user-footer">
      <Button onClick={onClose}>Close</Button>
      <Button variant="primary" disabled={!onBackToDetails}
        onClick={() => onBackToDetails?.(group.id)}>Back to group details</Button>
    </footer>
  </ModalDialog>;
}
