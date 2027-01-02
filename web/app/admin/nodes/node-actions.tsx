// A39 displays the commands authorized by Node details and emits the chosen command.
import { DashboardPopover, MenuAction } from "../../../components/ui/popover.tsx";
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

// Radix prevents the browser's default Tab navigation inside an open menu, so
// leaving a menu with Tab has to move focus explicitly. Walk the tabbable
// controls after the menu's trigger, skipping the menu's own subtree and the
// Radix focus guards it installs: dismissing the menu removes both, and the
// popover's restore-on-close would then pull focus back to the trigger. A
// candidate only counts once it actually holds focus, so hidden or inert
// elements are passed over.
const TABBABLE = "a[href], button, input, select, textarea, summary, [tabindex]";

function focusNextControl(from: HTMLElement | null, menu: HTMLElement | null): boolean {
  if (!from) return false;
  const controls = [...document.querySelectorAll<HTMLElement>(TABBABLE)]
    .filter(el => el.tabIndex >= 0 && !el.matches(":disabled") && el.isConnected);
  const index = controls.indexOf(from);
  if (index < 0) return false;
  for (const candidate of controls.slice(index + 1)) {
    if (candidate.closest("[data-radix-focus-guard]")) continue;
    if (menu && menu.contains(candidate)) continue;
    candidate.focus({ preventScroll: true });
    if (document.activeElement === candidate) return true;
  }
  return false;
}

function moveFocus(event: KeyboardEvent<HTMLDivElement>, trigger: HTMLButtonElement | null, menu: HTMLElement | null, close: () => void) {
  if (event.key !== "Tab") return;
  event.preventDefault();
  if (event.shiftKey) {
    close();
    trigger?.focus({ preventScroll: true });
    return;
  }
  // Forward Tab dismisses the menu and hands focus to the next control. Focus it
  // before dismissing: unmounting the focused item first would drop focus to <body>
  // and let the popover's restore-on-close pull it back to the trigger (issue #1706).
  const moved = focusNextControl(trigger, menu);
  close();
  if (!moved) trigger?.focus({ preventScroll: true });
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
    <DashboardPopover menu open={open} onOpenChange={setOpen} trigger={
      <Button ref={triggerRef} className="node-actions-trigger" aria-label={label} aria-haspopup="menu"
        aria-controls={id} aria-expanded={open}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="5" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="12" cy="19" r="1.6" />
        </svg>
      </Button>
    } id={id} ref={menu} className="node-actions-menu" aria-label={label}
      onKeyDown={event => moveFocus(event, triggerRef.current, menu.current, () => setOpen(false))}
      onVisibility={(opened, element) => {
        if (opened) menuItems(element)[0]?.focus();
        else if (document.activeElement === document.body) triggerRef.current?.focus({ preventScroll: true });
      }}>
      {permitted.map(command => <MenuAction key={command} role="menuitem" tabIndex={-1} onClick={() => {
        setOpen(false);
        onCommand(command);
      }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={commands[command].icon} /></svg>
        {commands[command].label}
      </MenuAction>)}
    </DashboardPopover>
  </>;
}
