// Renders S22 from createVolume’s 202 CreateResult or an authorized getOperation read.
"use client";

import type { GetOperationInput, GetOperationOutput, Ref } from "../../../data/contract";
import { VolumeOperationDrawer, type VolumeOperationDrawerProps } from "./volume-operation";

export type VolumeCreationState = {
  operation: GetOperationOutput;
  // The owner resolves the node from the accepted volume or scoped volume data.
  node?: Pick<Ref, "name">;
  onViewOperation: (input: GetOperationInput) => void;
} | { operation?: undefined };

export function VolumeCreation({ state, ...props }: VolumeOperationDrawerProps & { state: VolumeCreationState }) {
  const nodeName = state.operation && state.node?.name;
  return <VolumeOperationDrawer {...props} state={state} title="Volume creation" action="Create"
    className="volume-creation"
    runningMessage={nodeName ? `The new volume will be available on ${nodeName}.` : "Volume creation continues in the background."}
    failureMessage="Check the volume list and pool capacity before retrying." />;
}
