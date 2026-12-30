// Composes the shadcn/Radix alert dialog with the dashboard submit button.
"use client";

import * as AlertDialog from "./alert-dialog.tsx";
import { X } from "lucide-react";
import { useState, type ReactElement, type ReactNode } from "react";
import { createSubmitGuard } from "../forms/submit-guard.ts";
import { ValidationMessage } from "../forms/validation-message.tsx";
import { Button } from "./button.tsx";

type Props = {
  trigger: ReactElement;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  pendingLabel: string;
  cancelLabel?: string;
  closeLabel?: string;
  className?: string;
  destructive?: boolean;
  confirmDisabled?: boolean;
  children?: ReactNode;
  messages?: readonly string[];
  onConfirm: () => Promise<void>;
  onConfirmError: (error: unknown) => void;
};

export function ConfirmDialog({ trigger, open, onOpenChange, title, description, confirmLabel, pendingLabel,
  cancelLabel = "Cancel", closeLabel, className, destructive, confirmDisabled, children, messages = [],
  onConfirm, onConfirmError }: Props) {
  const [pending, setPending] = useState(false);
  const [submit] = useState(() => createSubmitGuard(setPending));
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="confirm-overlay" />
        <AlertDialog.Content className={className ? `confirm-dialog ${className}` : "confirm-dialog"} onEscapeKeyDown={event => {
          if (pending) event.preventDefault();
        }}>
          <AlertDialog.Title className="confirm-dialog-title">{title}</AlertDialog.Title>
          {closeLabel && <Button className="confirm-dialog-close" aria-label={closeLabel} aria-disabled={pending}
            onClick={() => onOpenChange(false)}><X size={14} aria-hidden="true" /></Button>}
          <AlertDialog.Description className="confirm-dialog-description">{description}</AlertDialog.Description>
          <form className="confirm-dialog-form" onSubmit={event => {
            event.preventDefault();
            event.stopPropagation();
            if (!confirmDisabled) void submit(onConfirm).catch(onConfirmError);
          }}>
            {children}
            <ValidationMessage messages={messages} scope="form" />
            <div className="confirm-dialog-actions">
              <AlertDialog.Cancel asChild>
                <Button aria-disabled={pending}>{cancelLabel}</Button>
              </AlertDialog.Cancel>
              <Button type="submit" variant={destructive ? "destructive" : "primary"}
                aria-disabled={confirmDisabled} pending={pending} pendingLabel={pendingLabel}>{confirmLabel}</Button>
            </div>
          </form>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
