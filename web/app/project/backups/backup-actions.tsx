// S37 opens the permitted backup policy review from its S8 row.
"use client";

import { EllipsisVertical, Power } from "lucide-react";
import { useRef } from "react";
import { Button } from "../../../components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../../../components/ui/dropdown-menu";
import "./backup-actions.css";

type BackupActionsProps = {
  orbName: string;
  onReviewDisable: () => void;
};

export function BackupActions({ orbName, onReviewDisable }: BackupActionsProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const reviewSelected = useRef(false);
  const label = `Actions for ${orbName}`;

  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button ref={trigger} className="s8-plain s8-icon" aria-label={label}>
        <EllipsisVertical size={15} aria-hidden="true" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent className="s37-menu" align="end" aria-label={label} collisionPadding={8} sideOffset={0}
      onCloseAutoFocus={event => {
        if (!reviewSelected.current) return;
        reviewSelected.current = false;
        event.preventDefault();
        // Restore the trigger before the owner opens S18 so its dismissal can return here.
        if (!trigger.current?.isConnected) return;
        trigger.current.focus();
        onReviewDisable();
      }}>
      <DropdownMenuItem variant="destructive" onSelect={() => { reviewSelected.current = true; }}>
        <Power aria-hidden="true" />
        Turn off backups
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}
