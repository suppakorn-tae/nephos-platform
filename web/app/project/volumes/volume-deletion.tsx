// S23 renders the accepted or observed deleteVolume operation.
"use client";

import { VolumeOperationDrawer, type VolumeOperationDrawerProps, type VolumeOperationState } from "./volume-operation";
import "./volume-deletion.css";

// TODO: Derive this projection from the generated deleteVolume output when available.
// OpenAPI's 202 Accepted contains the Operation directly, as does getOperation's 200.
export type VolumeDeletionState = VolumeOperationState;

export function VolumeDeletion(props: VolumeOperationDrawerProps & { state: VolumeDeletionState }) {
  return <VolumeOperationDrawer {...props} title="Volume deletion" action="Delete" className="volume-deletion"
    runningMessage="The volume cannot be attached while deletion is in progress."
    failureMessage="Check the volume’s current state before retrying." />;
}
