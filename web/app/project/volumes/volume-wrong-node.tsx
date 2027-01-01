// S17 renders the node mismatch for attachVolume and returns control to the Orb picker.
"use client";

import { TriangleAlert, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import type { GetOrbDetails } from "../orbs/orb-details";
import type { VolumeListRow } from "./volumes-view";
import "../../admin/users/_edit-user/edit-user.css";
import "./volume-wrong-node.css";

// The generated binding lacks the Volume and Orb node fields needed for S17.
// Reuse the local projections of Volume.node and Orb.home_node.
type AttachVolumeSource = Pick<VolumeListRow, "id" | "name" | "node">;
type AttachOrbTarget = Pick<GetOrbDetails, "id" | "name" | "home_node">;

export type ChooseAnotherOrbIntent = { projectId: string; volumeId: string; nodeId: string };

type Props = {
  projectId: string;
  volume: AttachVolumeSource;
  orb: AttachOrbTarget;
  onClose: () => void;
  /** Supply when the owner allows the member to return to the attach flow. */
  onChooseAnotherOrb?: (scope: ChooseAnotherOrbIntent) => void;
};

export function VolumeWrongNode(props: Props) {
  if (props.volume.node.id === props.orb.home_node.id) return null;
  return <WrongNodeDrawer {...props} />;
}

function WrongNodeDrawer({ projectId, volume, orb, onClose, onChooseAnotherOrb }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    close.current?.focus();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  return <ModalDialog ref={dialog} className="edit-user-drawer volume-wrong-node-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-instruction`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`}>Wrong node</h2>
        <p>Attach volume</p>
      </div>
      <Button aria-label="Close wrong node drawer" title="Close" onClick={onClose}>
        <X size={14} aria-hidden="true" />
      </Button>
    </header>
    <div className="edit-user-body volume-wrong-node-body">
      <dl className="volume-wrong-node-summary">
        <dt>Volume</dt>
        <dd><strong>{volume.name} · {volume.node.name}</strong></dd>
        <dt>Orb</dt>
        <dd>{orb.name} · {orb.home_node.name}</dd>
      </dl>
      <Alert tone="error" className="volume-wrong-node-alert">
        <strong><TriangleAlert size={14} aria-hidden="true" /> Node mismatch</strong>
        <p id={`${id}-instruction`}>The volume and Orb must be on the same node. Pick an Orb on {volume.node.name}.</p>
      </Alert>
      <section aria-labelledby={`${id}-nodes`} className="volume-wrong-node-comparison">
        <h3 id={`${id}-nodes`}>Different nodes</h3>
        <div className="volume-wrong-node-cards">
          <div className="volume-wrong-node-card">
            <span>Volume · {volume.name}</span>
            <strong>{volume.node.name}</strong>
          </div>
          <span className="volume-wrong-node-symbol" aria-hidden="true">≠</span>
          <div className="volume-wrong-node-card volume-wrong-node-target">
            <span>Orb · {orb.name}</span>
            <strong>{orb.home_node.name}</strong>
          </div>
        </div>
      </section>
    </div>
    <footer className="edit-user-footer volume-wrong-node-footer">
      <Button ref={close} onClick={onClose}>Close</Button>
      {onChooseAnotherOrb && <Button variant="primary"
        onClick={() => onChooseAnotherOrb({ projectId, volumeId: volume.id, nodeId: volume.node.id })}>
        Choose another Orb
      </Button>}
    </footer>
  </ModalDialog>;
}
