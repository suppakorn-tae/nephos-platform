// Renders S27 from createSnapshot acceptance or an authorized getOperation read.
"use client";

import { VolumeOperationDrawer, type VolumeOperationDrawerProps, type VolumeOperationState } from "./volume-operation";
import "./snapshot-creation.css";

export type SnapshotCreationState = VolumeOperationState & {
  // Supply the attachment name only when the owner can verify it.
  attachedOrbName?: string;
};

export function SnapshotCreation({ state, ...props }: VolumeOperationDrawerProps & { state: SnapshotCreationState }) {
  return <VolumeOperationDrawer {...props} state={state} title="Snapshot creation" action="Snapshot"
    className="snapshot-creation"
    runningMessage={state.attachedOrbName
      ? `The volume remains attached to ${state.attachedOrbName} during the snapshot.`
      : "Snapshot creation can continue in the background."}
    failureTitle="Snapshot creation failed" failureMessage="Check the volume’s snapshots before retrying." />;
}
