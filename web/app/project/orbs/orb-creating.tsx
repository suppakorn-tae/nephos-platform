// Renders Flow 4 progress from the owning Orb details flow's scoped snapshot.
"use client";

import { Check, ChevronDown, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import type { CreateResult, GetOperationInput, GetOperationOutput, OperationStep, Ref } from "../../../data/contract";
import { OrbMoreMenu, type OrbMoreAction } from "./orb-more-menu";
import "./orb-creating.css";

const tabs = ["Details", "Observability", "Console", "Disks", "Networking", "Snapshots", "Backups", "Activity"] as const;
type OtherTab = Exclude<(typeof tabs)[number], "Details" | "Console">;
type OrbScope = { project: string; orb: string };
type ConsoleScope = OrbScope & { read_only: true };

export type OrbCreatingProps = {
  project: Pick<Ref, "id" | "name">;
  /** The assigned Orb from the accepted create, including the server-resolved name. */
  orb: Pick<Ref, "id" | "name">;
  /** The accepted operation or the latest matching operation from streamEvents or getOperation. */
  operation: CreateResult["operation"] | GetOperationOutput;
  /** The observation time supplied with the snapshot, used for running steps. */
  observedAt?: string;
  /** Authorized, decoded serial output supplied by the owner. */
  serialOutput?: string;
  onBackToOrbs: (scope: Pick<OrbScope, "project">) => void;
  onOpenConsole?: (scope: ConsoleScope) => void;
  onViewOperation?: (input: GetOperationInput) => void;
  tabActions?: Partial<Record<OtherTab, (scope: OrbScope) => void>>;
  more?: { allowedActions: readonly OrbMoreAction[]; onAction: (action: OrbMoreAction, scope: OrbScope) => void };
};

const operationLabels: Record<GetOperationOutput["state"], string> = {
  queued: "Creating", running: "Creating", succeeded: "Creation complete",
  failed: "Creation failed", cancelled: "Creation cancelled",
};

const stepLabels: Record<OperationStep["state"], string> = {
  pending: "Waiting", running: "In progress", done: "Done", failed: "Failed", skipped: "Skipped",
};

function elapsedTime(step: OperationStep, observedAt?: string) {
  const end = step.finished_at ?? (step.state === "running" ? observedAt : undefined);
  if (!step.started_at || !end) return;
  const seconds = Math.floor((Date.parse(end) - Date.parse(step.started_at)) / 1000);
  if (!Number.isFinite(seconds) || seconds < 0) return;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function OrbCreating({
  project, orb, operation, observedAt, serialOutput, onBackToOrbs, onOpenConsole, onViewOperation, tabActions, more,
}: OrbCreatingProps) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { heading.current?.focus(); }, [project.id, orb.id, operation.id]);
  const scope = { project: project.id, orb: orb.id };
  const openConsole = onOpenConsole && (() => onOpenConsole({ ...scope, read_only: true }));
  const active = operation.state === "running" || operation.state === "queued";
  const failed = operation.state === "failed" || operation.state === "cancelled";

  return <section className="orb-creating" aria-labelledby={`${id}-title`}>
    <nav className="orb-creating-path" aria-label="Breadcrumb">
      <span>{project.name}</span><span aria-hidden="true">›</span>
      <Button className="orb-creating-link" onClick={() => onBackToOrbs({ project: project.id })}>Orbs</Button>
      <span aria-hidden="true">›</span><span aria-current="page">{orb.name}</span>
    </nav>

    <header className="orb-creating-header">
      <div className="orb-creating-identity">
        <h1 id={`${id}-title`} ref={heading} tabIndex={-1}>{orb.name}</h1>
        <span className="orb-creating-status" data-state={operation.state} role="status">{operationLabels[operation.state]}</span>
      </div>
      <div className="orb-creating-actions">
        <Button disabled>Connect <ChevronDown size={14} aria-hidden="true" /></Button>
        {more ? <OrbMoreMenu orb={orb} allowedActions={more.allowedActions}
          onAction={action => more.onAction(action, scope)} />
          : <Button disabled>More <ChevronDown size={14} aria-hidden="true" /></Button>}
      </div>
    </header>

    <nav className="orb-creating-tabs" aria-label="Orb views">
      {tabs.map(tab => {
        if (tab === "Details") return <span key={tab} aria-current="page">{tab}</span>;
        const action = tab === "Console" ? openConsole : tabActions?.[tab];
        return <Button key={tab} className="orb-creating-link" disabled={!action}
          onClick={() => action?.(scope)}>{tab}</Button>;
      })}
    </nav>

    <div className="orb-creating-panels">
      <section className="orb-creating-panel" aria-labelledby={`${id}-progress`}>
        <h2 id={`${id}-progress`}>Progress</h2>
        {operation.steps.length ? <ol className="orb-creating-steps" role="list">
          {[...operation.steps].sort((a, b) => a.seq - b.seq).map(step => {
            const elapsed = elapsedTime(step, observedAt);
            return <li key={step.seq} data-state={step.state} aria-current={step.state === "running" ? "step" : undefined}>
              <span className="orb-creating-marker" aria-hidden="true">
                {step.state === "done" && <Check size={12} />}
                {step.state === "failed" && <X size={12} />}
              </span>
              <div>
                <span className="sr-only">{stepLabels[step.state]}: </span>
                <span>{step.name}</span>
                {step.error && <p>{step.error}</p>}
              </div>
              {elapsed && <span className="orb-creating-time">{elapsed}</span>}
            </li>;
          })}
        </ol> : <p>No progress steps reported yet.</p>}
        {failed && <Alert tone="error">
          <strong>{operation.error?.title ?? operationLabels[operation.state]}</strong>
          {operation.error?.detail && <p>{operation.error.detail}</p>}
          {operation.error?.request_id && <p>Request ID <code>{operation.error.request_id}</code></p>}
        </Alert>}
        {active && <p className="orb-creating-note">You can leave this page. Nephos keeps going.</p>}
        <div className="orb-creating-operation">
          <p>Operation ID <code>{operation.id}</code></p>
          <Button className="orb-creating-link" disabled={!onViewOperation}
            onClick={() => onViewOperation?.({ operation: operation.id })}>View operation</Button>
        </div>
      </section>

      <section className="orb-creating-panel" aria-labelledby={`${id}-serial`}>
        <header className="orb-creating-serial-header">
          <h2 id={`${id}-serial`}>Serial output</h2>
          <Button className="orb-creating-link" disabled={!openConsole} onClick={openConsole}>Open console</Button>
        </header>
        <pre aria-labelledby={`${id}-serial`} tabIndex={serialOutput ? 0 : undefined}>
          {serialOutput || (openConsole ? "No serial output yet." : "Serial output unavailable.")}
        </pre>
      </section>
    </div>
  </section>;
}
