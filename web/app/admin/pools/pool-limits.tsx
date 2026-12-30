// A46 renders the pool limits draft and its logical capacity preview inside the dashboard drawer.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { useEffect, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { FormField } from "../../../components/forms/form-field.tsx";
import { Button } from "../../../components/ui/button.tsx";
import type { StoragePool } from "../../../data/contract";
import type { Draft, Field } from "./use-pool-limits";
import "../users/_edit-user/edit-user.css";
import "./pool-limits.css";

const labels: Record<Field, string> = {
  warn_pct: "Warn at (%)", block_pct: "Block new disks at (%)", disk_overcommit: "Disk overcommit (×)",
};
const fields = Object.keys(labels) as Field[];
const gib = 1024 ** 3;
const tib = 1024 * gib;
const differenceUnits = [[tib, "TiB"], [gib, "GiB"], [1024 ** 2, "MiB"], [1024, "KiB"]] as const;
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });

type Props = {
  pool: StoragePool;
  draft: Draft;
  defaults?: Record<Field, number | undefined>;
  ratio?: number;
  messages: Partial<Record<Field, string[]>>;
  loading: boolean;
  pending: boolean;
  canSave: boolean;
  review?: boolean;
  notice?: string;
  requestId?: string;
  onEdit: (field: Field, value: string) => void;
  onSubmit: () => void;
  onClose: () => void;
  onRetryDefaults?: () => void;
  onRefresh?: () => void;
  onReviewInvalid?: () => void;
};

function formatDifference(bytes: number, divisor: number) {
  for (const [size, unit] of differenceUnits) {
    if (size > divisor) continue;
    const value = number.format(bytes / size);
    if (bytes === 0 || value !== "0") return `${value} ${unit}`;
  }
  return `${number.format(bytes)} B`;
}

function CapacityPreview({ pool, ratio }: { pool: StoragePool; ratio?: number }) {
  const limit = ratio !== undefined && pool.size_bytes > 0 ? Math.floor(pool.size_bytes * ratio / gib) * gib : undefined;
  if (limit === undefined || !Number.isFinite(limit)) return <p>Proposed logical limit unavailable.</p>;

  const promised = pool.promised_bytes;
  const divisor = limit >= tib ? tib : gib;
  const unit = divisor === tib ? "TiB" : "GiB";
  const value = (bytes: number) => number.format(bytes / divisor);
  const amount = (bytes: number) => `${value(bytes)} ${unit}`;
  const remaining = promised === undefined ? undefined : limit - promised;
  return <>
    <p>New limit: {amount(limit)} ({amount(pool.size_bytes)} × {ratio}).{" "}
      Already promised: {promised === undefined ? "Unknown" : `${amount(promised)}.`}</p>
    {promised !== undefined && remaining !== undefined && <div className="pool-limits-capacity">
      <div className="pool-limits-capacity-label">
        <strong>Already promised</strong><span>{value(promised)} of {amount(limit)}</span>
      </div>
      <div className="pool-limits-track" aria-hidden="true" data-over={remaining < 0}>
        <span style={{ width: percent.format(limit > 0 ? Math.min(1, promised / limit) : Number(promised > 0)) }} />
      </div>
      <p>{remaining < 0
        ? `${formatDifference(-remaining, divisor)} over the proposed limit`
        : `${formatDifference(remaining, divisor)} left under the proposed limit`}</p>
    </div>}
  </>;
}

export function PoolLimits({
  pool, draft, defaults, ratio, messages, loading, pending, canSave, review, notice, requestId,
  onEdit, onSubmit, onClose, onRetryDefaults, onRefresh, onReviewInvalid,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const firstField = useRef<HTMLInputElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    firstField.current?.focus();
    return () => element?.close();
  }, []);

  useEffect(() => {
    if (notice && !pending) feedback.current?.focus();
  }, [notice, pending]);

  function field(name: Field) {
    const inherited = defaults?.[name];
    const ratio = name === "disk_overcommit";
    const minimum = ratio ? "Minimum 1×." : undefined;
    const inheritance = inherited === undefined ? undefined
      : `Clear to use the cluster default of ${inherited}${ratio ? "×" : "%"}.`;
    const hint = [minimum, inheritance].filter(Boolean).join(" ");
    return <FormField id={`pool-limits-${name}`} label={labels[name]} hint={hint} messages={messages[name]}>
      {control => <Input {...control} ref={name === "warn_pct" ? firstField : undefined}
        inputMode={ratio ? "decimal" : "numeric"} value={draft[name]}
        placeholder={inherited === undefined ? undefined : String(inherited)}
        readOnly={pending} onChange={event => onEdit(name, event.target.value)} />}
    </FormField>;
  }

  const usage = pool.state === "unknown" ? undefined
    : pool.usage ?? (pool.size_bytes > 0 ? pool.used_bytes / pool.size_bytes : undefined);
  return <ModalDialog ref={dialog} className="edit-user-drawer pool-limits" aria-labelledby="pool-limits-title"
    onCancel={event => { event.preventDefault(); if (!pending) onClose(); }}>
    <header className="edit-user-header">
      <div><h2 id="pool-limits-title">Pool limits</h2><p>Administration / Save limits</p></div>
      <Button aria-label="Close pool limits" aria-disabled={pending} onClick={onClose}>×</Button>
    </header>
    <form className="edit-user-form" onSubmit={event => {
      event.preventDefault();
      if (canSave && !pending) onSubmit();
    }}>
      <div className="edit-user-body pool-limits-body">
        <dl className="pool-limits-summary"><dt>Pool</dt><dd>{pool.name} · {pool.node.name}</dd></dl>
        {loading && <p role="status">Loading pool defaults…</p>}
        {notice && <div ref={feedback} tabIndex={-1}>
          <Alert tone={review || (onRefresh && pending) ? "warning" : "error"} action={onRetryDefaults
            ? <Button onClick={() => { firstField.current?.focus(); onRetryDefaults(); }}>Retry loading defaults</Button>
            : onRefresh && <Button onClick={onRefresh} pending={pending} pendingLabel="Refreshing…">Refresh current limits</Button>}>
            <p>{notice}</p>
            {requestId && <p>Request ID {requestId}</p>}
            {review && !pending && <dl className="pool-limits-summary">
              {fields.map(name => {
                const current = pool[name] ?? defaults?.[name];
                return <div key={name}><dt>{labels[name]}</dt>
                  <dd>{current === undefined ? "Unknown" : current}{pool[name] == null && current !== undefined && " (inherited)"}</dd></div>;
              })}
            </dl>}
          </Alert>
        </div>}
        {field("warn_pct")}
        {field("block_pct")}
        {onReviewInvalid && <Button onClick={onReviewInvalid}>Review invalid limits</Button>}
        <dl className="pool-limits-summary"><dt>Current use</dt><dd>{usage === undefined ? "Unknown" : percent.format(usage)}</dd></dl>
        <p>The warning level must be lower than the block level. Existing workloads continue running.</p>
        <div className="pool-limits-ratio">
          {field("disk_overcommit")}
          <CapacityPreview pool={pool} ratio={ratio} />
        </div>
      </div>
      <footer className="edit-user-footer">
        <Button aria-disabled={pending} onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" aria-disabled={!canSave || pending}
          pending={pending && !onRefresh} pendingLabel="Saving…">Save limits</Button>
      </footer>
    </form>
  </ModalDialog>;
}
