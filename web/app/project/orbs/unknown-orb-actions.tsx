// C53 exposes the read actions authorized by the owner of an Unknown Orb.
"use client";

import { Archive, Eye, Server } from "lucide-react";
import { Button } from "../../../components/ui/button";
import type { Ref } from "../../../data/contract";

const actions = [
  { operation: "getOrb", label: "View details", Icon: Eye },
  { operation: "getNode", label: "Node status", Icon: Server },
  { operation: "listBackups", label: "View backups", Icon: Archive },
] as const;

type UnknownOrbIntent =
  | { operation: "getOrb"; project: string; orb: string }
  | { operation: "getNode"; node: string }
  | { operation: "listBackups"; project: string; workload: string };

type UnknownOrbOperation = UnknownOrbIntent["operation"];

export type UnknownOrbActionsConfig = {
  /** The owner's allowed reads for each Unknown Orb. An empty list suppresses all actions. */
  allowedByOrb: Readonly<Partial<Record<string, readonly UnknownOrbOperation[]>>>;
  onAction: (intent: UnknownOrbIntent) => void;
};

export function UnknownOrbActions({ orb, project, allowedActions, onAction }: {
  orb: Ref & { home_node: Ref };
  project: string;
  allowedActions: readonly UnknownOrbOperation[];
  onAction: UnknownOrbActionsConfig["onAction"];
}) {
  if (!allowedActions.length) return null;

  const intents = {
    getOrb: { operation: "getOrb", project, orb: orb.id },
    getNode: { operation: "getNode", node: orb.home_node.id },
    listBackups: { operation: "listBackups", project, workload: orb.id },
  } as const;

  return <div className="orbs-row-actions unknown-orb-actions">
    {actions.filter(({ operation }) => allowedActions.includes(operation)).map(({ operation, label, Icon }) =>
      <Button key={operation} data-operation={operation} aria-label={`${label} for ${orb.name}`}
        data-hint={label} onClick={() => onAction(intents[operation])}>
        <Icon size={14} aria-hidden="true" />
      </Button>)}
  </div>;
}
