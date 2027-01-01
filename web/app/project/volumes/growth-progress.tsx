// Renders S26 after growVolume acceptance or an authorized getOperation read.
"use client";

import type { VolumeOperationDrawerProps, VolumeOperationState } from "./volume-operation";
import { VolumeOperationDrawer } from "./volume-operation";
import "./growth-progress.css";

// TODO: Derive this growVolume projection and GrowRequest field from the generated binding.
// The 202 body is Operation. The requested size comes from GrowRequest, when the owner knows it.
export type GrowthProgressState = VolumeOperationState & { requestedSizeGiB?: number };

export function GrowthProgress({ state, ...props }: VolumeOperationDrawerProps & { state: GrowthProgressState }) {
  const targetSuffix = state.requestedSizeGiB === undefined ? undefined : ` to ${state.requestedSizeGiB} GiB`;
  return <VolumeOperationDrawer {...props} state={state} title="Growth progress" action="Grow"
    className="growth-progress" targetSuffix={targetSuffix}
    runningMessage="The guest may still need a partition and filesystem resize."
    failureTitle="Growth failed" failureMessage="Check the volume’s current size before retrying." />;
}
