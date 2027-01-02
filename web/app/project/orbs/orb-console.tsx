// Renders C19 and C20 for the Orb details owner, which owns the openOrbConsole stream.
"use client";

import { Copy, Maximize2, Minimize2, TriangleAlert } from "lucide-react";
import { useId, useRef, type KeyboardEvent } from "react";
import { Alert } from "../../../components/feedback/alert";
import { ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import type { Orb } from "../../../data/contract";
import type { OrbConnectScope } from "./orb-connect-menu";
import "./orb-console.css";

type ConsoleState =
  | { kind: "connecting" }
  | { kind: "connected"; device?: string; baudRate?: number; output: string; readOnly: boolean }
  | { kind: "error"; reason: string; requestId?: string };

type ConsoleKey = Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey">;

export type OrbConsoleProps = {
  scope: OrbConnectScope;
  state: ConsoleState;
  /** Effective image policy from the current Orb. Omitted for an unknown policy. */
  consoleAutologin?: Orb["console_autologin"];
  fullScreen?: boolean;
  onCopy?: (scope: OrbConnectScope, output: string) => void;
  onFullScreen?: (scope: OrbConnectScope, panel: HTMLElement) => void;
  onSendCtrlAltDel?: (scope: OrbConnectScope) => void;
  /** Return true when the stream owner handles the key and browser behavior should be suppressed. */
  onTerminalKey?: (scope: OrbConnectScope, key: ConsoleKey) => boolean;
  onRetry?: (scope: OrbConnectScope) => void;
};

export function OrbConsole({
  scope, state, consoleAutologin, fullScreen, onCopy, onFullScreen, onSendCtrlAltDel, onTerminalKey, onRetry,
}: OrbConsoleProps) {
  const helpId = useId();
  const warningId = useId();
  const panel = useRef<HTMLElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);

  if (state.kind === "connecting") return <section aria-label="Console">
    <Skeleton label="Connecting to the serial console…" layout="status" />
  </section>;

  if (state.kind === "error") return <section aria-label="Console">
    <ErrorState title="Serial console unavailable" instruction={state.reason} requestId={state.requestId}
      action={onRetry && <Button onClick={() => onRetry(scope)}>Retry</Button>} />
  </section>;

  const { output, device, baudRate, readOnly } = state;
  const customImage = consoleAutologin === false;
  const inputEnabled = !readOnly && !!onTerminalKey;
  const ScreenIcon = fullScreen ? Minimize2 : Maximize2;

  function handleKey(event: KeyboardEvent<HTMLPreElement>) {
    const { key, altKey, ctrlKey, metaKey, shiftKey } = event;
    if (event.nativeEvent.isComposing || ["Tab", "Alt", "Control", "Meta", "Shift"].includes(key)) return;
    if (ctrlKey && key === "]" && !altKey && !metaKey) {
      event.preventDefault();
      toolbar.current?.focus();
      return;
    }
    if (onTerminalKey?.(scope, { key, altKey, ctrlKey, metaKey, shiftKey })) event.preventDefault();
  }

  return <section aria-label="Console" className="orb-console" ref={panel}>
    {customImage && <Alert tone="warning" className="feedback-alert orb-console-image-warning">
      <TriangleAlert size={14} aria-hidden="true" />
      <p id={warningId}>
        <strong>This custom image controls console login.</strong>
        {" Use the image's local credentials or connect over SSH."}
      </p>
    </Alert>}
    <div className="orb-console-toolbar" tabIndex={-1} ref={toolbar}>
      <div className="orb-console-info">
        <span role="status"><StatusBadge variant="success">Connected</StatusBadge></span>
        <span>Serial console{device && <> · {device}</>}{baudRate !== undefined && <> · {baudRate}</>}</span>
        {readOnly && <StatusBadge variant="neutral">Read-only</StatusBadge>}
      </div>
      <div className="orb-console-actions">
        <Button disabled={readOnly || !onSendCtrlAltDel} onClick={() => onSendCtrlAltDel?.(scope)}>
          Send Ctrl+Alt+Del
        </Button>
        <Button disabled={!onCopy || !output} onClick={() => onCopy?.(scope, output)}>
          <Copy size={14} aria-hidden="true" /> Copy
        </Button>
        <Button disabled={!onFullScreen} onClick={() => { if (panel.current) onFullScreen?.(scope, panel.current); }}>
          <ScreenIcon size={14} aria-hidden="true" /> {fullScreen ? "Exit full screen" : "Full screen"}
        </Button>
      </div>
    </div>
    <pre className="orb-console-output" role="region" aria-label="Serial console output"
      aria-describedby={customImage ? `${warningId} ${helpId}` : helpId}
      tabIndex={0} onKeyDown={inputEnabled ? handleKey : undefined}>{output}</pre>
    <p id={helpId} className="orb-console-help">
      {consoleAutologin === true
        ? "This managed image is configured for automatic serial login."
        : customImage
          ? <span>Boot messages remain visible even if the image has no local login configured.</span>
          : "The image’s console login policy is unknown."}
      {customImage && inputEnabled && <br />}
      {inputEnabled && <> Press <kbd>Ctrl</kbd> <kbd>]</kbd> to release the keyboard.</>}
    </p>
  </section>;
}
