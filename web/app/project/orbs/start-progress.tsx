// Renders C45 from an accepted start or a subsequent authorized operation read.
"use client";

import type { GetOperationInput, GetOperationOutput } from "../../../data/contract";
import { OrbOperationProgress, type OrbOperationProgressProps } from "./orb-operation-progress";

export type StartProgressState = {
  operation: GetOperationOutput;
  onViewOperation: (input: GetOperationInput) => void;
} | { operation?: undefined };

export function StartProgress(props: Omit<OrbOperationProgressProps, "state"> & { state: StartProgressState }) {
  return <OrbOperationProgress {...props} copy={{
    action: "Start",
    notice: "The console is available as soon as the VM starts.",
    recovery: "Check the node's free capacity before retrying.",
  }} />;
}
