// Renders the A54 SSO configuration error drawer over the A13 sign-in settings.
import { useEffect, useId, useRef } from "react";
import type { KeyboardEvent } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { Button } from "../../../components/ui/button.tsx";
import type { SsoConfig } from "../../../data/contract.ts";

export type SsoConfigErrorProps = {
  /** The saved configuration observed when the save failed; every row mirrors it. */
  config: SsoConfig;
  onClose: () => void;
  onEdit: () => void;
};

const missingValue = "Missing";

// The provider row names the provider the way the sign-in button does, minus its verb.
function providerName(config: SsoConfig) {
  const label = config.button_label?.trim();
  if (label) return label.replace(/^(?:sign in with|continue with)\s+/i, "");
  const issuer = config.issuer?.trim();
  if (issuer) {
    try {
      return new URL(issuer).hostname;
    } catch {
      return issuer;
    }
  }
  return "SSO provider";
}

// Only visible, enabled controls take part in the trap while the drawer is open.
const focusableSelector = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

export function SsoConfigError({ config, onClose, onEdit }: SsoConfigErrorProps) {
  const id = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  // The drawer takes focus on open and hands it back to whatever opened it on exit.
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.focus();
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const controls = [...(dialogRef.current?.querySelectorAll<HTMLElement>(focusableSelector) ?? [])]
      .filter(element => !element.hasAttribute("disabled") && element.getClientRects().length > 0);
    if (controls.length === 0) return;
    const first = controls[0];
    const last = controls[controls.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === dialogRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return <>
    <div className="sso-error-overlay" aria-hidden="true" onClick={onClose} />
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`}
      tabIndex={-1} className="sso-error-drawer" onKeyDown={onKeyDown}>
      <header className="sso-error-header">
        <div>
          <h2 id={`${id}-title`}>SSO configuration error</h2>
          <p className="sso-error-subtitle">Single sign-on</p>
        </div>
        <button type="button" className="sso-error-close" aria-label="Close" onClick={onClose}>
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M2.5 2.5l9 9M11.5 2.5l-9 9" stroke="currentColor" strokeWidth="1.5"
              strokeLinecap="round" />
          </svg>
        </button>
      </header>
      <div className="sso-error-body">
        <dl className="sso-error-rows">
          <dt>Provider</dt>
          <dd data-strong="true">{providerName(config)}</dd>
          <dt>Issuer</dt>
          <dd>{config.issuer?.trim() || missingValue}</dd>
          <dt>Client ID</dt>
          <dd>{config.client_id?.trim() || missingValue}</dd>
        </dl>
        <Alert tone="error" className="feedback-alert sso-error-alert">
          <svg className="sso-error-alert-icon" aria-hidden="true" width="16" height="16"
            viewBox="0 0 16 16" fill="none">
            <path d="M8 1.7 15 14.2H1L8 1.7Z" stroke="currentColor" strokeWidth="1.4"
              strokeLinejoin="round" />
            <path d="M8 6.2v3.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            <circle cx="8" cy="12" r="1" fill="currentColor" />
          </svg>
          {/* The heading sits beside the glyph; the explanation spans under both. */}
          <strong>Required settings missing</strong>
          <p>Enter the HTTPS issuer URL and client credentials before enabling SSO.
            Local sign-in remains available.</p>
        </Alert>
      </div>
      <footer className="sso-error-footer">
        <Button onClick={onClose}>Close</Button>
        <Button variant="primary" onClick={onEdit}>Edit SSO settings</Button>
      </footer>
    </div>
  </>;
}
