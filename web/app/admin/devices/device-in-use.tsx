import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import type { Device } from "../../../data/contract";
import "../users/_edit-user/edit-user.css";

type Props = {
  device: Device;
  detail?: string;
  onClose: () => void;
};

export function DeviceInUse({ device, detail, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const attachedTo = device.attached_to?.name;

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <ModalDialog ref={dialog} className="edit-user-drawer device-assignment device-in-use"
      aria-labelledby="device-in-use-title" aria-describedby="device-in-use-reason"
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}>
      <header className="edit-user-header">
        <div>
          <h2 id="device-in-use-title">Device in use</h2>
          <p>Hardware inventory</p>
        </div>
        <Button aria-label="Close drawer" title="Close" onClick={onClose}>×</Button>
      </header>
      <div className="edit-user-body device-assignment-body">
        <dl className="device-assignment-summary">
          <dt>Device</dt><dd><strong>{device.description}</strong></dd>
          <dt>Node</dt><dd>{device.node.name}</dd>
          <dt>Project</dt><dd>{device.project?.name ?? "Unavailable"}</dd>
          <dt>Attached to</dt><dd>{attachedTo ?? "Unavailable"}</dd>
        </dl>
        <Alert tone="error">
          <h3><span aria-hidden="true">⚠︎</span> {attachedTo ? `Device attached to ${attachedTo}` : "Assignment blocked"}</h3>
          <p id="device-in-use-reason">{detail || (attachedTo
            ? `Detach the device from ${attachedTo} before changing its assignment.`
            : "Review the device’s current attachment before changing its assignment.")}</p>
        </Alert>
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onClose}>Close</Button>
        <Button variant="primary" onClick={onClose}>Back to devices</Button>
      </footer>
    </ModalDialog>
  );
}
