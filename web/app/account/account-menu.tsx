// Renders G13: the account menu opened from the top-bar trigger. Typed props and callbacks only.
import { useRef, useState } from "react";
import { Alert } from "../../components/feedback/alert";
import { Button } from "../../components/ui/button";
import type { Account } from "../../data/contract";
import "./account-menu.css";

export type { Account };

export type AccountMenuTheme = "light" | "dark" | "auto";
export type AccountMenuDestination = "profile" | "ssh-keys" | "administration";

export type AccountMenuProps = {
  /** Signed-in account from getMe; drives the identity line and permitted commands. */
  account: Account;
  /** Theme preference the segment currently shows. */
  theme: AccountMenuTheme;
  /** True while the owner's logout request is in flight. */
  signOutPending?: boolean;
  /** Failure message for the last logout attempt, shown inside the menu. */
  signOutError?: string;
  onNavigate: (destination: AccountMenuDestination) => void;
  onThemeChange: (theme: AccountMenuTheme) => void;
  onSignOut: () => void;
};

const kindLabels: Record<Account["kind"], string> = {
  local: "local account",
  sso: "SSO account",
  iam: "IAM account",
};

const themeOptions: readonly { value: AccountMenuTheme; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "auto", label: "Auto" },
];

function initials(displayName: string) {
  return displayName.split(/\s+/).filter(Boolean).slice(0, 2)
    .map(part => part.charAt(0).toUpperCase()).join("");
}

function icon(d: string) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>;
}

const profileIcon = icon("M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0");
const keysIcon = icon("M14 10a4 4 0 1 0-4 4h1v4h3v-2h2v-2h2v-4h-4Zm0-2h.01");
const adminIcon = icon("M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm7.4 3 1.8 1-1 1.8-2.3-.4-.9 1.5.4 2.3-1.8 1-1.6-1.7h-1.8L9.6 21l-1.8-1 .4-2.3-.9-1.5-2.3.4-1-1.8 1.8-1v-1.8l-1.8-1 1-1.8 2.3.4.9-1.5-.4-2.3 1.8-1L11.2 6h1.8l1.6-1.7 1.8 1-.4 2.3.9 1.5 2.3-.4 1 1.8-1.8 1Z");
const signOutIcon = icon("M14 4H6v16h8M10 12h10m0 0-3-3m3 3-3 3");

export function AccountMenu({
  account, theme, signOutPending = false, signOutError, onNavigate, onThemeChange, onSignOut,
}: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  // The top layer resolves against the viewport, so the open position is measured once.
  const [placement, setPlacement] = useState<{ top: number; right: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  return <div className="account-menu">
    <Button ref={trigger} className="account-menu-trigger"
      aria-label={`Account, ${account.display_name}`} aria-expanded={open}
      aria-controls="account-menu-panel" popoverTarget="account-menu-panel">
      <span className="account-avatar" aria-hidden="true">{initials(account.display_name)}</span>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </Button>
    <div id="account-menu-panel" ref={panel} className="account-menu-panel" role="group"
      aria-label="Account menu" popover="auto"
      style={placement ? { top: placement.top, right: placement.right } : undefined}
      onToggle={event => {
        const opened = event.newState === "open";
        setOpen(opened);
        if (opened) {
          const rect = trigger.current?.getBoundingClientRect();
          if (rect) setPlacement({
            top: rect.bottom + 8,
            right: Math.max(8, window.innerWidth - rect.right),
          });
          panel.current?.querySelector<HTMLButtonElement>("button")?.focus();
          return;
        }
        setPlacement(null);
        // Dismissal and activation both hand focus back, as the menu pattern expects.
        trigger.current?.focus();
      }}>
      <header className="account-menu-identity">
        <span className="account-avatar" aria-hidden="true">{initials(account.display_name)}</span>
        <div>
          <h2 className="account-menu-name">{account.display_name}</h2>
          <p className="account-menu-subline">
            {account.username} · {kindLabels[account.kind]}{account.is_admin ? " · admin" : ""}
          </p>
        </div>
      </header>
      <hr className="account-menu-divider" />
      <nav aria-label="Account pages">
        <Button className="account-menu-item" popoverTarget="account-menu-panel"
          popoverTargetAction="hide" onClick={() => onNavigate("profile")}>{profileIcon}Profile</Button>
        <Button className="account-menu-item" popoverTarget="account-menu-panel"
          popoverTargetAction="hide" onClick={() => onNavigate("ssh-keys")}>{keysIcon}SSH keys</Button>
        {account.is_admin && <Button className="account-menu-item" popoverTarget="account-menu-panel"
          popoverTargetAction="hide"
          onClick={() => onNavigate("administration")}>{adminIcon}Administration</Button>}
      </nav>
      <hr className="account-menu-divider" />
      <div className="account-menu-theme" role="group" aria-label="Theme">
        <span className="account-menu-theme-label">Theme</span>
        <div className="account-menu-theme-options">
          {themeOptions.map(option => <Button key={option.value} className="account-menu-theme-option"
            aria-pressed={theme === option.value}
            onClick={() => onThemeChange(option.value)}>{option.label}</Button>)}
        </div>
      </div>
      <hr className="account-menu-divider" />
      <Button className="account-menu-item account-menu-signout" pending={signOutPending}
        pendingLabel="Signing out…" onClick={() => onSignOut()}>{signOutIcon}Sign out</Button>
      {signOutError && <Alert tone="error" className="account-menu-error">{signOutError}</Alert>}
    </div>
  </div>;
}
