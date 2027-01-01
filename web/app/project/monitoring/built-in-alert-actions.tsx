// O21 renders the incident and enabled-state commands for a built-in alert policy.
"use client";

import { Bell, Power } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "../../../components/ui/button";
import type { AlertPolicyRow } from "./custom-alert-actions";
import "./built-in-alert-actions.css";

export type BuiltInAlertCommand = "listIncidents" | "updateAlertPolicy";

type PolicyScope = { projectId: string; policyId: string };
export type BuiltInAlertIntent = PolicyScope & (
  { command: "listIncidents" } | { command: "updateAlertPolicy"; enabled: boolean }
);

type Props = {
  projectId: string;
  policy: AlertPolicyRow;
  allowedCommands: readonly BuiltInAlertCommand[];
  togglePending?: boolean;
  /** The owner restores focus to the originating control when returning to the row. */
  onCommand: (intent: BuiltInAlertIntent, trigger: HTMLButtonElement) => void;
};

export function BuiltInAlertActions({ projectId, policy, allowedCommands, togglePending, onCommand }: Props) {
  const hintId = useId();
  const [hintDismissed, setHintDismissed] = useState(false);
  const canView = allowedCommands.includes("listIncidents");
  const canToggle = allowedCommands.includes("updateAlertPolicy");
  if (policy.built_in == null || (!canView && !canToggle)) return null;

  const scope = { projectId, policyId: policy.id };
  const toggleLabel = policy.enabled ? "Turn off" : "Turn on";
  return <div className="built-in-alert-actions">
    {canView && <span className="built-in-alert-incidents">
      <Button aria-label={`Incidents for ${policy.name}`} aria-describedby={hintDismissed ? undefined : hintId}
        onFocus={() => setHintDismissed(false)}
        onKeyDown={event => {
          if (event.key === "Escape" && !hintDismissed) {
            event.stopPropagation();
            setHintDismissed(true);
          }
        }}
        onClick={event => {
          setHintDismissed(true);
          onCommand({ ...scope, command: "listIncidents" }, event.currentTarget);
        }}>
        <Bell size={14} aria-hidden="true" />Incidents
      </Button>
      {!hintDismissed && <span id={hintId} role="tooltip" className="built-in-alert-hint">View incidents</span>}
    </span>}
    {canToggle && <Button aria-label={`${toggleLabel} ${policy.name}`} pending={togglePending}
      onClick={event => onCommand({ ...scope, command: "updateAlertPolicy", enabled: !policy.enabled }, event.currentTarget)}>
      <Power size={14} aria-hidden="true" />{toggleLabel}
    </Button>}
  </div>;
}
