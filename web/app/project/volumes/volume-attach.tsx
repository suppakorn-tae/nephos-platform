// Renders S4 from the owner's current volume, candidates and draft, and emits the attach intent.
"use client";

import { Copy, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type FormEvent } from "react";
import { Alert } from "../../../components/feedback/alert";
import { EmptyState } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Label } from "../../../components/ui/label";
import { RadioGroup, RadioGroupItem } from "../../../components/ui/radio-group";
import { StatusBadge } from "../../../components/ui/status-badge";
import "../../admin/users/_edit-user/edit-user.css";
import type { VolumeListRow } from "./volumes-view";
import "./volume-attach.css";

// attachVolume is not in the generated web binding yet. The intent carries the
// route scope, the two required headers and the AttachRequest body from OpenAPI.
export type AttachVolumeIntent = {
  projectId: string;
  volumeId: string;
  ifMatch: string;
  idempotencyKey: string;
  body: { workload_id: string };
};

export type AttachOrbCandidate = {
  id: string;
  name: string;
  status: string;
  statusTone: "success" | "neutral" | "warning" | "error";
  diskSlots: { used: number; total: number } | null;
  unavailableReason?: string;
  preview?: {
    device: string;
    hotAttach: boolean;
    /** Supply only when the owner knows the disk is safe to format. */
    formatCommand?: string;
  };
};

type AttachFailure =
  | { kind: "rejected"; instruction: string }
  | { kind: "stale"; instruction: string; onRefresh: () => void };

export type VolumeAttachProps = {
  projectId: string;
  volume: Pick<VolumeListRow, "id" | "name" | "node">;
  /** Current same-node candidates scoped by the feature owner. */
  candidates: readonly AttachOrbCandidate[];
  workloadId: string;
  ifMatch: string;
  idempotencyKey: string;
  pending?: boolean;
  failure?: AttachFailure;
  onWorkloadChange: (workloadId: string) => void;
  /** Supply only while the owner permits attachVolume for this volume. */
  onAttach?: (intent: AttachVolumeIntent) => void;
  onCopyCommand: (command: string) => void;
  onClose: () => void;
};

export function VolumeAttach({ projectId, volume, candidates, workloadId, ifMatch, idempotencyKey,
  pending = false, failure, onWorkloadChange, onAttach, onCopyCommand, onClose }: VolumeAttachProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const initialOrb = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const selected = candidates.find(candidate => candidate.id === workloadId);
  const editable = !!onAttach && !pending && failure?.kind !== "stale";
  const firstEligible = candidates.find(candidate => !candidate.unavailableReason);
  const eligibleSelection = selected && !selected.unavailableReason ? selected : undefined;
  const initialCandidate = eligibleSelection ?? firstEligible;
  const preview = eligibleSelection?.preview;
  const formatCommand = preview?.formatCommand;

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    (initialOrb.current ?? cancel.current)?.focus();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (editable && element?.open && !element.contains(document.activeElement)) {
      (initialOrb.current ?? cancel.current)?.focus();
    }
  }, [editable]);

  function dismiss() {
    if (!pending) onClose();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editable || !eligibleSelection) return;
    onAttach?.({
      projectId, volumeId: volume.id, ifMatch, idempotencyKey,
      body: { workload_id: eligibleSelection.id },
    });
  }

  return <ModalDialog ref={dialog} className="edit-user-drawer volume-attach-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-subtitle`}
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`}>Attach {volume.name}</h2>
        <p id={`${id}-subtitle`}>{volume.name} is on {volume.node.name}, so only Orbs on {volume.node.name} can use it.</p>
      </div>
      <Button aria-label="Close" title="Close" aria-disabled={pending} onClick={dismiss}>
        <X size={16} aria-hidden="true" />
      </Button>
    </header>
    <form className="edit-user-form" onSubmit={submit}>
      <div className="edit-user-body volume-attach-body">
        {failure && <Alert tone="error" action={failure.kind === "stale"
          ? <Button aria-disabled={pending} onClick={failure.onRefresh}>Refresh and review</Button>
          : undefined}>{failure.instruction}</Alert>}
        {!onAttach && <Alert tone="warning">Attach is unavailable.</Alert>}
        {candidates.length === 0 ? <EmptyState message={`No Orbs are available on ${volume.node.name}.`} />
          : <RadioGroup className="volume-attach-candidates" aria-label="Orb" value={workloadId}
            disabled={!editable} onValueChange={onWorkloadChange}>
            <div className="volume-attach-columns" aria-hidden="true">
              <span /><span>Orb</span><span>Status</span><span>Disks</span>
            </div>
            {candidates.map(candidate => {
              const row = `${id}-${candidate.id}`;
              return <Label key={candidate.id} htmlFor={row} className="volume-attach-candidate">
                <RadioGroupItem id={row} ref={editable && candidate === initialCandidate ? initialOrb : undefined}
                  value={candidate.id} disabled={!!candidate.unavailableReason}
                  aria-labelledby={`${row}-name`} aria-describedby={`${row}-status ${row}-disks${candidate.unavailableReason ? ` ${row}-reason` : ""}`} />
                <strong id={`${row}-name`}>{candidate.name}</strong>
                <span id={`${row}-status`}><StatusBadge variant={candidate.statusTone}>{candidate.status}</StatusBadge></span>
                <span id={`${row}-disks`}>{candidate.diskSlots
                  ? `${candidate.diskSlots.used} of ${candidate.diskSlots.total} slots` : "Slots unavailable"}</span>
                {candidate.unavailableReason && <span id={`${row}-reason`} className="volume-attach-reason">
                  {candidate.unavailableReason}
                </span>}
              </Label>;
            })}
          </RadioGroup>}
        {eligibleSelection && <dl className="volume-attach-preview">
          <dt>Device</dt><dd>{preview ? <code>{preview.device}</code> : "Unavailable"}</dd>
          <dt>Hot attach</dt><dd>{preview ? (preview.hotAttach ? `Yes, ${eligibleSelection.name} keeps running` : "No") : "Unavailable"}</dd>
        </dl>}
        {eligibleSelection && formatCommand && <div className="volume-attach-format">
          <p>Inside {eligibleSelection.name}, format and mount it once:</p>
          <div className="volume-attach-command">
            <code>{formatCommand}</code>
            <Button aria-label="Copy format command" title="Copy format command" onClick={() => onCopyCommand(formatCommand)}>
              <Copy size={14} aria-hidden="true" />
            </Button>
          </div>
        </div>}
      </div>
      <footer className="edit-user-footer">
        <Button ref={cancel} aria-disabled={pending} onClick={dismiss}>Cancel</Button>
        <Button type="submit" variant="primary" pending={pending} pendingLabel="Attaching…"
          aria-disabled={!editable || !eligibleSelection}>Attach</Button>
      </footer>
    </form>
  </ModalDialog>;
}
