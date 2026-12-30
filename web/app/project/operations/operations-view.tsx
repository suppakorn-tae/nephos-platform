// Renders the project operations drawer, selected record and completion summary.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state.tsx";
import { FormField } from "../../../components/forms/form-field.tsx";
import { Button } from "../../../components/ui/button.tsx";
import { StatusBadge } from "../../../components/ui/status-badge.tsx";
import type { Operation, OperationStep } from "../../../data/contract";
import type { OperationsFailure, useOperations } from "./use-operations";
import "./operations.css";

const states = {
  queued: { label: "Queued", variant: "neutral" },
  running: { label: "Running", variant: "info" },
  succeeded: { label: "Succeeded", variant: "success" },
  failed: { label: "Failed", variant: "error" },
  cancelled: { label: "Cancelled", variant: "neutral" },
} as const;

const stepStates: Record<OperationStep["state"], string> = {
  pending: "Pending", running: "Running", done: "Done", failed: "Failed", skipped: "Skipped",
};

const utcDate = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

function operationName(operation: Operation, target?: string) {
  const [resource, ...verb] = operation.kind.split(".");
  const action = verb.join(" ").replaceAll("_", " ");
  const label = [action, target ?? resource.replaceAll("_", " ")].filter(Boolean).join(" ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function targetName(operation: Operation) {
  return operation.target.name || operation.target.id;
}

function completedSteps(steps: Operation["steps"]) {
  return steps.filter(step => step.state === "done").length;
}

function stepSummary(steps: Operation["steps"]) {
  const current = steps.find(step => step.state === "failed") ?? steps.find(step => step.state === "running");
  if (current) return current.name;
  if (!steps.length) return "No steps recorded";
  return `${completedSteps(steps)} of ${steps.length} ${steps.length === 1 ? "step" : "steps"} complete`;
}

function OperationState({ operation }: { operation: Operation }) {
  const state = states[operation.state];
  const reason = operation.error?.detail || operation.error?.title
    || operation.steps.find(step => step.state === "failed")?.error;
  return <div className="operation-state">
    <div className="operation-status">
      <StatusBadge variant={state.variant}>{state.label}</StatusBadge>
      {operation.progress_pct != null && <span>{operation.progress_pct}%</span>}
    </div>
    <p>{stepSummary(operation.steps)}</p>
    {operation.state === "failed" && <p className="operation-reason">{reason || "Failure reason unavailable."}</p>}
  </div>;
}

function ReadError({ failure, retry }: { failure: OperationsFailure; retry?: () => void }) {
  return <ErrorState {...failure} action={retry && <Button onClick={retry}>Retry</Button>} />;
}

function OperationSteps({ steps, timeline = false }: { steps: Operation["steps"]; timeline?: boolean }) {
  if (!steps.length) return <EmptyState message="No steps recorded for this operation." />;
  return <ol className={timeline ? "operation-steps operation-timeline" : "operation-steps"}
    role={timeline ? "list" : undefined}>
    {[...steps].sort((a, b) => a.seq - b.seq).map(step => <li key={step.seq} data-state={step.state}>
      {timeline && <span className="operation-step-number">{step.seq}</span>}
      {timeline ? <span>{step.name}</span> : <><strong>{step.name}</strong>{" "}</>}
      <span className="operation-step-state">{!timeline && "· "}{stepStates[step.state]}</span>
      {step.error && <p className="operation-reason">{step.error}</p>}
    </li>)}
  </ol>;
}

export function OperationRecord({ operation }: { operation: Operation }) {
  return <>
    <h3 className="operation-name">{operationName(operation)} · {targetName(operation)}</h3>
    <OperationState operation={operation} />
    <dl className="operation-metadata">
      <div><dt>Operation ID</dt><dd><code>{operation.id}</code></dd></div>
      <div><dt>Started by</dt><dd>{operation.created_by.name}</dd></div>
      <div><dt>Created</dt><dd><time dateTime={operation.created_at}>{utcDate.format(new Date(operation.created_at))} UTC</time></dd></div>
      {operation.error?.request_id && <div><dt>Request ID</dt><dd><code>{operation.error.request_id}</code></dd></div>}
    </dl>
    <h3>Steps</h3>
    <OperationSteps steps={operation.steps} />
  </>;
}

function OperationCompletion({ operation }: { operation: Operation }) {
  const target = targetName(operation);
  const state = states[operation.state];
  return <>
    <dl className="operation-summary">
      <div><dt>Target</dt><dd><strong>{operationName(operation, target)}</strong></dd></div>
      <div><dt>Status</dt><dd><StatusBadge variant={state.variant}>{state.label}</StatusBadge></dd></div>
      <div><dt>Steps completed</dt><dd>{completedSteps(operation.steps)} of {operation.steps.length}</dd></div>
      <div><dt>Operation ID</dt><dd><code>{operation.id}</code></dd></div>
    </dl>
    <h3>Operation steps</h3>
    <OperationSteps steps={operation.steps} timeline />
    <div className="operation-finished" role="status">
      <strong><span aria-hidden="true">✓</span>Finished</strong>
      <p>{operation.kind === "orb.create" ? `${target} was created successfully.`
        : `${operationName(operation)} for ${target} completed successfully.`}</p>
    </div>
  </>;
}

export function OperationsView({
  projectName, hasProject, list, loadingMore, moreFailure, detail, canCancel, cancelPending,
  cancelFailure, cancelRefused, stateFilter, onStateFilter, onDismissRefusal, onRetryList, onMore, onOpen, onBack, onCancelOperation, onClose,
}: ReturnType<typeof useOperations> & {
  projectName?: string;
  hasProject: boolean;
  onClose: () => void;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const refusalClose = useRef<HTMLButtonElement>(null);
  const viewOperation = useRef<HTMLButtonElement>(null);
  const clearFilter = useRef<HTMLButtonElement>(null);
  const openerId = useRef<string | null>(null);
  const [reviewCancel, setReviewCancel] = useState(false);
  const [refusalDismissed, setRefusalDismissed] = useState(false);
  const selectedId = detail?.id;
  const operation = detail?.read.kind === "ready" ? detail.read.value : undefined;
  const filteredEmpty = !!stateFilter && list.kind === "ready" && list.value.items.length === 0 && !detail;
  const canCancelOperation = canCancel && operation?.state === "queued";
  const completedOperation = operation?.state === "succeeded"
    && !cancelPending && !cancelRefused && !cancelFailure && !refusalDismissed ? operation : undefined;

  useLayoutEffect(() => {
    const drawer = dialog.current!;
    drawer.showModal();
    close.current?.focus();
    return () => drawer.close();
  }, []);

  useLayoutEffect(() => {
    if (selectedId) back.current?.focus();
    else if (openerId.current) document.getElementById(openerId.current)?.focus();
  }, [selectedId]);

  useLayoutEffect(() => {
    if (completedOperation && document.activeElement === document.body) viewOperation.current?.focus();
  }, [completedOperation]);

  useLayoutEffect(() => {
    if (reviewCancel) keep.current?.focus();
  }, [reviewCancel]);

  useLayoutEffect(() => {
    if (operation?.state === "cancelled") back.current?.focus();
  }, [operation?.state]);

  useLayoutEffect(() => {
    if (cancelRefused) refusalClose.current?.focus();
  }, [cancelRefused]);

  useLayoutEffect(() => {
    if (filteredEmpty) clearFilter.current?.focus();
  }, [filteredEmpty]);

  function dismissRefusal() {
    setRefusalDismissed(true);
    onDismissRefusal();
    setReviewCancel(false);
    requestAnimationFrame(() => back.current?.focus());
  }

  function keepOperation() {
    setReviewCancel(false);
    requestAnimationFrame(() => cancel.current?.focus());
  }

  function closeDrawer() {
    if (!cancelPending) onClose();
  }

  return <ModalDialog ref={dialog} className="operations-drawer" aria-labelledby={titleId}
    onCancel={event => {
      event.preventDefault();
      if (cancelPending) return;
      if (cancelRefused) dismissRefusal();
      else if (reviewCancel && canCancelOperation) keepOperation();
      else closeDrawer();
    }}>
    {cancelRefused && operation ? <div className="operations-layout">
      <header className="operations-header">
        <div><h2 id={titleId}>Cancellation refused</h2><p>{operationName(operation)} · {targetName(operation)}</p></div>
        <Button ref={refusalClose} className="operations-close" aria-label="Close refusal" onClick={dismissRefusal}><span aria-hidden="true">×</span></Button>
      </header>
      <div className="operations-body">
        <dl className="operation-refusal-metadata">
          <div><dt>Target</dt><dd><strong>{targetName(operation)}</strong></dd></div>
          <div><dt>Operation</dt><dd>{operationName(operation)}</dd></div>
          <div><dt>Current state</dt><dd>{states[operation.state].label}</dd></div>
        </dl>
        <div className="operation-refusal-message" role="alert">
          <strong>Job already running</strong>
          <p>The job started before the cancellation arrived. Follow its progress in Operations.</p>
        </div>
      </div>
      <footer className="operations-footer">
        <Button onClick={dismissRefusal}>Close</Button>
        <Button variant="primary" onClick={() => { setReviewCancel(false); onBack(); }}>Back to operations</Button>
      </footer>
    </div> : <div className="operations-layout">
      <header className="operations-header">
        <div>
          <h2 id={titleId}>{completedOperation ? "Operation complete" : "Project operations"}</h2>
          {completedOperation ? <p>Operation summary</p> : projectName && <p>Project {projectName}</p>}
        </div>
        <Button ref={close} className="operations-close"
          aria-label={completedOperation ? "Close operation summary" : "Close project operations"}
          aria-disabled={cancelPending} onClick={closeDrawer}><span aria-hidden="true">×</span></Button>
      </header>
      <div className="operations-body">
        {!hasProject ? <EmptyState message="Select a project to view its operations." />
          : completedOperation ? <OperationCompletion operation={completedOperation} /> : detail ? <>
            <Button ref={back} aria-disabled={cancelPending} onClick={() => {
              setReviewCancel(false);
              onBack();
            }}>Back to operations</Button>
            {detail.read.kind === "loading" && <Skeleton label="Loading operation…" />}
            {detail.read.kind === "failed" &&
              <ReadError failure={detail.read.failure} retry={() => onOpen(detail.id)} />}
            {operation && <OperationRecord operation={operation} />}
            {cancelFailure && <ReadError failure={cancelFailure} />}
            {operation?.state === "cancelled" && <p className="visually-hidden" role="status">Operation cancelled.</p>}
            {canCancelOperation && (reviewCancel
              ? <div className="operation-review">
                <p>Cancel the queued operation for <strong>{targetName(operation)}</strong>?</p>
                <div>
                  <Button ref={keep} aria-disabled={cancelPending} onClick={keepOperation}>Keep operation</Button>
                  <Button variant="destructive" pending={cancelPending} pendingLabel="Cancelling…"
                    onClick={onCancelOperation}>Cancel operation</Button>
                </div>
              </div>
              : <Button ref={cancel} onClick={() => setReviewCancel(true)}>Cancel</Button>)}
          </> : <>
            <div className="operations-filter">
              <FormField id={titleId + "-state"} label="State filter">
                {control => <Select {...control} value={stateFilter}
                  onValueChange={next => onStateFilter(next as Operation["state"] | "")}>
                  <SelectItem value="">All states</SelectItem>
                  {Object.entries(states).map(([value, state]) => <SelectItem key={value} value={value}>{state.label}</SelectItem>)}
                </Select>}
              </FormField>
              {filteredEmpty && <Button ref={clearFilter} variant="primary" onClick={() => onStateFilter("")}>Clear filter</Button>}
            </div>
            {stateFilter && list.kind === "ready" && <p className="operations-count">Matching jobs <strong>{list.value.total_size}</strong></p>}
            {list.kind === "loading" && <Skeleton label="Loading project operations…" />}
            {list.kind === "failed" && <ReadError failure={list.failure} retry={onRetryList} />}
            {list.kind === "ready" && <>
              {list.value.items.length ? <>
                <ul className="operation-list" aria-label="Operations">
                  {list.value.items.map(row => <li key={row.id}>
                    <Button id={titleId + "-" + row.id} className="operation-link" onClick={event => {
                      openerId.current = event.currentTarget.id;
                      setRefusalDismissed(false);
                      onOpen(row.id);
                    }}>
                      {operationName(row)} · {targetName(row)}
                    </Button>
                    <OperationState operation={row} />
                  </li>)}
                </ul>
                <div className="operations-next">
                  <h3>Next step</h3>
                  <p>Open an operation to see each step. {canCancel
                    ? "Only queued operations can be cancelled."
                    : "Cancellation is available to project owners when writes are enabled."}</p>
                </div>
              </> : stateFilter ? <div className="operations-empty" role="status">
                <h3>No active operations</h3>
                <h3>Operation history</h3>
                <p>Clear the state filter to review completed and failed operations.</p>
              </div> : <EmptyState message="No operations for this project." />}
              {onMore && <Button onClick={onMore} pending={loadingMore} pendingLabel="Loading…">
                {moreFailure ? "Retry loading more" : "Load more"}
              </Button>}
              {moreFailure && <ReadError failure={moreFailure} />}
            </>}
          </>}
      </div>
      <footer className="operations-footer">
        <Button aria-disabled={cancelPending} onClick={closeDrawer}>Close</Button>
        {completedOperation && <Button ref={viewOperation} variant="primary" onClick={onBack}>View operation</Button>}
      </footer>
    </div>}
  </ModalDialog>;
}
