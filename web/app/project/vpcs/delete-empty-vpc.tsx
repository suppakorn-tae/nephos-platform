// Confirms deletion of the empty VPC selected by the collection owner.
import { TriangleAlert, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import type { VpcRow } from "./vpcs-view";
import "./delete-empty-vpc.css";

export type EmptyVpcDelete = {
  vpc: Pick<VpcRow, "id" | "name">;
  onClose: () => void;
  /** Supplied when the owner permits deleting the reviewed VPC. */
  onConfirm?: (vpcId: VpcRow["id"]) => void;
};

export function DeleteEmptyVpc({ vpc, onClose, onConfirm }: EmptyVpcDelete) {
  const titleId = useId();
  const impactId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    cancel.current?.focus();
    return () => element?.close();
  }, []);

  return <ModalDialog ref={dialog} role="alertdialog" aria-modal="true" className="confirm-dialog delete-empty-vpc"
    aria-labelledby={titleId} aria-describedby={impactId}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="delete-empty-vpc-header">
      <TriangleAlert size={16} aria-hidden="true" />
      <h2 className="confirm-dialog-title" id={titleId}>Delete {vpc.name}?</h2>
      <Button aria-label="Close" title="Close" onClick={onClose}><X size={14} aria-hidden="true" /></Button>
    </header>
    <p className="confirm-dialog-description" id={impactId}>
      {onConfirm ? "Remove all attached resources before deleting this VPC." : "You no longer have permission to delete this VPC."}
    </p>
    <footer className="confirm-dialog-actions">
      <Button ref={cancel} onClick={onClose}>Cancel</Button>
      <Button variant="destructive" disabled={!onConfirm} onClick={() => onConfirm?.(vpc.id)}>Delete VPC</Button>
    </footer>
  </ModalDialog>;
}
