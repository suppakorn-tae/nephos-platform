import { TriangleAlert, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import type { Problem } from "../../../data/contract";
import type { VpcRow } from "./vpcs-view";
import "../../admin/users/_edit-user/edit-user.css";
import "./vpc-in-use.css";

export type BlockedVpcDelete = {
  vpc: Pick<VpcRow, "id" | "name" | "subnetCount" | "sharedWith">;
  problem: Pick<Problem, "request_id"> & { status: 409; code: Extract<Problem["code"], "RESOURCE_IN_USE"> };
  onClose: () => void;
  /** Supplied when the owner permits opening the selected VPC details. */
  onBackToDetails?: (vpcId: VpcRow["id"]) => void;
};

export function VpcInUse({ vpc, problem, onClose, onBackToDetails }: BlockedVpcDelete) {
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

  const { subnetCount, sharedWith } = vpc;
  const sharing = sharedWith ? sharedWith.map(project => project.name).join(", ") || "None" : "Unavailable";
  const subnets = subnetCount === undefined ? "Subnet count unavailable"
    : `${subnetCount} ${subnetCount === 1 ? "subnet" : "subnets"}`;

  return <ModalDialog ref={dialog} className="edit-user-drawer vpc-in-use"
    aria-labelledby={titleId} aria-describedby={reasonId}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 ref={heading} tabIndex={-1} id={titleId}>VPC in use</h2>
        <p>Delete VPC</p>
      </div>
      <Button aria-label="Close VPC in use" title="Close" onClick={onClose}><X size={16} aria-hidden="true" /></Button>
    </header>
    <div className="edit-user-body vpc-in-use-body">
      <dl className="vpc-in-use-fields">
        <dt>Network</dt><dd><strong>{vpc.name}</strong></dd>
        <dt>Subnets</dt><dd>{subnetCount ?? "Unavailable"}</dd>
        <dt>Shared with</dt><dd>{sharing}</dd>
      </dl>
      <Alert className="feedback-alert vpc-in-use-alert" tone="error">
        <h3><TriangleAlert size={16} aria-hidden="true" />Resources block deletion</h3>
        <p id={reasonId}>Move or remove the workloads using this VPC first. Only the owner project can delete it.</p>
        {problem.request_id && <p>Request ID <code>{problem.request_id}</code></p>}
        {!onBackToDetails && <p>You no longer have access to this VPC’s details.</p>}
      </Alert>
      <div className="vpc-in-use-relationships" role="group" aria-label="VPC relationships">
        <div className="vpc-in-use-network"><span>VPC</span><strong>{vpc.name}</strong></div>
        <div className="vpc-in-use-branches">
          <div><span>Contains</span><strong>{subnets}</strong></div>
          <div><span>Shared with</span><strong>{sharing}</strong></div>
        </div>
      </div>
    </div>
    <footer className="edit-user-footer">
      <Button onClick={onClose}>Close</Button>
      <Button variant="primary" disabled={!onBackToDetails}
        onClick={() => onBackToDetails?.(vpc.id)}>Back to VPC details</Button>
    </footer>
  </ModalDialog>;
}
