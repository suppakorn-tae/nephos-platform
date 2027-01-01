// C31 renders the observed failure and delegates navigation and recovery to its owner.
"use client";

import { ArrowDown, ChevronDown, RotateCw, TriangleAlert } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { Ref } from "../../../data/contract";
import { OrbMoreMenu, type OrbMoreAction } from "./orb-more-menu";
import "./orb-details.css";
import "./orb-failed.css";

const tabs = ["Observability", "Console", "Disks", "Networking", "Snapshots", "Backups", "Activity"] as const;
type OrbScope = { project: string; orb: string };

// Display projection of the failed getOrb response.
type FailedOrb = Ref & {
  project_id: string;
  state: "failed";
  state_message?: string | null;
  etag?: string;
};

type FailureEvent = {
  id: string;
  at: string;
  step: string;
  message: string;
};

type RetryIntent = OrbScope & {
  ifMatch: string;
  mode: "current-size" | "smaller-size";
};

export type OrbFailedProps = {
  projectName: string;
  orb: FailedOrb;
  /** Observed diagnostics from the owner. getOrb alone does not supply this history. */
  history?: readonly FailureEvent[];
  onBackToOrbs: (scope: Pick<OrbScope, "project">) => void;
  /** Supply only when retryOrb is allowed. The owner reviews size changes and handles submission. */
  onRetryOrb?: (intent: RetryIntent) => void;
  tabActions?: Partial<Record<(typeof tabs)[number], (scope: OrbScope) => void>>;
  more?: { allowedActions: readonly OrbMoreAction[]; onAction: (action: OrbMoreAction, scope: OrbScope) => void };
};

const dateTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

export function OrbFailed({
  projectName, orb, history, onBackToOrbs, onRetryOrb, tabActions, more,
}: OrbFailedProps) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { heading.current?.focus(); }, [orb.project_id, orb.id]);

  const scope = { project: orb.project_id, orb: orb.id };
  const ifMatch = orb.etag;
  const retry = onRetryOrb && ifMatch
    ? (mode: RetryIntent["mode"]) => onRetryOrb({ ...scope, ifMatch, mode })
    : undefined;
  const events = history?.filter(event => Number.isFinite(Date.parse(event.at)))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  return <section className="orb-details orb-failed" aria-labelledby={`${id}-title`}>
    <nav className="orb-details-path" aria-label="Breadcrumb">
      <span>{projectName}</span><span aria-hidden="true">›</span>
      <Button className="orb-details-link" onClick={() => onBackToOrbs({ project: scope.project })}>Orbs</Button>
      <span aria-hidden="true">›</span><span aria-current="page">{orb.name}</span>
    </nav>
    <header className="orb-details-header">
      <div className="orb-details-identity">
        <h1 id={`${id}-title`} ref={heading} tabIndex={-1}>{orb.name}</h1>
        <StatusBadge variant="error">Failed</StatusBadge>
      </div>
      <div className="orb-details-actions">
        <Button variant="primary" disabled={!retry} onClick={() => retry?.("current-size")}>
          <RotateCw size={14} aria-hidden="true" />Retry
        </Button>
        {more ? <OrbMoreMenu orb={orb} allowedActions={more.allowedActions} onAction={action => more.onAction(action, scope)} />
          : <Button disabled>More <ChevronDown size={14} aria-hidden="true" /></Button>}
      </div>
    </header>
    <nav className="orb-details-tabs" aria-label="Orb views">
      <span aria-current="page">Details</span>
      {tabs.map(tab => <Button key={tab} className="orb-details-link" disabled={!tabActions?.[tab]}
        onClick={() => tabActions?.[tab]?.(scope)}>{tab}</Button>)}
    </nav>

    <Alert tone="error" className="feedback-alert orb-failed-notice" action={retry &&
      <Button className="orb-details-link" onClick={() => retry("smaller-size")}>Retry with a smaller size</Button>}>
      <TriangleAlert size={14} aria-hidden="true" />
      <p><strong>{orb.name} couldn’t be created.</strong>{" "}
        {orb.state_message || "The failure reason is unavailable."}</p>
    </Alert>

    <section className="orb-details-panel orb-failed-history" aria-labelledby={`${id}-history`}>
      <h2 id={`${id}-history`}>What happened</h2>
      {events?.length ? <table role="table" aria-labelledby={`${id}-history`}>
        <thead role="rowgroup"><tr role="row">
          <th role="columnheader" scope="col" aria-sort="descending">When <ArrowDown size={12} aria-hidden="true" /></th>
          <th role="columnheader" scope="col">Step</th>
          <th role="columnheader" scope="col">Message</th>
        </tr></thead>
        <tbody role="rowgroup">{events.map(event => <tr key={event.id} role="row">
          <td role="cell"><span aria-hidden="true">When</span><time dateTime={event.at}>{dateTime.format(new Date(event.at))}</time></td>
          <td role="cell"><span aria-hidden="true">Step</span>{event.step}</td>
          <td role="cell"><span aria-hidden="true">Message</span>{event.message}</td>
        </tr>)}</tbody>
      </table> : <p className="orb-details-note">No failure history available.</p>}
    </section>
  </section>;
}
