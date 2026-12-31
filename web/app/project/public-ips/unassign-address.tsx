"use client";

import { ArrowRight, TriangleAlert, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { ErrorState } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import type { Ref as ResourceRef } from "../../../data/contract";
import "./unassign-address.css";

/** unassignPublicIp path parameters and reviewed If-Match header. The POST has no body. */
export type UnassignPublicIpIntent = {
  projectId: string;
  publicIpId: string;
  ifMatch: string;
};

type Address = {
  id: string;
  address: string;
  etag?: string;
  currentOrb: ResourceRef | null;
};

type Unassign = (intent: UnassignPublicIpIntent) => void;

export function UnassignAddressAction({ publicIp, canUnassign, onReview }: {
  publicIp: Address;
  canUnassign: boolean;
  onReview: (publicIpId: string, trigger: HTMLButtonElement) => void;
}) {
  if (!canUnassign || !publicIp.currentOrb) return null;

  return <Button aria-haspopup="dialog" aria-label={`Unassign ${publicIp.address}`}
    onClick={event => onReview(publicIp.id, event.currentTarget)}>Unassign</Button>;
}

export type UnassignAddressProps = {
  project: ResourceRef;
  publicIp: Address & { currentOrb: ResourceRef };
  canUnassign: boolean;
  pending?: boolean;
  failure?: {
    message: string;
    requestId?: string;
    /** Supply after the owner has resolved any prerequisites for another attempt. */
    onRetry?: Unassign;
  };
  returnFocusTo: HTMLElement;
  onUnassign: Unassign;
  onCancel: () => void;
};

export function UnassignAddress({
  project, publicIp, canUnassign, pending = false, failure, returnFocusTo, onUnassign, onCancel,
}: UnassignAddressProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const { address, currentOrb, etag } = publicIp;
  const intent = canUnassign && etag ? { projectId: project.id, publicIpId: publicIp.id, ifMatch: etag } : null;
  const retry = failure?.onRetry;

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    cancel.current?.focus();
    return () => {
      element?.close();
      if (returnFocusTo.isConnected) returnFocusTo.focus({ preventScroll: true });
    };
  }, [returnFocusTo]);

  return <ModalDialog ref={dialog} className="confirm-dialog unassign-address-dialog"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-impact`}
    onCancel={event => {
      event.preventDefault();
      if (!pending) onCancel();
    }}>
    <header className="unassign-address-header">
      <TriangleAlert size={16} aria-hidden="true" />
      <h2 className="confirm-dialog-title" id={`${id}-title`}>Unassign {address} from {currentOrb.name}?</h2>
      <Button aria-label="Close" aria-disabled={pending} onClick={onCancel}>
        <X size={14} aria-hidden="true" />
      </Button>
    </header>
    <div className="unassign-address-body">
      <p className="confirm-dialog-description" id={`${id}-impact`}>
        The address stays allocated to {project.name}. Assign it to another Orb or release it to the pool later.
      </p>
      <div className="unassign-address-mapping">
        <dl><dt>Now · {currentOrb.name}</dt><dd><code>{address}</code></dd></dl>
        <ArrowRight aria-hidden="true" size={20} />
        <dl><dt>After · project {project.name}</dt><dd>Unassigned</dd></dl>
      </div>
      {failure && <ErrorState title="Could not unassign address" instruction={failure.message}
        requestId={failure.requestId} action={retry && <Button aria-disabled={!intent}
          pending={pending} pendingLabel="Retrying…" onClick={() => { if (intent) retry(intent); }}>
          Retry
        </Button>} />}
    </div>
    <footer className="confirm-dialog-actions unassign-address-footer">
      <Button ref={cancel} aria-disabled={pending} onClick={onCancel}>Cancel</Button>
      <Button variant="destructive" aria-disabled={!intent || Boolean(failure)}
        pending={pending && !failure} pendingLabel="Unassigning…"
        onClick={() => { if (intent) onUnassign(intent); }}>Unassign</Button>
    </footer>
  </ModalDialog>;
}
