// Renders Flow 10 access states and explains why an owner-supplied action is disabled.
"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "../ui/button.tsx";
import { ErrorState } from "./read-state.tsx";
import "./no-permission.css";

type Access =
  | { kind: "allowed" }
  | { kind: "read-only"; notice: string }
  | { kind: "denied"; instruction: string; requestId?: string; exit: { label: string; onExit: () => void } };

export function NoPermission({ access, children }: { access: Access; children: ReactNode }) {
  const exit = useRef<HTMLButtonElement>(null);
  const denied = access.kind === "denied";

  useEffect(() => {
    // The control that opened or refreshed this view may have been removed with its content.
    if (denied) exit.current?.focus();
  }, [denied]);

  if (access.kind === "denied") {
    return <div className="no-permission-panel">
      <ErrorState title="You don’t have access" instruction={access.instruction} requestId={access.requestId}
        action={<Button ref={exit} onClick={access.exit.onExit}>{access.exit.label}</Button>} />
    </div>;
  }

  return <>
    {access.kind === "read-only" && <p className="no-permission-notice" role="status">{access.notice}</p>}
    {children}
  </>;
}

type Permission = { allowed: true; onAction: () => void } | { allowed: false; reason: string };

export function PermissionAction({ children, permission, variant }: {
  children: ReactNode;
  permission: Permission;
  variant?: "default" | "primary" | "destructive";
}) {
  const reasonId = useId();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (permission.allowed) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape") setDismissed(true);
    }
    // A pointer user can dismiss the reason without moving focus to the button.
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [permission.allowed]);

  return <span className="permission-action" data-dismissed={dismissed}
    onPointerEnter={() => setDismissed(false)}>
    <Button variant={variant} aria-disabled={!permission.allowed}
      aria-describedby={permission.allowed ? undefined : reasonId}
      onFocus={() => setDismissed(false)}
      onClick={permission.allowed ? permission.onAction : undefined}>{children}</Button>
    {!permission.allowed && <span id={reasonId} className="permission-action-reason" role="tooltip">
      {permission.reason}
    </span>}
  </span>;
}
