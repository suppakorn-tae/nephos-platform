// Renders the A35 menu for an installed image and hands off the chosen command.
"use client";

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
    menu.current?.hidePopover();
    trigger.current?.focus();
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      dismiss();
      return;
    }
    if (event.key === "Tab") {
      const panel = event.currentTarget;
      requestAnimationFrame(() => panel.hidePopover());
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
    const index = items.indexOf(event.target as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
      : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  }

  return <>
    <Button ref={trigger} className="image-actions-trigger" aria-label={`Actions for ${title}`}
      aria-haspopup="menu" aria-expanded={open} aria-controls={menuId}
      aria-disabled={!canOpen} popoverTarget={menuId} onKeyDown={event => {
        if (!canOpen || event.key !== "ArrowDown") return;
        event.preventDefault();
        menu.current?.showPopover({ source: event.currentTarget });
      }}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <circle cx="8" cy="4" r="1" /><circle cx="8" cy="8" r="1" /><circle cx="8" cy="12" r="1" />
      </svg>
    </Button>
    <div ref={menu} id={menuId} className="image-actions-menu" role="menu"
      aria-label={`Image actions for ${title}`} popover="auto" onKeyDown={onMenuKeyDown}
      onToggle={event => {
        const opened = event.newState === "open";
        setOpen(opened);
        if (opened) {
          event.currentTarget.querySelector<HTMLButtonElement>('[role="menuitem"]:not([aria-disabled])')?.focus();
          onOpen?.(image.id);
        }
      }}>
      {commands.map(({ id, label, icon }) => <Button key={id} role="menuitem" tabIndex={-1}
        className="image-actions-item" data-command={id} aria-disabled={!permitted[id]} onClick={() => {
          dismiss();
          onAction(id, image.id);
        }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
        {label}
      </Button>)}
    </div>
  </>;
}
