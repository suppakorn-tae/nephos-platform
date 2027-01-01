// Renders S29 from a rollbackSnapshot acceptance or an authorized getOperation read.
"use client";

import { VolumeOperationDrawer, type VolumeOperationDrawerProps, type VolumeOperationState } from "./volume-operation";
import "./rollback-progress.css";

export function RollbackProgress(props: VolumeOperationDrawerProps & { state: VolumeOperationState }) {
  return <VolumeOperationDrawer {...props} title="Rollback progress" action="Restore"
    className="rollback-progress"
    runningMessage="Changes made after the snapshot are discarded for this disk."
    failureTitle="Rollback failed"
    failureMessage="Check the current disk and Orb state before deciding whether to retry." />;
}
