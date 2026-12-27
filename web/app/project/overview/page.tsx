// Mounts the project dashboard and its in-place G23 drawer.
"use client";

import { Suspense, useEffect, useLayoutEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { OperationsView } from "../operations/operations-view";
import { useOperations } from "../operations/use-operations";
import { DashboardOperationsView, DashboardView } from "./dashboard-view";
import { useDashboardOperations, useProjectDashboard } from "./use-project-dashboard";

function OperationDetail({ projectId, projectName, canCancel, id, onBack, onClose }: {
  projectId: string; projectName?: string; canCancel: boolean; id: string;
  onBack: () => void; onClose: () => void;
}) {
  const operations = useOperations(projectId, canCancel);
  useEffect(() => { operations.onOpen(id); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  return <OperationsView {...operations} hasProject projectName={projectName} onClose={onClose} onBack={onBack} />;
}

function OperationsDrawer({ projectId, projectName, canCancel, onClose }: {
  projectId: string;
  projectName?: string;
  canCancel: boolean;
  onClose: () => void;
}) {
  const history = useDashboardOperations(projectId);
  const [selected, setSelected] = useState<string>();
  const [lastSelected, setLastSelected] = useState<string>();
  if (selected) return <OperationDetail projectId={projectId} projectName={projectName} canCancel={canCancel}
    id={selected} onBack={() => setSelected(undefined)} onClose={onClose} />;
  return <DashboardOperationsView {...history} projectName={projectName} focusOperation={lastSelected}
    onOpen={id => { setLastSelected(id); setSelected(id); }} onClose={onClose} />;
}

function Dashboard() {
  const dashboard = useProjectDashboard();
  const [showOperations, setShowOperations] = useState(false);
  const { selection, projectName, role, readOnly } = dashboard;

  useLayoutEffect(() => {
    // The static export hydrates after the browser has resolved the return fragment.
    if (window.location.hash === "#project-operations") document.getElementById("project-operations")?.focus();
  }, []);

  return <>
    <DashboardView {...dashboard} onOpenOperations={() => setShowOperations(true)} />
    {showOperations && selection.kind === "selected" &&
      <OperationsDrawer projectId={selection.projectId} projectName={projectName}
        canCancel={role === "owner" && !readOnly} onClose={() => setShowOperations(false)} />}
  </>;
}

function ScopedDashboard() {
  return <Dashboard key={useSearchParams().get("project")} />;
}

export default function ProjectOverview() {
  return <Suspense fallback={null}><ScopedDashboard /></Suspense>;
}
