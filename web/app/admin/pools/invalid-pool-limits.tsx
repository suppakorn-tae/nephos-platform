// A47 shows the reviewed draft and the last saved thresholds.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { Button } from "../../../components/ui/button.tsx";
import type { PoolLimitsFailure } from "./use-pool-limits";
import "../users/_edit-user/edit-user.css";
import "./pool-limits.css";
import "./invalid-pool-limits.css";

type Props = {
  failure: PoolLimitsFailure;
  warning?: number;
  block?: number;
  savedWarning?: number;
  savedBlock?: number;
  requestId?: string;
  onClose: () => void;
  onEdit?: () => void;
};

const titles = {
  order: "Limits are out of order",
  threshold: "Thresholds were rejected",
  conflict: "Pool limits could not be saved",
  permission: "Pool limits access refused",
};

function percentage(value?: number) {
  return value === undefined ? "Unknown" : `${value}%`;
}

function ThresholdBar({ label, value, tone }: { label: string; value: number; tone: "warning" | "error" }) {
  return <div className="invalid-pool-threshold" data-tone={tone}>
    <div className="pool-limits-capacity-label"><strong>{label}</strong><span>{percentage(value)}</span></div>
    <div className="pool-limits-track" aria-hidden="true"><span style={{ width: percentage(value) }} /></div>
  </div>;
}

export function InvalidPoolLimits({ failure, warning, block, savedWarning, savedBlock, requestId, onClose, onEdit }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => element?.close();
  }, []);

  const allowed = failure.kind !== "permission";
  const comparison = block === warning ? "The block and warning levels coincide"
    : failure.kind === "order" ? "The block would occur before the warning" : "Draft thresholds";
  return <ModalDialog ref={dialog} className="edit-user-drawer pool-limits invalid-pool-limits"
    aria-labelledby="invalid-pool-limits-title" onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id="invalid-pool-limits-title" ref={heading} tabIndex={-1}>Invalid pool limits</h2>
        <p>Storage thresholds</p>
      </div>
      <Button aria-label="Close invalid pool limits" title="Close" onClick={onClose}>×</Button>
    </header>
    <div className="edit-user-body invalid-pool-body">
      {allowed && <dl className="pool-limits-summary">
        <div><dt>Warning</dt><dd><strong>{percentage(warning)}</strong></dd></div>
        <div><dt>Block</dt><dd>{percentage(block)}</dd></div>
        <div><dt>Current limits</dt><dd>{percentage(savedWarning)} and {percentage(savedBlock)}</dd></div>
      </dl>}
      <Alert tone="error">
        <h3><span aria-hidden="true">⚠</span>{titles[failure.kind]}</h3>
        {failure.kind === "order" && <p>Warning must be below block. Disk overcommit must be at least 1×. Existing limits still apply.</p>}
        {failure.kind === "threshold" && <p>{failure.detail} Existing limits still apply.</p>}
        {failure.kind === "conflict" && <p>{failure.detail || "Refresh current limits and capacity before saving again."} Your draft is preserved.</p>}
        {failure.kind === "permission" && <p>Administrator access is required to save pool limits.</p>}
        {requestId && <p>Request ID {requestId}</p>}
      </Alert>
      {allowed && warning !== undefined && block !== undefined && <section aria-label={comparison}>
        <h3>{comparison}</h3>
        <ThresholdBar label="Block new disks" value={block} tone="error" />
        <ThresholdBar label="Warn" value={warning} tone="warning" />
      </section>}
    </div>
    <footer className="edit-user-footer">
      <Button onClick={onClose}>Close</Button>
      {allowed && onEdit && <Button variant="primary" onClick={onEdit}>
        {failure.kind === "conflict" ? "Refresh current limits" : "Edit pool limits"}
      </Button>}
    </footer>
  </ModalDialog>;
}
