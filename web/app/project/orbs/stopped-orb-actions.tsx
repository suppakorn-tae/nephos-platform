// C51 exposes only the stopped-Orb commands authorized by the row's owner.
"use client";

import { ArrowLeftRight, Camera, EllipsisVertical, Play, Trash2, Unplug } from "lucide-react";
import { useRef } from "react";
import { Button } from "../../../components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../../../components/ui/dropdown-menu";
import type { Ref } from "../../../data/contract";
import "./stopped-orb-actions.css";

const actions = [
  { id: "moveOrb", label: "Move to node", Icon: ArrowLeftRight },
  { id: "takeOrbSnapshot", label: "Take snapshot", Icon: Camera },
  { id: "detachDevice", label: "Detach device", Icon: Unplug },
  { id: "deleteOrb", label: "Delete Orb", Icon: Trash2 },
] as const;

export type StoppedOrbAction = (typeof actions)[number]["id"];
type Target = { project: string; orb: string };

export type StoppedOrbActionsConfig = {
  /** Omit an Orb for its standard menu. Allow Detach device only with a current reservation. */
  allowedByOrb: Readonly<Partial<Record<string, readonly StoppedOrbAction[]>>>;
  onOpenChange?: (open: boolean, target: Target) => void;
  onAction: (action: StoppedOrbAction, target: Target) => void;
};

type Props = {
  orb: Ref;
  project: string;
  config: StoppedOrbActionsConfig;
  allowedActions: readonly StoppedOrbAction[];
  onStart?: () => void;
};

export function StoppedOrbActions({ orb, project, config, allowedActions, onStart }: Props) {
  const selected = useRef<StoppedOrbAction | null>(null);
  const target = { project, orb: orb.id };
  const label = `Actions for ${orb.name}`;

  return <DropdownMenu onOpenChange={open => config.onOpenChange?.(open, target)}>
    <DropdownMenuTrigger asChild>
      <Button className="orbs-row-menu-trigger" data-narrow-only={!allowedActions.length || undefined}
        aria-label={label} data-hint="Actions">
        <EllipsisVertical size={16} aria-hidden="true" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent className="orbs-row-menu" aria-label={label} align="end" collisionPadding={12}
      onCloseAutoFocus={() => {
        // A review opened by the owner can capture the restored row trigger.
        const action = selected.current;
        selected.current = null;
        if (action && allowedActions.includes(action)) config.onAction(action, target);
      }}>
      {onStart && <DropdownMenuItem data-narrow-only onSelect={onStart}>
        <Play size={16} aria-hidden="true" />Start
      </DropdownMenuItem>}
      {actions.filter(({ id }) => allowedActions.includes(id)).map(({ id, label, Icon }) => (
        <DropdownMenuItem key={id} className="stopped-orb-action" variant={id === "deleteOrb" ? "destructive" : undefined}
          onSelect={() => { selected.current = id; }}>
          <Icon size={14} aria-hidden="true" />{label}
        </DropdownMenuItem>
      ))}
    </DropdownMenuContent>
  </DropdownMenu>;
}
