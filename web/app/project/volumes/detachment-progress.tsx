// Renders S25 after detachVolume is accepted or an authorized operation read.
"use client";

import type { ComponentProps } from "react";
import type { GetOperationInput, GetOperationOutput, Ref } from "../../../data/contract";
import { VolumeAttachmentProgress } from "./attachment-progress";

// detachVolume's 202 and getOperation's 200 both return Operation.
// Replace this local detachVolume projection when the generated binding is available.
type DetachVolumeAccepted = Pick<GetOperationOutput, "id" | "state" | "target" | "steps" | "error">;

export type DetachmentProgressState = {
  operation: DetachVolumeAccepted;
  // The flow owner resolves the retained node from scoped volume details.
  node?: Pick<Ref, "name">;
  onViewOperation: (input: GetOperationInput) => void;
} | { operation?: undefined };

type Controls = Pick<ComponentProps<typeof VolumeAttachmentProgress>, "returnFocus" | "onClose">;

export function DetachmentProgress({ state, ...controls }: Controls & { state: DetachmentProgressState }) {
  const nodeName = state.operation && state.node?.name;
  return <VolumeAttachmentProgress {...controls} state={state}
    title="Detachment progress" verb="Detach" failureTitle="Detachment failed"
    runningHint={nodeName
      ? `The disk stays on ${nodeName} for later use.`
      : "The disk stays on its current node for later use."}
    failureHint="Check the volume’s attachment before retrying." />;
}
