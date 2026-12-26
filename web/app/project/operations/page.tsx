// Mounts the directly addressable G23 drawer over the scoped project dashboard.
"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { DashboardView } from "../overview/dashboard-view";
import { useProjectDashboard } from "../overview/use-project-dashboard";
import { OperationsView } from "./operations-view";
import { useOperations } from "./use-operations";

function Operations({ project }: { project: string }) {
  const dashboard = useProjectDashboard();
  const projectId = dashboard.selection.kind === "selected" ? project : undefined;
  const operations = useOperations(projectId, dashboard.role === "owner" && !dashboard.readOnly);
  const exit = projectId ? "/project/overview/?project=" + projectId + "#project-operations" : "/projects/";

  return <>
    <DashboardView {...dashboard} />
    <OperationsView {...operations} hasProject={!!projectId} projectName={dashboard.projectName}
      onClose={() => window.location.replace(exit)} />
  </>;
}

function ScopedOperations() {
  const project = useSearchParams().get("project") ?? "";
  return <Operations key={project} project={project} />;
}

export default function ProjectOperations() {
  return <Suspense fallback={null}><ScopedOperations /></Suspense>;
}
