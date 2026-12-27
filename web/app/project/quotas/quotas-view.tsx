// Renders the O13 quota table and hosts the owner-only O14 overlay.
import { useEffect, useRef, type ReactNode } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state.tsx";
import { RouteShell } from "../../../components/route-shell.tsx";
import { Button } from "../../../components/ui/button.tsx";
import type { QuotaLine } from "../../../data/contract.ts";
import { canEditQuotas, quotaCapOrigin, quotaDisplayValue, quotaResources, type QuotasState } from "./use-quotas.ts";
import "./quotas.css";

function QuotaRow({ line, name }: { line: QuotaLine; name: string }) {
  const { label, unit } = quotaResources[line.resource];
  const suffix = unit ? " " + unit : "";
  const used = quotaDisplayValue(line.resource, line.used);
  const cap = line.cap == null ? null : quotaDisplayValue(line.resource, line.cap);
  const percent = line.cap != null && line.cap > 0 ? Math.min(100, 100 * line.used / line.cap) : null;

  return <tr role="row">
    <th role="rowheader" scope="row">{label}</th>
    <td role="cell">
      <span className="quota-cell-label" aria-hidden="true">Used</span>
      <div className="quota-usage">
        {percent !== null && <span className="quota-meter" aria-hidden="true"
          data-level={percent >= 100 ? "limit" : percent >= 90 ? "near" : undefined}>
          <span style={{ width: percent + "%" }} />
        </span>}
        <span>{cap === null ? used + suffix + " · no cap" : used + " of " + cap + suffix}</span>
      </div>
    </td>
    <td role="cell" className="quota-cap">
      <span className="quota-cell-label" aria-hidden="true">Cap</span>
      {cap === null ? "No cap" : cap + suffix}
    </td>
    <td role="cell">
      <span className="quota-cell-label" aria-hidden="true">Cap comes from</span>
      {quotaCapOrigin(line, name)}
    </td>
  </tr>;
}

export function QuotasView({ projectId, state, editor, onRetry }: {
  projectId?: string;
  state: QuotasState;
  editor?: ReactNode;
  onRetry: () => void;
}) {
  const ready = state.kind === "ready" ? state : undefined;
  const name = ready?.project.name ?? "this project";
  const isOwner = ready?.project.my_role === "owner";
  const canEdit = !!ready && canEditQuotas(ready);
  const editorOpen = canEdit && !!editor;
  const trigger = useRef<HTMLAnchorElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !editorOpen) trigger.current?.focus();
    wasOpen.current = editorOpen;
  }, [editorOpen]);
  const scope = "?" + new URLSearchParams(projectId ? { project: projectId } : {});
  const quotasHref = "/project/quotas/" + scope;

  return <RouteShell className="quotas-main">
    <header>
      <nav aria-label="Breadcrumb" className="quotas-crumbs">
        <a href="/projects/">{ready?.project.name ?? "Projects"}</a>
        {projectId && <>
          <span aria-hidden="true">›</span>
          <a href={"/project/overview/" + scope}>Project</a>
        </>}
        <span aria-hidden="true">›</span>
        <span aria-current="page">Quotas</span>
      </nav>
      <div className="quotas-title">
        <h1>Quotas</h1>
        {canEdit && <a ref={trigger} className="dashboard-button quotas-edit"
          href={quotasHref + "&view=edit"}>Edit quotas</a>}
      </div>
      {projectId && <p>Caps for {name}. Nephos checks them when something is created.</p>}
    </header>
    {!projectId ? <EmptyState message="Select a project to open its quotas."
      action={<a href="/projects/">Projects</a>} />
      : state.kind === "loading" ? <Skeleton label="Loading project quotas…" />
      : state.kind === "failed" ? <ErrorState {...state.failure} action={<Button onClick={onRetry}>Retry</Button>} />
      : <>
        {state.readOnly && <Alert tone="warning">The cluster is read-only. Quotas can’t be edited right now.</Alert>}
        {!isOwner && <p className="quotas-readonly">Only project owners can edit quotas.</p>}
        <section className="quotas-panel" aria-labelledby="quotas-panel-title">
          <h2 id="quotas-panel-title">Quotas</h2>
          {state.lines.length === 0 ? <EmptyState message="No quota resources to display." /> : (
            <table role="table" aria-labelledby="quotas-panel-title">
              <colgroup><col /><col /><col /><col /></colgroup>
              <thead role="rowgroup">
                <tr role="row">
                  {["Resource", "Used", "Cap", "Cap comes from"].map(label =>
                    <th key={label} role="columnheader" scope="col">{label}</th>)}
                </tr>
              </thead>
              <tbody role="rowgroup">
                {state.lines.map(line => <QuotaRow key={line.resource} line={line} name={name} />)}
              </tbody>
            </table>
          )}
        </section>
        {editorOpen && editor}
      </>}
  </RouteShell>;
}
