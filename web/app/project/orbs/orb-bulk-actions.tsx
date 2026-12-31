// Renders C3's selection bar and Actions menu from the Orb owner's eligibility snapshot.
"use client";

import { Archive, Camera, ChevronDown, Play, RotateCw, Square, Trash2 } from "lucide-react";
import { Fragment, useRef } from "react";
import { Button } from "../../../components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import type { ListOrbsOutput } from "./orbs-list";
import "./orb-bulk-actions.css";

const actions = [
  { operation: "startOrb", label: "Start", Icon: Play },
  { operation: "stopOrb", label: "Stop", Icon: Square },
  { operation: "restartOrb", label: "Restart", Icon: RotateCw },
  { operation: "takeOrbSnapshot", label: "Take snapshot", Icon: Camera },
  { operation: "setBackupPolicy", label: "Turn on backups", Icon: Archive },
  { operation: "deleteOrb", label: "Delete", Icon: Trash2 },
] as const;

type Operation = (typeof actions)[number]["operation"];
type WorkloadState = ListOrbsOutput["items"][number]["state"];
type Selection = { project: string; orbIds: readonly string[] };
export type OrbBulkAction = Selection & { operation: Operation };
export type OrbBulkActionsState = {
  canManage: boolean;
  /** Allowed operations reflect current state, freshness and permissions for each selected Orb. */
  targets: Readonly<Partial<Record<string, { state: WorkloadState; allowed: readonly Operation[] }>>>;
  /** Open review with the full selection, including targets that review may skip. */
  onReview: (action: OrbBulkAction) => void;
};

type Props = { state: OrbBulkActionsState; target: Selection };
const quickActions: readonly Operation[] = ["stopOrb", "restartOrb", "takeOrbSnapshot", "deleteOrb"];
const membersOnly = "Requires a project member or owner.";
const noneEligible = "No selected Orbs qualify.";

function eligibility({ state, target }: Props, operation: Operation) {
  const count = state.canManage ? target.orbIds.filter(id => {
    const orb = state.targets[id];
    return orb && orb.state !== "unknown" && orb.allowed.includes(operation);
  }).length : 0;
  return { count, reason: !state.canManage ? membersOnly : count === 0 ? noneEligible : undefined };
}

export function OrbBulkMenu({ state, target, onOpen }: Props & { onOpen: (target: Selection) => void }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const pendingReview = useRef<OrbBulkAction>(null);
  const hasSelection = target.orbIds.length > 0;
  const menuActions = actions.map(action => ({ ...action, ...eligibility({ state, target }, action.operation) }));
  return <DropdownMenu key={String(hasSelection)} onOpenChange={open => {
    if (open) onOpen(target);
  }}>
    <DropdownMenuTrigger asChild>
      <Button ref={trigger} disabled={!hasSelection}
        aria-description={hasSelection ? undefined : "Select one or more Orbs."}>
        Actions <ChevronDown size={14} aria-hidden="true" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent className="orb-bulk-menu" align="start" collisionPadding={12} sideOffset={2}
      onCloseAutoFocus={event => {
        const review = pendingReview.current;
        pendingReview.current = null;
        if (review) {
          event.preventDefault();
          trigger.current?.focus();
          state.onReview(review);
        }
      }}>
      <DropdownMenuLabel className="orb-bulk-menu-label">{target.orbIds.length} selected</DropdownMenuLabel>
      {!state.canManage && <p className="orb-bulk-menu-detail">{membersOnly}</p>}
      {menuActions.map(({ operation, label, Icon, count, reason }) => {
        const destructive = operation === "deleteOrb";
        return <Fragment key={operation}>
          {destructive && <DropdownMenuSeparator />}
          <DropdownMenuItem disabled={Boolean(reason)} variant={destructive ? "destructive" : undefined}
            aria-description={reason} onSelect={() => { pendingReview.current = { ...target, operation }; }}>
            <Icon aria-hidden="true" />
            <span>{label}{state.canManage && (count < target.orbIds.length || operation === "startOrb")
              && ` (${count} eligible)`}</span>
          </DropdownMenuItem>
        </Fragment>;
      })}
      {state.canManage && menuActions.every(({ reason }) => reason)
        && <p className="orb-bulk-menu-detail">{noneEligible}</p>}
    </DropdownMenuContent>
  </DropdownMenu>;
}

export function OrbBulkToolbar({ state, target }: Props) {
  const counts = new Map<WorkloadState, number>();
  for (const id of target.orbIds) {
    const status = state.targets[id]?.state ?? "unknown";
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  const summary = [...counts].map(([status, count]) => `${count} ${status}`).join(" · ");
  return <section className="orb-bulk-toolbar" aria-label="Selected Orbs">
    <strong role="status">{target.orbIds.length} selected</strong>
    <div className="orb-bulk-shortcuts">
      {actions.filter(({ operation }) => quickActions.includes(operation)).map(({ operation, label }) => {
        const { reason } = eligibility({ state, target }, operation);
        return <Button key={operation} aria-disabled={Boolean(reason)} aria-description={reason}
          className={operation === "deleteOrb" ? "orb-bulk-delete" : undefined}
          onClick={() => state.onReview({ ...target, operation })}>{label}</Button>;
      })}
    </div>
    <p>{summary}. {state.canManage ? "Review which Orbs qualify before confirming." : membersOnly}</p>
  </section>;
}
