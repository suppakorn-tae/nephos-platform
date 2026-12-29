// Presents the expired enrollment target and recovery actions inside the Add node drawer.
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import type { Enrollment } from "./use-node-enrollment";
import "./join-token-expired.css";

type Props = {
  target: Extract<Enrollment, { kind: "expired" }>["target"];
  canReturn: boolean;
  onBack: () => void;
  onClose: () => void;
};

export function JoinTokenExpired({ target, canReturn, onBack, onClose }: Props) {
  const { host, devices } = target;
  return <>
    <div className="edit-user-body add-node-body">
      <dl className="join-token-summary">
        <dt>New node</dt><dd><strong>{host}</strong></dd>
        <dt>{devices.length > 1 ? "Devices" : "Device"}</dt>
        <dd>{devices.length ? devices.map(device => <code key={device}>{device}</code>) : "Discovered on the new node"}</dd>
        <dt>Token</dt><dd>Expired</dd>
      </dl>
      <Alert tone="error" className="feedback-alert join-token-notice">
        <h3><span aria-hidden="true">⚠</span> Fresh join token required</h3>
        <p>{canReturn ? "Create a fresh one-time join token." : "An administrator must create a fresh one-time join token."}
          {" Existing members do not need to rejoin."}</p>
      </Alert>
    </div>
    <footer className="edit-user-footer join-token-actions">
      <Button onClick={onClose}>Close</Button>
      <Button variant="primary" aria-disabled={!canReturn} onClick={onBack}>Back to Add node</Button>
    </footer>
  </>;
}
