// Renders the owner’s pending or observed image download.
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { Button } from "../../../components/ui/button";
import type { Operation, OperationStep } from "../../../data/contract";
import "./image-details.css";
import "./download-progress.css";

export type DownloadProgressState =
  | { kind: "pending" }
  | { kind: "unavailable"; message: string }
  | { kind: "observed"; operation: Operation; copied?: { bytes: number; totalBytes: number } };

type DownloadProgressProps = {
  title: string;
  destination?: string;
  source?: string;
  state: DownloadProgressState;
  onClose: () => void;
  onViewOperation?: (id: Operation["id"]) => void;
};

const headings: Record<Operation["state"], string> = {
  queued: "Download queued",
  running: "Download in progress",
  succeeded: "Download complete",
  failed: "Download failed",
  cancelled: "Download cancelled",
};

const stepLabels: Record<OperationStep["state"], string> = {
  pending: "Waiting", running: "Running", done: "Done", failed: "Failed", skipped: "Skipped",
};

const formatMiB = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const mib = (bytes: number) => formatMiB.format(bytes / 1048576);

export function DownloadProgress({
  title, destination, source, state, onClose, onViewOperation,
}: DownloadProgressProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    close.current?.focus();
    return () => element?.close();
  }, []);

  useLayoutEffect(() => {
    if (state.kind === "unavailable") close.current?.focus();
  }, [state.kind]);

  const operation = state.kind === "observed" ? state.operation : undefined;
  const copied = state.kind === "observed" ? state.copied : undefined;
  const active = operation?.state === "running" || operation?.state === "queued";
  const percent = operation?.progress_pct;
  const steps = operation?.steps.toSorted((a, b) => a.seq - b.seq);
  const error = operation?.error;
  const subtitle = operation ? headings[operation.state]
    : state.kind === "pending" ? "Requesting download" : "Download unavailable";
  const progressLabel = operation?.state === "running" && percent != null
    ? `${copied ? "Copying" : "Progress"} ${percent}%` : subtitle;

  return <dialog ref={dialog} className="image-details download-progress"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-status`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="image-details-header">
      <div>
        <h2 id={`${id}-title`}>{title}</h2>
        <p id={`${id}-status`} role="status">{subtitle}</p>
      </div>
      <Button className="image-details-dismiss" aria-label="Dismiss download progress"
        title="Dismiss download progress" onClick={onClose}>×</Button>
    </header>
    <div className="image-details-body">
      {state.kind === "unavailable" ? <Alert tone="error">{state.message}</Alert> : <>
        <dl>
          <dt>Destination</dt><dd>{destination ?? "Unavailable"}</dd>
          <dt>Source</dt><dd>{source ?? "Unavailable"}</dd>
        </dl>
        {(active || state.kind === "pending") && <div className="download-progress-meter">
          <div>
            <strong>{progressLabel}</strong>
            {copied && <span>{mib(copied.bytes)} of {mib(copied.totalBytes)} MiB</span>}
          </div>
          <progress max={100} value={percent ?? undefined} aria-label="Download progress" />
        </div>}
        {!!steps?.length && <section aria-labelledby={`${id}-steps`}>
          <h3 id={`${id}-steps`}>Operation steps</h3>
          <ol>
            {steps.map(step => <li key={step.seq} data-state={step.state}
              aria-current={step.state === "running" ? "step" : undefined}>
              <span className="download-progress-step-number" aria-hidden="true">{step.seq}</span>
              <div className="download-progress-step">
                <span>{step.name}</span><span>{stepLabels[step.state]}</span>
                {step.error && <small>{step.error}</small>}
              </div>
            </li>)}
          </ol>
        </section>}
        {(operation?.state === "failed" || operation?.state === "cancelled") && <Alert tone="error">
          {error?.detail || error?.title || subtitle}
          {error?.request_id && <p>Request ID <code>{error.request_id}</code></p>}
        </Alert>}
        {active && <aside className="image-details-note">
          <strong>You can close this panel</strong>
          <p>The download continues in the background. Follow it from Images or Operations.</p>
        </aside>}
        {operation && <p className="download-progress-id">Operation ID <code>{operation.id}</code></p>}
      </>}
    </div>
    <footer className="image-details-footer">
      <Button ref={close} onClick={onClose}>Close</Button>
      {operation && <Button variant="primary" aria-disabled={!onViewOperation}
        onClick={() => onViewOperation?.(operation.id)}>View operation</Button>}
    </footer>
  </dialog>;
}
