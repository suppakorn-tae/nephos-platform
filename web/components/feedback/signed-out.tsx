// Renders T13 above the current console page after the owner observes an ended session.
"use client";

import { ModalDialog } from "../ui/dialog.tsx";
import { useId, useLayoutEffect, useRef } from "react";
import { Button } from "../ui/button";
import "./signed-out.css";

export function SignedOut({ onSignIn }: { onSignIn: () => void }) {
  const title = useId();
  const description = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const primary = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const modal = dialog.current;
    if (!modal) return;
    modal.showModal();
    primary.current?.focus();
    return () => modal.close();
  }, []);

  return <ModalDialog ref={dialog} className="signed-out" aria-labelledby={title} aria-describedby={description}
    onCancel={event => {
      event.preventDefault();
      onSignIn();
    }}>
    <header className="signed-out-header">
      <svg className="signed-out-lock" width="16" height="16" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <rect x="5" y="10" width="14" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      </svg>
      <h2 id={title}>You’ve been signed out</h2>
      <Button className="signed-out-close" aria-label="Close" title="Close" onClick={onSignIn}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.5" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
      </Button>
    </header>
    <p id={description}>Your session ended. Sign in again to keep working. Running Orbs aren’t affected.</p>
    <footer className="signed-out-footer">
      <Button ref={primary} variant="primary" onClick={onSignIn}>Sign in again</Button>
    </footer>
  </ModalDialog>;
}
