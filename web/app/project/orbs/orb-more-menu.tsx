// Renders the C14 toolbar menu for the selected Orb and delegates commands to its owner.
"use client";

import { Archive, ArrowLeftRight, Camera, ChevronDown, Copy, Maximize2, Pencil, Tag, Trash2 } from "lucide-react";
import { Button } from "../../../components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import type { Ref } from "../../../data/contract";
import "./orb-more-menu.css";

const actions = [
  { id: "resize", label: "Resize", Icon: Maximize2 },
  { id: "move", label: "Move to node", Icon: ArrowLeftRight },
  { id: "take-snapshot", label: "Take snapshot", Icon: Camera },
  { id: "turn-on-backups", label: "Turn on backups", Icon: Archive },
  { id: "edit-labels", label: "Edit labels", Icon: Tag },
  { id: "rename", label: "Rename", Icon: Pencil },
  { id: "copy-id", label: "Copy ID", Icon: Copy },
] as const;

export type OrbMoreAction = (typeof actions)[number]["id"] | "delete";

type Props = {
  orb: Pick<Ref, "id" | "name">;
  allowedActions: readonly OrbMoreAction[];
  onOpenChange?: (open: boolean) => void;
  onAction: (action: OrbMoreAction, orbId: string) => void;
};

export function OrbMoreMenu({ orb, allowedActions, onOpenChange, onAction }: Props) {
  return (
    <DropdownMenu onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button className="orb-more-trigger" aria-label={`More actions for ${orb.name}`}>
          More <ChevronDown size={14} aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="orb-more-menu" align="end" collisionPadding={8}>
        {actions.map(({ id, label, Icon }) => (
          <DropdownMenuItem key={id} disabled={!allowedActions.includes(id)}
            onSelect={() => onAction(id, orb.id)}>
            <Icon aria-hidden="true" />{label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" disabled={!allowedActions.includes("delete")}
          onSelect={() => onAction("delete", orb.id)}>
          <Trash2 aria-hidden="true" />Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
