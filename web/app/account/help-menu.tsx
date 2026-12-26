// Renders G12: the help menu opened from the top-bar trigger. Typed props and callbacks only.
import { useRef, useState, type KeyboardEvent } from "react";
import { Button } from "../../components/ui/button";
import type { Session } from "../../data/contract";
import "./help-menu.css";

export type { Session };

/** Entry ids the owner maps to destinations; the menu never routes or fetches on its own. */
export type HelpEntryId =
  | "documentation"
  | "api-reference"
  | "keyboard-shortcuts"
  | "whats-new"
  | "report-a-problem";

export type HelpMenuProps = {
  /** Signed-in session from getSession (self); the menu serves every session. */
  session: Session;
  /** Emitted when an available entry is activated; unavailable entries never emit. */
  onOpenEntry: (entry: HelpEntryId) => void;
};

type HelpEntry = {
  id: HelpEntryId;
  label: string;
  /** Stroke glyph path drawn at 16px, following the G12 board. */
  icon: string;
  /** False while the destination has no route in this release; the entry stays visible but inert. */
  available: boolean;
  /** Screen-reader description for an unavailable entry; never emitted as an event. */
  unavailableNote?: string;
};

function glyph(d: string) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>;
}

// Documentation and API reference stay external links, shortcuts open the T16 overlay and
// reporting stays external. The 1.0 release notes have no dashboard route in MVP 1; they ship
// with the docs site, so that entry stays visible but inert, as G15 keeps Add SSH key until
// G16 lands. The owner re-checks destinations per action before any navigation.
const helpEntries: readonly HelpEntry[] = [
  { id: "documentation", label: "Documentation", available: true,
    icon: "M12 6c-1.6-1.4-4-2-7-2v14c3 0 5.4.6 7 2 1.6-1.4 4-2 7-2V4c-3 0-5.4.6-7 2Zm0 0v14" },
  { id: "api-reference", label: "API reference", available: true,
    icon: "M14 4h6v6M20 4l-9 9M10 6H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" },
  { id: "keyboard-shortcuts", label: "Keyboard shortcuts", available: true,
    icon: "M4 4h7v7H4Zm9 0h7v7h-7ZM4 13h7v7H4Zm9 0h7v7h-7Z" },
  { id: "whats-new", label: "What's new in 1.0", available: false,
    unavailableNote: "What's new in 1.0 is unavailable in this release; the release notes ship with the docs site.",
    icon: "m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.4l6.1-.9Z" },
  { id: "report-a-problem", label: "Report a problem", available: true,
    icon: "M12 4 2.8 20h18.4Zm0 6v5m0 3h.01" },
];

export function HelpMenu({ session, onOpenEntry }: HelpMenuProps) {
  const [open, setOpen] = useState(false);
  // The top layer resolves against the viewport, so the open position is measured once.
  const [placement, setPlacement] = useState<{ top: number; right: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const items = () => Array.from(panel.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);

  // Arrow keys walk the entries in DOM order; Tab keeps the native order of the same buttons.
  function onPanelKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const buttons = items();
    if (!buttons.length) return;
    event.preventDefault();
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "ArrowDown" ? (current + 1) % buttons.length
      : event.key === "ArrowUp" ? (current - 1 + buttons.length) % buttons.length
      : event.key === "Home" ? 0 : buttons.length - 1;
    buttons[next]?.focus();
  }

  return <div className="help-menu">
    <Button ref={trigger} className="help-menu-trigger"
      aria-label={`Help, ${session.account.display_name}`} aria-expanded={open}
      aria-controls="help-menu-panel" popoverTarget="help-menu-panel"
      onKeyDown={event => {
        if (event.key !== "ArrowDown") return;
        event.preventDefault();
        // Opening from the trigger lands on the first entry, as the menu pattern expects.
        if (!open) panel.current?.showPopover();
        else items()[0]?.focus();
      }}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M9.6 9.2a2.4 2.4 0 0 1 4.8.3c0 1.6-2.4 2-2.4 3.3" />
        <path d="M12 16.8h.01" />
      </svg>
    </Button>
    <div id="help-menu-panel" ref={panel} className="help-menu-panel" role="group"
      aria-label="Help menu" popover="auto"
      style={placement ? { top: placement.top, right: placement.right } : undefined}
      onKeyDown={onPanelKeyDown}
      onToggle={event => {
        const opened = event.newState === "open";
        setOpen(opened);
        if (opened) {
          const rect = trigger.current?.getBoundingClientRect();
          if (rect) setPlacement({
            top: rect.bottom + 8,
            right: Math.max(8, window.innerWidth - rect.right),
          });
          items()[0]?.focus();
          return;
        }
        setPlacement(null);
        // Dismissal and activation both hand focus back, as the menu pattern expects.
        trigger.current?.focus();
      }}>
      <h2 className="help-menu-heading">Help</h2>
      {helpEntries.map(entry => <span key={entry.id} className="help-menu-entry-wrap">
        {entry.available
          ? <Button className="help-menu-item" popoverTarget="help-menu-panel"
            popoverTargetAction="hide"
            onClick={() => onOpenEntry(entry.id)}>{glyph(entry.icon)}{entry.label}</Button>
          // The note lives beside the button so the button's own text stays clean for names
          // and the description remains readable through aria-describedby.
          : <Button className="help-menu-item" aria-disabled="true"
            aria-describedby={`help-entry-${entry.id}-note`}>
            {glyph(entry.icon)}{entry.label}
          </Button>}
        {!entry.available && <span id={`help-entry-${entry.id}-note`} className="visually-hidden">
          {entry.unavailableNote}
        </span>}
      </span>)}
    </div>
  </div>;
}
