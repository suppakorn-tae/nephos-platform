// Renders the A52 confirmation in the A11 account drawer.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { useEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { Button } from "../../../components/ui/button.tsx";
import type { AdminUser } from "../../../data/contract.ts";
import "./disable-account.css";

export type DisableRecovery = "stale" | "review" | "refresh-failed";

type Props = {
  user: AdminUser;
  kindLabel: string;
  pending: boolean;
  recovery?: DisableRecovery;
  messages?: readonly string[];
  onCancel: () => void;
  onSubmit: () => void;
};

export function DisableAccount({ user, kindLabel, pending, recovery, messages = [],
  onCancel, onSubmit }: Props) {
  const drawer = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const review = useRef<HTMLDivElement>(null);
  const needsReview = recovery === "stale" || recovery === "review";

  useEffect(() => {
    const element = drawer.current;
    element?.showModal();
    cancel.current?.focus();
    return () => element?.close();
  }, []);

  useEffect(() => {
    if (needsReview) review.current?.focus();
  }, [needsReview, user]);

  const canSubmit = !pending && recovery !== "refresh-failed" && !user.disabled;

  return <ModalDialog ref={drawer} role="alertdialog" aria-modal="true" className="edit-user-drawer" aria-labelledby="disable-account-title"
    aria-describedby="disable-account-impact" onCancel={event => {
      event.preventDefault();
      if (!pending) onCancel();
    }}>
    <header className="edit-user-header">
      <h2 id="disable-account-title">Disable {user.display_name}?</h2>
      <Button aria-label="Close" aria-disabled={pending} onClick={onCancel}>×</Button>
    </header>
    <form className="edit-user-form" onSubmit={event => {
      event.preventDefault();
      if (canSubmit) onSubmit();
    }}>
      <div className="edit-user-body disable-account-body">
        <dl className="disable-account-identity">
          <dt>Display name</dt><dd>{user.display_name}</dd>
          <dt>Username</dt><dd>{user.username}</dd>
          <dt>Role</dt><dd>{user.is_admin ? "Administrator" : "User"}</dd>
          <dt>Account type</dt><dd>{kindLabel}</dd>
        </dl>
        <p id="disable-account-impact">Disabling this account blocks both password and SSO sign-in and ends every current session.</p>
        {needsReview && <div ref={review} tabIndex={-1}>
          <Alert tone="warning">
            <p>{user.disabled ? "This account is already disabled." : recovery === "stale"
              ? "This account changed. Review the change, then retry." : "Review the current account before disabling it."}</p>
          </Alert>
        </div>}
        {messages.length > 0 && <Alert tone="error">{messages.map((message, index) =>
          <p key={index}>{message}</p>)}</Alert>}
      </div>
      <footer className="edit-user-footer">
        <Button ref={cancel} aria-disabled={pending} onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="destructive" aria-disabled={!canSubmit}
          pending={pending} pendingLabel="Disabling…">Disable account</Button>
      </footer>
    </form>
  </ModalDialog>;
}
