"use client";

import { TriangleAlert, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { ErrorState } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import type { Device, Problem } from "../../../data/contract";
import "../operations/operations.css";
import "./device-unavailable.css";

const resourceLabels = { hardware: "Hardware", image: "Image", storage: "Storage" } as const;

export type DeviceUnavailableState = {
  deviceId: Device["id"];
  // An observed placement rejection from the owner, when the device read alone doesn't explain it.
  rejection?: Pick<Problem, "title" | "detail" | "request_id"> & {
    affectedResources?: readonly { kind: keyof typeof resourceLabels; name: string }[];
  };
  onClose: () => void;
  // Supply this action only when the user can return to device selection.
  onChooseAnotherDevice?: (deviceId: Device["id"]) => void;
};

function deviceProblem(device: Device) {
  if (device.node_up === false) return {
    title: "Node down", detail: "Choose a device on a node that is available.",
  };
  if (device.state === "attached") return {
    title: "Device already assigned",
    detail: "A passthrough device can serve one Orb at a time. Pick a free device on the target node.",
  };
  if (device.state !== "assigned") return {
    title: "Device unavailable to this project", detail: "Choose a device assigned to this project.",
  };
}

export function DeviceUnavailable({ device, state }: { device?: Device; state: DeviceUnavailableState }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { rejection, onClose, onChooseAnotherDevice } = state;
  const problem = rejection ?? (device && deviceProblem(device));
  const resources = rejection?.affectedResources;

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => element?.close();
  }, []);

  return <ModalDialog ref={dialog} className="operations-drawer c50" aria-labelledby={id}
    aria-describedby={device ? `${id}-host` : undefined}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="operations-layout">
      <header className="operations-header">
        <div>
          <h2 id={id} ref={heading} tabIndex={-1}>Device unavailable</h2>
          {device && <p id={`${id}-host`}>Hardware on {device.node.name}</p>}
        </div>
        <Button className="operations-close" aria-label="Close device unavailable" onClick={onClose}>
          <X size={14} aria-hidden="true" />
        </Button>
      </header>
      <div className="operations-body">
        {(device || resources?.length) ? <dl className="operation-refusal-metadata">
          {device && <>
            <div><dt>Device</dt><dd><strong>{device.description}</strong></dd></div>
            <div><dt>Host</dt><dd>{device.node.name}</dd></div>
            <div><dt>Assigned to</dt><dd>{device.attached_to?.name ?? "—"}</dd></div>
          </>}
          {resources?.map(({ kind, name }) =>
            <div key={`${kind}:${name}`}><dt>{resourceLabels[kind]}</dt><dd>{name}</dd></div>)}
        </dl> : null}
        {problem ? <Alert tone="error" className="operation-refusal-message c50-notice">
          <strong><TriangleAlert size={14} aria-hidden="true" />{problem.title}</strong>
          {problem.detail && <p>{problem.detail}</p>}
          {rejection?.request_id && <p>Request ID <code>{rejection.request_id}</code></p>}
        </Alert> : <ErrorState title="Device availability changed"
          instruction="Close this panel to review the current device list." />}
      </div>
      <footer className="operations-footer">
        <Button onClick={onClose}>Close</Button>
        {problem && onChooseAnotherDevice && <Button variant="primary" onClick={() => onChooseAnotherDevice(state.deviceId)}>
          Choose another device
        </Button>}
      </footer>
    </div>
  </ModalDialog>;
}
