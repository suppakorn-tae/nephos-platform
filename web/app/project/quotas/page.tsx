// Mounts O13 and its owner editor for the project and view selected by the URL.
"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useToasts } from "../../../components/feedback/toast";
import { validId } from "../../../data/client";
import { QuotaEditor } from "./quota-editor";
import { QuotasView } from "./quotas-view";
import { useQuotaEditor, useQuotas, type QuotasState, type ReadyQuotas } from "./use-quotas";

function EditQuotas({ projectId, state, update }: {
  projectId: string;
  state: ReadyQuotas;
  update: (state: QuotasState) => void;
}) {
  const router = useRouter();
  const toasts = useToasts();
  function close() {
    router.replace("/project/quotas/?" + new URLSearchParams({ project: projectId }), { scroll: false });
  }
  const editor = useQuotaEditor(projectId, state, update, close, () => {
    toasts.show({ tone: "success", message: "Quotas saved." });
    close();
  });
  return <QuotaEditor name={state.project.name} lines={state.lines} editor={editor} onClose={close} />;
}

function ProjectQuotas({ projectId, editing }: { projectId?: string; editing: boolean }) {
  const { state, retry, update } = useQuotas(projectId);
  return <QuotasView projectId={projectId} state={state} onRetry={retry}
    editor={editing && projectId && state.kind === "ready"
      ? <EditQuotas projectId={projectId} state={state} update={update} /> : undefined} />;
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
