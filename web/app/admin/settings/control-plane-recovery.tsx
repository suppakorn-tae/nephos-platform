// Renders the observed cluster status and recovery guidance for T18.
"use client";

import { useEffect, useId, useRef } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { ErrorState, Skeleton } from "../../../components/feedback/read-state.tsx";
import { Button } from "../../../components/ui/button.tsx";
import { StatusBadge } from "../../../components/ui/status-badge.tsx";
import type { ClusterStatus } from "../../../data/contract.ts";
import type { ClusterRead } from "../cluster-menu.tsx";
import "../users/_edit-user/edit-user.css";
import "./control-plane-recovery.css";

function RecoveryDetails({ status }: { status: ClusterStatus }) {
  const lost = status.quorum === "lost";
  const standIns = status.stand_ins ?? [];

  return <>
    <dl className="cluster-recovery-details">
      <div><dt>Quorum</dt><dd><StatusBadge variant={lost ? "error" : "success"}>
        {lost ? "Lost" : "Restored"}
      </StatusBadge></dd></div>
      <div><dt>Leader</dt><dd>{status.leader === null ? "No leader" : status.leader?.name ?? "Unavailable"}</dd></div>
      <div><dt>Voters reachable</dt><dd>{status.voters_up} of {status.voters}</dd></div>
      {standIns.length > 0 && <div>
        <dt>{standIns.length === 1 ? "Stand-in" : "Stand-ins"}</dt>
        <dd>{standIns.map(node => node.name).join(", ")}</dd>
      </div>}
    </dl>
    <section className="cluster-recovery-next">
      <h3>Next step</h3>
      {lost ? <Alert tone="warning">
        <p>The control plane is read-only. Wait for quorum to return before making risky changes.</p>
      </Alert> : <p>Refresh resource state before repeating a write. A request made before the election may already have committed.</p>}
    </section>
  </>;
}

export function ControlPlaneRecovery({ status, refusal, onRetry, onClose }: {
  status: ClusterRead<ClusterStatus>;
  refusal?: { requestId?: string };
  onRetry: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const title = useId();
  const subtitle = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  function dismiss() {
    dialog.current?.close();
    onClose();
  }

  return <dialog ref={dialog} className="edit-user-drawer cluster-recovery-drawer"
    aria-labelledby={title} aria-describedby={subtitle} onCancel={event => {
      event.preventDefault();
      dismiss();
    }}>
    <div className="edit-user-header">
      <div>
        <h2 id={title}>Control plane recovery</h2>
        <p id={subtitle}>Cluster availability</p>
      </div>
      <Button ref={closeButton} aria-label="Close" onClick={dismiss}>×</Button>
    </div>
    <div className="edit-user-body">
      {refusal ? <ErrorState title="Access to control plane recovery was refused."
        instruction="Contact a cluster administrator if you need access." requestId={refusal.requestId} />
        : status.kind === "ready" ? <RecoveryDetails status={status.value} />
        : status.kind === "loading" ? <Skeleton label="Checking cluster status…" />
        : <ErrorState title="Cluster status is unavailable." instruction="Try again to check cluster availability."
          requestId={status.requestId} action={<Button onClick={() => {
            closeButton.current?.focus();
            onRetry();
          }}>Retry</Button>} />}
    </div>
    <div className="edit-user-footer"><Button onClick={dismiss}>Close</Button></div>
  </dialog>;
}
