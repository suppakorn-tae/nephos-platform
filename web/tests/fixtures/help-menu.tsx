// Mounts the G12 help menu with a synthetic session and records owner callbacks.
import { createRoot } from "react-dom/client";
import { HelpMenu } from "../../app/account/help-menu";
import type { Session } from "../../app/account/help-menu";

type RecordedEvent = { event: "openEntry"; entry: string };

declare global {
  interface Window {
    helpMenuFixture: { session: Session };
    helpMenuEvents: RecordedEvent[];
  }
}

function Menu() {
  const initial = window.helpMenuFixture;
  return <header className="fixture-bar" style={{
    display: "flex", justifyContent: "flex-end", alignItems: "center",
    minHeight: "var(--top-bar-height)", padding: "0 var(--gutter)",
    background: "var(--header)", color: "var(--header-text)",
  }}>
    <HelpMenu session={initial.session}
      onOpenEntry={entry => window.helpMenuEvents.push({ event: "openEntry", entry })} />
  </header>;
}

window.helpMenuEvents = window.helpMenuEvents ?? [];
createRoot(document.getElementById("fixture")!).render(<Menu />);
