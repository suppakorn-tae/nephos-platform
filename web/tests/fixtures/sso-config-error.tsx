// Mounts the A54 SSO configuration error drawer with synthetic config and records callbacks.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { SsoConfigError } from "../../app/admin/sign-in/sso-config-error";
import type { SsoConfig } from "../../data/contract";

type RecordedEvent = { event: "close" | "edit" };

declare global {
  interface Window {
    ssoErrorFixture: SsoConfig;
    ssoErrorEvents: RecordedEvent[];
  }
}

function Harness() {
  const [open, setOpen] = useState(false);
  const record = (event: RecordedEvent) => { window.ssoErrorEvents.push(event); };
  return <>
    <button type="button" onClick={() => setOpen(true)}>Open A54</button>
    {open && <SsoConfigError config={window.ssoErrorFixture}
      onClose={() => { record({ event: "close" }); setOpen(false); }}
      onEdit={() => { record({ event: "edit" }); setOpen(false); }} />}
  </>;
}

window.ssoErrorEvents = window.ssoErrorEvents ?? [];
createRoot(document.getElementById("fixture")!).render(<Harness />);
