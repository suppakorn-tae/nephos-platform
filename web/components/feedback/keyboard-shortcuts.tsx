// Renders T16 from the active shell and feature's available keyboard bindings.
"use client";

import { Fragment, useEffect, useRef } from "react";
import { X } from "lucide-react";
import { Button } from "../ui/button.tsx";
import * as Dialog from "../ui/dialog.tsx";
import "./keyboard-shortcuts.css";

export type ShortcutBinding = {
  id: string;
  keys: readonly [string, ...string[]];
  description: string;
  available: boolean;
};

type Props = {
  bindings: readonly ShortcutBinding[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Persistent Help trigger for an entry that disappears when its menu closes. */
  getHelpTrigger: () => HTMLElement | null;
};

export function KeyboardShortcuts({ bindings, open, onOpenChange, getHelpTrigger }: Props) {
  const keyboardOrigin = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) return;

    function showShortcuts(event: KeyboardEvent) {
      if (event.key !== "?" || event.defaultPrevented || event.repeat || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey) return;

      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable ||
        target.closest("input, textarea, select, [role='textbox'], [role='combobox'], dialog, [role='dialog'], [role='alertdialog'], :popover-open"))) return;

      event.preventDefault();
      const focused = document.activeElement;
      keyboardOrigin.current = focused instanceof HTMLElement ? focused : null;
      onOpenChange(true);
    }

    window.addEventListener("keydown", showShortcuts);
    return () => window.removeEventListener("keydown", showShortcuts);
  }, [open, onOpenChange]);

  return <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <Dialog.Portal>
      <Dialog.Overlay className="confirm-overlay" />
      <Dialog.Content className="confirm-dialog keyboard-shortcuts" aria-describedby={undefined}
        onCloseAutoFocus={event => {
          // Radix restores focus after dismissal. Supply the origin for these external entries.
          event.preventDefault();
          const origin = keyboardOrigin.current;
          keyboardOrigin.current = null;
          const target = origin?.isConnected && origin !== document.body ? origin : getHelpTrigger();
          target?.focus({ preventScroll: true });
        }}>
        <Dialog.Title className="confirm-dialog-title">Keyboard shortcuts</Dialog.Title>
        <Dialog.Close asChild>
          <Button className="keyboard-shortcuts-close" aria-label="Close" title="Close">
            <X size={14} aria-hidden="true" />
          </Button>
        </Dialog.Close>
        <dl className="keyboard-shortcuts-list">
          {bindings.filter(binding => binding.available).map(({ id, keys, description }) => <div key={id}>
            <dt>{keys.map((key, index) => <Fragment key={index}>
              {index > 0 && <span>then</span>}<kbd>{key}</kbd>
            </Fragment>)}</dt>
            <dd>{description}</dd>
          </div>)}
        </dl>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
