// S13 renders the detach confirmation from the S3 volume details flow and emits the detachVolume intent.
"use client";

import { ArrowRight, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, type RefObject } from "react";
import { Alert } from "../../../components/feedback/alert";
import * as AlertDialog from "../../../components/ui/alert-dialog";
import { Button } from "../../../components/ui/button";
import type { Ref } from "../../../data/contract";
import "./volume-detach.css";

// The generated web binding does not yet include detachVolume. This is the S13
// projection of the operation in api/nephos-api.yaml: the project and volume
// path parameters plus the Idempotency-Key and If-Match headers. It carries no
// request body. The owner handles the API call, the 202 acceptance and the 412 review.
export type DetachVolumeRequest = {
  target: { project: string; volume: string };
  ifMatch: string;
  idempotencyKey: string;
};

export type VolumeDetachProps = {
  project: string;
  volume: Pick<Ref, "id" | "name">;
  /** The Orb the volume is attached to; S13 is only offered while the volume is in use. */
  attachedTo: Pick<Ref, "id" | "name">;
  /** The node the volume stays on after detachment. */
  node: Pick<Ref, "id" | "name">;
  /** Strong ETag from the last read; a stale tag comes back as 412 for the owner to review. */
  ifMatch: string;
  idempotencyKey: string;
  pending?: boolean;
  failure?: string;
  returnFocus: RefObject<HTMLElement | null>;
  /** Omit when detachVolume is not allowed for the current role. */
  onDetach?: (request: DetachVolumeRequest) => void;
  onCancel: (target: DetachVolumeRequest["target"]) => void;
};

export function VolumeDetach(props: VolumeDetachProps) {
  return <DetachDialog key={JSON.stringify([props.project, props.volume.id])} {...props} />;
}

function DetachDialog({ project, volume, attachedTo, node, ifMatch, idempotencyKey,
  pending = false, failure, returnFocus, onDetach, onCancel }: VolumeDetachProps) {
  const target = { project, volume: volume.id };
  const cancel = useRef<HTMLButtonElement>(null);
  const editable = !!onDetach && !pending;

  useEffect(() => {
    const opener = returnFocus.current;
    const frame = requestAnimationFrame(() => cancel.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      opener?.focus();
    };
  }, [returnFocus]);

  function dismiss() {
    if (!pending) onCancel(target);
  }

  function submit() {
    if (!editable) return;
    onDetach?.({ target, ifMatch, idempotencyKey });
  }

  return <AlertDialog.Root open onOpenChange={open => { if (!open) dismiss(); }}>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="confirm-overlay" />
      <AlertDialog.Content className="confirm-dialog volume-detach-dialog"
        onEscapeKeyDown={event => { if (pending) event.preventDefault(); }}
        onOpenAutoFocus={event => event.preventDefault()}
        onCloseAutoFocus={event => event.preventDefault()}>
        <header className="volume-detach-header">
          <TriangleAlert size={16} aria-hidden="true" />
          <AlertDialog.Title className="confirm-dialog-title">
            Detach {volume.name} from {attachedTo.name}?
          </AlertDialog.Title>
          <Button className="volume-detach-close" aria-label="Close" title="Close"
            aria-disabled={pending} onClick={dismiss}>
            <X size={14} aria-hidden="true" />
          </Button>
        </header>
        <div className="volume-detach-body">
          <AlertDialog.Description className="confirm-dialog-description">
            Unmount the filesystem inside the guest first. The volume stays on {node.name} after detachment.
          </AlertDialog.Description>
          {failure && <Alert tone="error">{failure}</Alert>}
          {!onDetach && <Alert tone="warning">Detach is unavailable.</Alert>}
          <div className="volume-detach-compare">
            <div className="volume-detach-side">
              <span>Before · {attachedTo.name}</span>
              <strong>{volume.name}</strong>
            </div>
            <ArrowRight className="volume-detach-arrow" size={16} aria-hidden="true" />
            <div className="volume-detach-side volume-detach-after">
              <span>After · {node.name}</span>
              <strong>Detached</strong>
            </div>
          </div>
        </div>
        <footer className="confirm-dialog-actions volume-detach-footer">
          <AlertDialog.Cancel asChild>
            <Button ref={cancel} aria-disabled={pending}>Cancel</Button>
          </AlertDialog.Cancel>
          <Button variant="destructive" pending={pending} pendingLabel="Detaching…"
            aria-disabled={!editable} onClick={submit}>Detach</Button>
        </footer>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}
