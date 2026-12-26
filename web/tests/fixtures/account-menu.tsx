// Mounts the G13 account menu with synthetic account data and records owner callbacks.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { AccountMenu } from "../../app/account/account-menu";
import type { Account, AccountMenuTheme } from "../../app/account/account-menu";

type SignOutState = { pending: boolean; error?: string };
type RecordedEvent = { event: "navigate"; destination: string } | { event: "theme"; theme: AccountMenuTheme }
  | { event: "signOut" };

declare global {
  interface Window {
    accountMenuFixture: { account: Account; theme: AccountMenuTheme };
    accountMenuEvents: RecordedEvent[];
    accountMenuControl: { setSignOut: (state: SignOutState) => void };
  }
}

function Menu() {
  const initial = window.accountMenuFixture;
  const [theme, setTheme] = useState<AccountMenuTheme>(initial.theme);
  const [signOut, setSignOut] = useState<SignOutState>({ pending: false });
  useEffect(() => {
    window.accountMenuControl = { setSignOut };
  }, []);

  return <header className="fixture-bar" style={{
    display: "flex", justifyContent: "flex-end", alignItems: "center",
    minHeight: "var(--top-bar-height)", padding: "0 var(--gutter)",
    background: "var(--header)", color: "var(--header-text)",
  }}>
    <AccountMenu account={initial.account} theme={theme}
      signOutPending={signOut.pending} signOutError={signOut.error}
      onNavigate={destination => window.accountMenuEvents.push({ event: "navigate", destination })}
      onThemeChange={next => {
        setTheme(next);
        window.accountMenuEvents.push({ event: "theme", theme: next });
      }}
      onSignOut={() => {
        window.accountMenuEvents.push({ event: "signOut" });
        setSignOut({ pending: true });
      }} />
  </header>;
}

window.accountMenuEvents = window.accountMenuEvents ?? [];
createRoot(document.getElementById("fixture")!).render(<Menu />);
