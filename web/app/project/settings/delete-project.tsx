// Renders the name-confirmed project deletion dialog inside Settings.
"use client";

import { Input } from "../../../components/ui/input.tsx";
import * as AlertDialog from "../../../components/ui/alert-dialog.tsx";
import { useState, type ReactElement } from "react";
import { FormField } from "../../../components/forms/form-field.tsx";
import { createSubmitGuard } from "../../../components/forms/submit-guard.ts";
import { ValidationMessage } from "../../../components/forms/validation-message.tsx";
import { Button } from "../../../components/ui/button.tsx";
import "./delete-project.css";

type Props = {
  name: string;
  canDelete: boolean;
  trigger: ReactElement;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  messages: readonly string[];
  onConfirm: () => Promise<void>;
  onConfirmError: (error: unknown) => void;
};

export function DeleteProject({ name, canDelete, trigger, open, onOpenChange, messages, onConfirm, onConfirmError }: Props) {
  const [value, setValue] = useState("");
  const [pending, setPending] = useState(false);
  const [submit] = useState(() => createSubmitGuard(setPending));
  const matches = value === name;
  return <AlertDialog.Root open={open} onOpenChange={next => {
    if (!next && !pending) setValue("");
    onOpenChange(next);
  }}>
    <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="confirm-overlay" />
      <AlertDialog.Content className="confirm-dialog delete-project-dialog" onEscapeKeyDown={event => {
        if (pending) event.preventDefault();
      }}>
        <AlertDialog.Title className="confirm-dialog-title">Delete {name}?</AlertDialog.Title>
        <AlertDialog.Description className="confirm-dialog-description">
          This can't be undone. Members lose access to {name}.
        </AlertDialog.Description>
        <form className="confirm-dialog-form" onSubmit={event => {
          event.preventDefault();
          event.stopPropagation();
          if (matches && canDelete) void submit(onConfirm).catch(onConfirmError);
        }}>
          <FormField id="delete-project-name" label={`Type ${name} to confirm`}>
            {control => <Input {...control} placeholder="Enter the project name" autoComplete="off"
              value={value} onChange={event => setValue(event.currentTarget.value)} />}
          </FormField>
          <ValidationMessage messages={messages} scope="form" />
          <div className="confirm-dialog-actions">
            <AlertDialog.Cancel asChild><Button aria-disabled={pending}>Cancel</Button></AlertDialog.Cancel>
            <Button type="submit" variant="destructive" aria-disabled={!matches || !canDelete}
              pending={pending} pendingLabel="Deleting…">Delete {name}</Button>
          </div>
        </form>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}
