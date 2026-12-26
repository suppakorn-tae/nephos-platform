// Mounts O13 for the project and view selected by the URL.
"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { validId } from "../../../data/client";
import { QuotasView } from "./quotas-view";
import { useQuotas } from "./use-quotas";

function ProjectQuotas({ projectId, editing }: { projectId?: string; editing: boolean }) {
  const { state, retry } = useQuotas(projectId);
  return <QuotasView projectId={projectId} state={state} editing={editing} onRetry={retry} />;
}

function QuotasRoute() {
  const params = useSearchParams();
  const project = params.get("project");
  const projectId = validId(project) ? project.toLowerCase() : undefined;
  return <ProjectQuotas key={projectId} projectId={projectId} editing={params.get("view") === "edit"} />;
}

export default function QuotasPage() {
  return <Suspense fallback={null}><QuotasRoute /></Suspense>;
}
