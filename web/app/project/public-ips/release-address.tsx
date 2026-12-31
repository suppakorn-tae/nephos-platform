// Renders the N29 confirmation and emits the reviewed releasePublicIp intent.
import { ArrowRight, Trash2, TriangleAlert, X } from "lucide-react";
import { ErrorState } from "../../../components/feedback/read-state";
import * as AlertDialog from "../../../components/ui/alert-dialog";
import { Button } from "../../../components/ui/button";
import type { Ref as ResourceRef } from "../../../data/contract";
import "./release-address.css";

/** DELETE path parameters and the reviewed If-Match header. A successful release returns 204. */
export type ReleasePublicIpIntent = {
  projectId: string;
  publicIpId: string;
  ifMatch: string;
};

export type ReleaseAddressProps = {
  projectName: string;
  // Projection of PublicIp from listPublicIps, including the tag of the reviewed allocation.
  publicIp: { id: string; project_id: string; address: string; pool: ResourceRef; etag?: string };
  canRelease: boolean;
  open: boolean;
  pending?: boolean;
  failure?: { message: string; requestId?: string };
  onReview: (publicIpId: string) => void;
  onRelease: (intent: ReleasePublicIpIntent) => void;
  onCancel: () => void;
};

export function ReleaseAddress({
  projectName, publicIp, canRelease, open, pending = false, failure, onReview, onRelease, onCancel,
}: ReleaseAddressProps) {
  const { id, project_id, address, pool, etag } = publicIp;
  const canConfirm = canRelease && Boolean(etag) && !failure;
  return (
    <AlertDialog.Root open={open} onOpenChange={next => {
      if (next && canRelease) onReview(id);
      if (!next && !pending) onCancel();
    }}>
      {canRelease && <AlertDialog.Trigger asChild>
        <Button className="release-address-entry" aria-label={`Release ${address}`}>
          <Trash2 size={13} aria-hidden="true" /> Release
        </Button>
      </AlertDialog.Trigger>}
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="confirm-overlay" />
        <AlertDialog.Content className="confirm-dialog release-address-dialog">
          <header className="release-address-header">
            <TriangleAlert size={16} aria-hidden="true" />
            <AlertDialog.Title className="confirm-dialog-title">Release {address} to {pool.name}?</AlertDialog.Title>
            <Button className="release-address-close" aria-label="Close" title="Close" aria-disabled={pending}
              onClick={onCancel}><X size={14} aria-hidden="true" /></Button>
          </header>
          <div className="release-address-body">
            <AlertDialog.Description className="confirm-dialog-description">
              Once released, another workload can receive the address. Update any clients that still use it.
            </AlertDialog.Description>
            <div className="release-address-mapping">
              <dl><dt>Now · project {projectName}</dt><dd><code>{address}</code></dd></dl>
              <ArrowRight size={20} aria-hidden="true" />
              <dl><dt>After · {pool.name}</dt><dd>Available to others</dd></dl>
            </div>
            {failure && <ErrorState title="Could not release address" instruction={failure.message}
              requestId={failure.requestId} />}
          </div>
          <footer className="confirm-dialog-actions release-address-footer">
            <AlertDialog.Cancel asChild><Button aria-disabled={pending}>Cancel</Button></AlertDialog.Cancel>
            <Button variant="destructive" aria-disabled={!canConfirm} pending={pending} pendingLabel="Releasing…"
              onClick={() => {
                if (canConfirm && etag) onRelease({ projectId: project_id, publicIpId: id, ifMatch: etag });
              }}>Release</Button>
          </footer>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
