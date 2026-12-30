// Renders the A35 menu for an installed image and hands off the chosen command.
"use client";

import { DashboardPopover, MenuAction } from "../../../components/ui/popover.tsx";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "../../../components/ui/button";
import type { AdminImage } from "../../../data/contract";
import "./image-actions.css";

const commands = [
  { id: "disable", label: "Disable version", icon: "M12 3v9m5-7a8 8 0 1 1-10 0" },
  { id: "delete", label: "Delete image", icon: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13m-8 3v7m4-7v7" },
] as const;

type ImageCommand = typeof commands[number]["id"];

export type ImageActionsProps = {
  image: Pick<AdminImage, "id" | "name" | "version">;
  permitted: Readonly<Record<ImageCommand, boolean>>;
  onOpen?: (imageId: AdminImage["id"]) => void;
  onAction: (command: ImageCommand, imageId: AdminImage["id"]) => void;
};

export function ImageActions({ image, permitted, onOpen, onAction }: ImageActionsProps) {
  const menuId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const canOpen = commands.some(({ id }) => permitted[id]);
  const title = image.version ? `${image.name} ${image.version}` : image.name;

  function dismiss() {
    setOpen(false);
    trigger.current?.focus();
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      dismiss();
      return;
    }
    if (event.key === "Tab") {
      requestAnimationFrame(() => setOpen(false));
      return;
    }
  }

  return <>
    <DashboardPopover menu open={open} onOpenChange={next => setOpen(next && canOpen)} trigger={
      <Button ref={trigger} className="image-actions-trigger" aria-label={`Actions for ${title}`}
        aria-haspopup="menu" aria-expanded={open} aria-controls={menuId}
        aria-disabled={!canOpen} onKeyDown={event => {
          if (!canOpen || event.key !== "ArrowDown") return;
          event.preventDefault();
          setOpen(true);
        }}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <circle cx="8" cy="4" r="1" /><circle cx="8" cy="8" r="1" /><circle cx="8" cy="12" r="1" />
        </svg>
      </Button>
    } ref={menu} id={menuId} className="image-actions-menu"
      aria-label={`Image actions for ${title}`} onKeyDown={onMenuKeyDown}
      onVisibility={(opened, element) => {
        if (opened) {
          element.querySelector<HTMLButtonElement>('[role="menuitem"]:not([aria-disabled])')?.focus();
          onOpen?.(image.id);
        }
      }}>
      {commands.map(({ id, label, icon }) => <MenuAction key={id} role="menuitem" tabIndex={-1}
        className="image-actions-item" data-command={id} aria-disabled={!permitted[id]} onClick={() => {
          dismiss();
          onAction(id, image.id);
        }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
        {label}
      </MenuAction>)}
    </DashboardPopover>
  </>;
}
