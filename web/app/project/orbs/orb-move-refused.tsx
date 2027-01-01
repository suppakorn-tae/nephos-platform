// Composes C28 from the observed move refusal and current cluster status.
"use client";

import { TriangleAlert } from "lucide-react";
import { AppShell, type AppShellProps } from "../../../components/app-shell";
import { Alert } from "../../../components/feedback/alert";
import { ToastNotice } from "../../../components/feedback/toast";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { GetClusterStatusOutput, Problem } from "../../../data/contract";
import { OrbDetails, type OrbDetailsProps } from "./orb-details";
import type { OrbMoveIntent } from "./orb-move";
import "./orb-move-refused.css";

export type OrbMoveRefusedProps = {
  shell: Omit<AppShellProps, "children">;
  details: Omit<OrbDetailsProps, "notice">;
  clusterStatus?: GetClusterStatusOutput;
  moveFailure?: { intent: OrbMoveIntent; problem: Problem };
  onDismiss: (intent: OrbMoveIntent) => void;
};

export function OrbMoveRefused({ shell, details, clusterStatus, moveFailure, onDismiss }: OrbMoveRefusedProps) {
  const { target, state, actions } = details;
  const orb = "orb" in state && state.orb.id === target.orb && state.orb.project_id === target.project
    ? state.orb : undefined;
  const refusal = orb && moveFailure?.intent.target.orb === target.orb
    && moveFailure.intent.target.project === target.project
    && moveFailure.problem.status === 503 && moveFailure.problem.code === "CLUSTER_READ_ONLY"
    ? moveFailure : undefined;
  const readOnly = clusterStatus
    ? clusterStatus.quorum === "lost" || clusterStatus.status === "read_only"
    : !!refusal;
  const dismiss = () => { if (refusal) onDismiss(refusal.intent); };

  return <AppShell {...shell} cluster={readOnly
    ? <StatusBadge variant="error">Cluster read-only</StatusBadge>
    : shell.cluster}>
    <main>
      <OrbDetails {...details} actions={readOnly && actions ? {
        tabs: actions.tabs,
        connect: actions.connect,
        refresh: actions.refresh,
        more: actions.more && {
          ...actions.more,
          allowedActions: actions.more.allowedActions.filter(action => action === "copy-id"),
        },
      } : actions} move={readOnly ? undefined : details.move}
        notice={readOnly && orb && <Alert tone="warning" className="feedback-alert orb-quorum-notice">
          <p className="orb-quorum-banner">
            <TriangleAlert size={15} aria-hidden="true" />
            <span><strong>The cluster is read-only.</strong>{" "}
              {clusterStatus && <>Only {clusterStatus.voters_up} of {clusterStatus.voters} control nodes{" "}
                {clusterStatus.voters_up === 1 ? "is" : "are"} up. </>}
              {orb.state === "running" && <>{orb.name} keeps running. </>}
              Changes wait until quorum is back.
            </span>
          </p>
        </Alert>} />
      {refusal && orb && <ToastNotice className="standard-toast orb-quorum-toast"
        toast={{
          tone: "error",
          message: `Can’t move ${orb.name} right now`,
          reason: readOnly
            ? "The cluster has no quorum. Try again once it’s back."
            : "The cluster lost quorum during the move request. Review the move again.",
          requestId: refusal.problem.request_id,
        }}
        details={<TriangleAlert size={15} aria-hidden="true" />}
        dismiss={dismiss} expire={dismiss} />}
    </main>
  </AppShell>;
}
