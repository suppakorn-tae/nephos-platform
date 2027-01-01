// Renders S33 and S34 from the restoreBackup acceptance or an authorized getOperation read.
"use client";

import type { RefObject } from "react";
import type { GetOperationInput, Operation } from "../../../data/contract";
import { BackupOperationDrawer } from "./backup-progress";

// The generated bindings do not yet include restoreBackup. This mirrors RestoreRequest.mode
// in api/nephos-api.yaml; replace it with the generated type when the bindings land.
export type RestoreProgressMode = "new_orb" | "replace";

// restoreBackup's 202 body and getOperation's 200 body both use Operation.
export type RestoreOperationSummary = Pick<Operation, "id" | "state" | "target" | "steps" | "error">;

export type RestoreProgressState = {
  /** The accepted or observed operation; null keeps the pending placeholder. */
  operation: RestoreOperationSummary | null;
  /** replace: the Orb stopped and overwritten. */
  orbName?: string;
  /** new_orb: destination Orb name allocated from the backup manifest. */
  newOrbName?: string;
  /** new_orb: source Orb name, kept untouched while the new Orb is written. */
  sourceOrbName?: string;
  /** The owner passes this only while getOperation is authorized for the job. */
  onViewOperation?: (input: GetOperationInput) => void;
};

type Controls = {
  returnFocus: RefObject<HTMLElement | null>;
  onClose: () => void;
};

// S33 and S34 keep the target label consistent: the reported overwrite steps name each
// overwritten disk for replace; the notice keeps the design copy for the reviewed root-disk example.
function restoreTarget(mode: RestoreProgressMode, state: RestoreProgressState, targetName?: string) {
  const { orbName, newOrbName } = state;
  return mode === "replace"
    ? (orbName || targetName ? `Replace disks on ${orbName || targetName}` : "Replace disks")
    : (newOrbName || targetName ? `Restore to ${newOrbName || targetName}` : "Restore to a new Orb");
}

export function RestoreProgress({ mode, state, returnFocus, onClose }: Controls & {
  mode: RestoreProgressMode;
  state: RestoreProgressState;
}) {
  const { operation, sourceOrbName, onViewOperation } = state;
  const target = restoreTarget(mode, state, operation?.target.name);
  const pendingNotice = mode === "replace"
    ? "The original root disk is being overwritten. Wait for startup."
    : (sourceOrbName
      ? `${sourceOrbName} keeps running untouched while the restore writes to the new Orb.`
      : "The source Orb keeps running untouched while the restore writes to the new Orb.");
  return <BackupOperationDrawer operation={operation} returnFocus={returnFocus} onClose={onClose}
    onViewOperation={onViewOperation && (operationId => onViewOperation({ operation: operationId }))}
    title="Restore progress" target={target} regionLabel="Restore operation progress"
    pendingNotice={pendingNotice}
    failureNotice="View the operation for details about this failed restore." />;
}

// The failed 202/getOperation body the owner observes before opening S34.
export type RestoreFailedOperation = RestoreOperationSummary & { state: "failed" };

// Renders S34 from the failed restore operation observed by the owner. The restore point and
// the accepted mode stay retained; closing returns to the restore list for a deliberate retry.
export function RestoreFailed({ mode, state, returnFocus, onClose }: Controls & {
  mode: RestoreProgressMode;
  state: RestoreProgressState;
}) {
  const { operation, onViewOperation } = state;
  return <BackupOperationDrawer operation={operation} returnFocus={returnFocus} onClose={onClose}
    onViewOperation={onViewOperation && (operationId => onViewOperation({ operation: operationId }))}
    title="Restore failed" target={restoreTarget(mode, state, operation?.target.name)}
    regionLabel="Restore operation failure"
    pendingNotice="The restore point is retained for a deliberate retry."
    failureNotice={onViewOperation
      ? "View the operation for details about this failed restore."
      : "No failure details were recorded for this restore."}
    failureSummary />;
}
