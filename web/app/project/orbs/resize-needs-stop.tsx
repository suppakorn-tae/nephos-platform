// Renders C42 after the owner observes resizeOrb's 422 RESIZE_NEEDS_STOP.
"use client";

import { TriangleAlert, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type RefObject } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import type { GetOrbDetails } from "./orb-details";
import type { OrbResizeRequest } from "./orb-resize";
import "../operations/operations.css";
import "./resize-needs-stop.css";

type Capacity = Extract<OrbResizeRequest["body"]["size"], { millivcpu: number }>;
type Target = OrbResizeRequest["target"];

export type ResizeNeedsStopProps = {
  orb: Pick<GetOrbDetails, "id" | "project_id" | "name"> & Capacity;
  // The owner resolves a size_id to the capacity selected in C26.
  requested: Capacity;
  returnFocus: RefObject<HTMLElement | null>;
  onClose: () => void;
  /** Omit when the owner cannot open the scoped Orb Details view. */
  onOpenOrbDetails?: (target: Target) => void;
};

function formatCapacity({ millivcpu, ram_mib }: Capacity) {
  const ram = ram_mib % 1024 === 0 ? `${ram_mib / 1024} GiB` : `${ram_mib} MiB`;
  return `${millivcpu / 1000} vCPU · ${ram}`;
}

export function ResizeNeedsStop({ orb, requested, returnFocus, onClose, onOpenOrbDetails }: ResizeNeedsStopProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = returnFocus.current;
    element?.showModal();
    heading.current?.focus();
    return () => {
      element?.close();
      opener?.focus();
    };
  }, [returnFocus]);

  function dismiss() {
    dialog.current?.close();
    onClose();
  }

  return <ModalDialog ref={dialog} className="operations-drawer resize-needs-stop"
    aria-labelledby={id} aria-describedby={`${id}-orb`}
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <div className="operations-layout">
      <header className="operations-header">
        <div>
          <h2 id={id} ref={heading} tabIndex={-1}>Resize needs a stop</h2>
          <p id={`${id}-orb`}>{orb.name}</p>
        </div>
        <Button className="operations-close" aria-label="Close resize needs a stop" title="Close" onClick={dismiss}>
          <X size={14} aria-hidden="true" />
        </Button>
      </header>
      <div className="operations-body" role="region" aria-label="Blocked resize details" tabIndex={0}>
        <dl className="operation-refusal-metadata">
          <div><dt>Current</dt><dd><strong>{formatCapacity(orb)}</strong></dd></div>
          <div><dt>Requested</dt><dd>{formatCapacity(requested)}</dd></div>
          <div><dt>Power</dt><dd>Running</dd></div>
        </dl>
        <Alert tone="error" className="operation-refusal-message resize-stop-notice">
          <strong><TriangleAlert size={14} aria-hidden="true" />Orb is running</strong>
          <p>Stop {orb.name} from Orb details before reducing CPU or memory. The current size remains in effect.</p>
        </Alert>
      </div>
      <footer className="operations-footer">
        <Button onClick={dismiss}>Close</Button>
        <Button variant="primary" aria-disabled={!onOpenOrbDetails}
          onClick={() => onOpenOrbDetails?.({ project: orb.project_id, orb: orb.id })}>Open Orb details</Button>
      </footer>
    </div>
  </ModalDialog>;
}
