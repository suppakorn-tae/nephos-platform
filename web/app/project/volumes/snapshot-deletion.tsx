// Renders S28 from the deleteSnapshot acceptance or an authorized getOperation read.
"use client";

import { VolumeOperationDrawer, type VolumeOperationDrawerProps, type VolumeOperationState } from "./volume-operation";
import "./snapshot-deletion.css";

// TODO: Derive this projection from the generated deleteSnapshot output when available.
// OpenAPI's 202 Accepted contains the Operation directly, as does getOperation's 200.
// The owner dispatches deleteSnapshot with the snapshot If-Match and follows the
// Operation by ID; this screen renders only the typed state it is given.
export type SnapshotDeletionState = VolumeOperationState;

export function SnapshotDeletion(props: VolumeOperationDrawerProps & { state: SnapshotDeletionState }) {
  return <VolumeOperationDrawer {...props} title="Snapshot deletion" action="Delete"
    className="snapshot-deletion"
    runningMessage="Space shared with other disks remains allocated."
    failureTitle="Snapshot deletion failed"
    failureMessage="Check the snapshot’s references before retrying." />;
}
