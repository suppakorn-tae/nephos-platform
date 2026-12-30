// Presents T15 for a dirty form and lets its owner discard and leave.
"use client";

import { useState, type ReactElement } from "react";
import { ConfirmDialog } from "../ui/confirm-dialog.tsx";
import "./unsaved-changes.css";

export function UnsavedChanges({ trigger, changeDescription, onLeave }: {
  trigger: ReactElement;
  changeDescription: string;
  onLeave: () => void | Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  return <ConfirmDialog className="unsaved-changes" trigger={trigger} open={open}
    onOpenChange={next => { setOpen(next); setFailed(false); }}
    title="Leave without saving?" description={changeDescription}
    cancelLabel="Keep editing" closeLabel="Close" confirmLabel="Leave" pendingLabel="Leaving…" destructive
    messages={failed ? ["Couldn’t leave. Try again or keep editing."] : undefined}
    onConfirm={async () => { await onLeave(); setOpen(false); setFailed(false); }}
    onConfirmError={() => setFailed(true)} />;
}
