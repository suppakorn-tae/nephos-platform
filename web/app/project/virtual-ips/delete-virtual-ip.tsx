import { TriangleAlert, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import type { VirtualIpRow } from "./virtual-ips-view";
import "./delete-virtual-ip.css";

// deleteVirtualIp takes the project and VIP IDs and the reviewed If-Match, with no body.
export type DeleteVirtualIpRequest = {
  projectId: string;
  vipId: string;
  ifMatch: string;
};

export type VirtualIpDeleteConfirmation = DeleteVirtualIpRequest & {
  pending?: boolean;
  failure?: readonly string[];
  onConfirm: (request: DeleteVirtualIpRequest) => void;
};

export function DeleteVirtualIp({ confirmation, row, onCancel }: {
  confirmation: VirtualIpDeleteConfirmation;
  row: VirtualIpRow;
  onCancel: () => void;
}) {
  const { projectId, vipId, ifMatch, pending, failure, onConfirm } = confirmation;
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

  const holderNotice = row.state === "unheld" ? "This address has no current holder."
    : row.holder ? `This address is held by ${row.holder.name}.` : "The current holder is unavailable.";

  return <ModalDialog ref={dialog} role="alertdialog" aria-modal="true" className="confirm-dialog delete-virtual-ip"
    aria-labelledby={titleId} aria-describedby={impactId} onCancel={event => {
      event.preventDefault();
      if (!pending) onCancel();
    }}>
    <header className="delete-virtual-ip-header">
      <TriangleAlert size={16} aria-hidden="true" />
      <h2 className="confirm-dialog-title" id={titleId}>Delete {row.address}?</h2>
      <Button aria-label="Close" aria-disabled={pending} onClick={onCancel}><X size={14} aria-hidden="true" /></Button>
    </header>
    <div className="delete-virtual-ip-impact">
      <p className="confirm-dialog-description" id={impactId}>
        {row.canDelete ? `${holderNotice} Remove it from failover configurations before returning it to the subnet.`
          : "You no longer have permission to delete this virtual IP."}
      </p>
      <ValidationMessage scope="form" messages={failure ?? []} />
    </div>
    <footer className="confirm-dialog-actions">
      <Button ref={cancel} aria-disabled={pending} onClick={onCancel}>Cancel</Button>
      <Button variant="destructive" disabled={!row.canDelete} pending={pending}
        onClick={() => onConfirm({ projectId, vipId, ifMatch })}>Delete IP</Button>
    </footer>
  </ModalDialog>;
}
