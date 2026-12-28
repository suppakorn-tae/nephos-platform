// A39 displays the commands authorized by Node details and emits the chosen command.
import { useId, useRef, useState } from "react";
import type { KeyboardEvent, RefObject } from "react";
import { Button } from "../../../components/ui/button";
import type { Node } from "../../../data/contract";

const commands = {
  settings: { label: "Node settings", icon: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-6v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2" },
  storage: { label: "View storage pools", icon: "M5 6a7 3 0 1 0 14 0A7 3 0 1 0 5 6Zm0 0v12a7 3 0 0 0 14 0V6M5 12a7 3 0 0 0 14 0" },
  certificate: { label: "View certificate", icon: "M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Zm-3-10 2 2 4-4" },
} as const;

export type NodeCommand = keyof typeof commands;

function menuItems(menu?: HTMLElement | null) {
  return Array.from(menu?.querySelectorAll<HTMLButtonElement>("[role=menuitem]") ?? []);
}

function moveFocus(event: KeyboardEvent<HTMLDivElement>, trigger: HTMLButtonElement | null) {
  const items = menuItems(event.currentTarget);
  const index = items.findIndex(item => item === event.target);
  const last = items.length - 1;
  let next;
  switch (event.key) {
    case "ArrowDown": next = index === last ? 0 : index + 1; break;
    case "ArrowUp": next = index <= 0 ? last : index - 1; break;
    case "Home": next = 0; break;
    case "End": next = last; break;
    case "Tab":
      if (event.shiftKey) event.preventDefault();
      event.currentTarget.hidePopover();
      if (event.shiftKey) trigger?.focus({ preventScroll: true });
      return;
    default: return;
  }
  event.preventDefault();
  items[next]?.focus();
}

export function NodeActions({ node, permitted, onCommand, triggerRef }: {
  node: Pick<Node, "name">;
  permitted: readonly NodeCommand[];
  onCommand: (command: NodeCommand) => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
}) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  if (!permitted.length) return null;
  const label = `Actions for ${node.name}`;

  return <>
    <Button ref={triggerRef} className="node-actions-trigger" aria-label={label} aria-haspopup="menu"
      aria-controls={id} aria-expanded={open} popoverTarget={id}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="12" cy="5" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="12" cy="19" r="1.6" />
      </svg>
    </Button>
    <div id={id} ref={menu} className="node-actions-menu" popover="auto" role="menu" aria-label={label}
      onKeyDown={event => moveFocus(event, triggerRef.current)}
      onToggle={event => {
        const opened = event.newState === "open";
        setOpen(opened);
        if (opened) menuItems(event.currentTarget)[0]?.focus();
        else if (document.activeElement === document.body) triggerRef.current?.focus({ preventScroll: true });
      }}>
      {permitted.map(command => <Button key={command} role="menuitem" tabIndex={-1} onClick={() => {
        menu.current?.hidePopover();
        onCommand(command);
      }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={commands[command].icon} /></svg>
        {commands[command].label}
      </Button>)}
    </div>
  </>;
}
