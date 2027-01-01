// Renders C46 from restartOrb's 202 response or getOperation's 200 response.
"use client";

import { OrbOperationProgress, type OrbOperationProgressProps, type OrbOperationProgressState } from "./orb-operation-progress";
import "./restart-progress.css";

export type RestartProgressState = OrbOperationProgressState;

export function RestartProgress(props: OrbOperationProgressProps) {
  return <OrbOperationProgress {...props} copy={{
    action: "Restart",
    notice: "Use the serial console to follow startup.",
    recovery: "Check the Orb’s current state before retrying.",
  }} />;
}
