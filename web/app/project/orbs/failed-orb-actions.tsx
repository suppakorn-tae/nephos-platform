// C52 offers the commands authorized by the owner of the failed Orb.
"use client";

import { RefreshCcw, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "../../../components/ui/button";
import type { Ref } from "../../../data/contract";
import "./failed-orb-actions.css";

const actions = [
  { operation: "getOrb", label: "View failure", Icon: TriangleAlert },
  { operation: "retryOrb", label: "Retry", Icon: RefreshCcw },
  { operation: "deleteOrb", label: "Delete Orb", Icon: Trash2 },
] as const;

type FailedOrbOperation = (typeof actions)[number]["operation"];

// Local route projection. Replace with generated operation inputs when available.
type FailedOrbIntent = { operation: FailedOrbOperation; project: string; orb: string };

export type FailedOrbActionsConfig = {
  /** The owner's allowed commands for each failed Orb. An empty list suppresses all commands. */
  allowedByOrb: Readonly<Partial<Record<string, readonly FailedOrbOperation[]>>>;
  /** Open C31, the retry flow, or the deletion review for the selected Orb. */
  onAction: (intent: FailedOrbIntent) => void;
};

export function FailedOrbActions({ orb, project, allowedActions, onAction }: {
  orb: Ref;
  project: string;
  allowedActions: readonly FailedOrbOperation[];
  onAction: FailedOrbActionsConfig["onAction"];
}) {
  if (!allowedActions.length) return null;

  return <div className="orbs-row-actions failed-orb-actions">
    {actions.filter(({ operation }) => allowedActions.includes(operation)).map(({ operation, label, Icon }) =>
      <Button key={operation} data-operation={operation} aria-label={`${label} ${orb.name}`}
        data-hint={label} onClick={() => onAction({ operation, project, orb: orb.id })}>
        <Icon size={14} aria-hidden="true" />
      </Button>)}
  </div>;
}
