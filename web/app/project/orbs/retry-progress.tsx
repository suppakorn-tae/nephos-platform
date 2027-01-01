// C48 renders retryOrb's accepted Operation or authorized getOperation read-back.
"use client";

import { OrbOperationProgress, type OrbOperationProgressProps } from "./orb-operation-progress";

// Replace the shared local Operation projection when the retryOrb binding is generated.
export type RetryProgressProps = OrbOperationProgressProps & {
  /** The owner knows from the accepted retry request whether the size was reduced. */
  usesSmallerSize?: boolean;
};

export function RetryProgress({ usesSmallerSize, ...props }: RetryProgressProps) {
  return <OrbOperationProgress {...props} copy={{
    action: "Retry",
    notice: usesSmallerSize
      ? "The previous placement failed. This attempt uses the smaller size."
      : "This retry continues in the background.",
    recovery: "Check the failure reason before retrying.",
  }} />;
}
