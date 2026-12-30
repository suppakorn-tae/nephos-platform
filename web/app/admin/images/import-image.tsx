// Renders URL import and A36 validation from the owner's draft and observations.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { Button } from "../../../components/ui/button";
import type { Operation } from "../../../data/contract";
import { formatSpace, type EnableDestinations } from "./enable-image";
import { automaticDestination, destinationValue, resolveDestination } from "./enable-image-storage";
import "../users/_edit-user/edit-user.css";
import "./upload-image.css";
import "./import-image.css";

const fields = ["source_url", "name", "family", "version", "default_user"] as const;
type Field = typeof fields[number];
export type ImportDraft = Record<Field, string> & { destination: string };
export type ImportFieldErrors = Partial<Record<Field, string[]>>;
export type ImportImageProps = {
  draft: ImportDraft;
  destinations: EnableDestinations;
  permitted: boolean;
  pending: boolean;
  valid: boolean;
  operationId?: string;
  operation?: Operation;
  error?: string;
  fieldErrors?: ImportFieldErrors;
  recovery?: { kind: "submission" | "review"; retry: () => void } | { kind: "expired"; clear: () => void };
  onDraftChange: (draft: ImportDraft) => void;
  onImport: () => void;
  onReview?: () => void;
  onClose: () => void;
};

export function ImportImage({
  draft, destinations, permitted, pending, valid, operationId, operation, error, fieldErrors, recovery,
  onDraftChange, onImport, onReview, onClose,
}: ImportImageProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const source = useRef<HTMLInputElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  const review = useRef<HTMLButtonElement>(null);
  const previousFieldErrors = useRef<ImportFieldErrors>(undefined);
  const items = destinations.kind === "ready" ? destinations.result.items : [];
  const automatic = automaticDestination(items);
  const selected = resolveDestination(items, draft.destination);
  const canClose = !pending || !!operationId;
  const locked = !permitted || pending || !!operationId || !!recovery;
  const progress = operation?.progress_pct ?? undefined;
  const failedField = fields.find(field => fieldErrors?.[field]?.length);
  const canImport = !locked && valid && !failedField;

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    (source.current?.matches(":enabled") ? source.current : close.current)?.focus();
    return () => element?.close();
  }, []);

  useEffect(() => {
    const newlyRejected = fields.find(field => fieldErrors?.[field]?.length &&
      fieldErrors[field] !== previousFieldErrors.current?.[field]);
    // Owners retain the messages for untouched fields while a user edits the draft.
    if (!pending) previousFieldErrors.current = fieldErrors;
    if (!permitted) close.current?.focus();
    else if (pending) return;
    else if (newlyRejected) dialog.current?.querySelector<HTMLInputElement>(`input[name="${newlyRejected}"]`)?.focus();
    else if (error) feedback.current?.focus();
    else if (onReview) review.current?.focus();
    else if (recovery) (retry.current ?? close.current)?.focus();
    else if (!locked && document.activeElement === document.body) source.current?.focus();
  }, [error, fieldErrors, locked, onReview, pending, permitted, recovery?.kind]);

  let storageHint = automatic ? "Choose an available destination." : "No image destinations are available.";
  if (selected?.location === "nas") {
    storageHint = `Shared image library · ${formatSpace(selected.free_bytes)}`;
  } else if (selected) {
    const noNas = items.some(item => item.location === "nas") ? "" : "No NAS configured. ";
    const space = formatSpace(selected.free_bytes);
    storageHint = selected.free_bytes == null ? `${noNas}${selected.node?.name} · ${space}`
      : `${noNas}${selected.node?.name} has ${space}.`;
  }

  function field(name: Field, label: string, hint?: string) {
    const messages = fieldErrors?.[name];
    return <FormField id={`${id}-${name}`} label={label} hint={messages?.length ? undefined : hint} messages={messages}>
      {control => <Input {...control} ref={name === "source_url" ? source : undefined}
        name={name} type={name === "source_url" ? "url" : "text"}
        required={name === "source_url" || name === "name"} value={draft[name]}
        onChange={event => onDraftChange({ ...draft, [name]: event.target.value })} />}
    </FormField>;
  }

  return <ModalDialog ref={dialog} className="edit-user-drawer upload-image-drawer import-image-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`} onCancel={event => {
      event.preventDefault();
      if (canClose) onClose();
    }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`}>Import from URL</h2>
        <p id={`${id}-description`}>Add a custom cloud image to the cluster.</p>
      </div>
      <Button ref={close} aria-label="Close" aria-disabled={!canClose} onClick={onClose}>×</Button>
    </header>
    <form className="edit-user-form" onSubmit={event => {
      event.preventDefault();
      if (canImport) onImport();
    }}>
      <div className="edit-user-body upload-image-body">
        {!permitted && <Alert tone="warning">Only administrators can import images.</Alert>}
        {error && <div ref={feedback} tabIndex={-1}>
          {pending ? <Alert tone="warning">{error}</Alert> : <ValidationMessage scope="form" messages={[error]} />}
        </div>}
        <fieldset disabled={locked} className="upload-image-fields">
          {field("source_url", "Source URL", "Use a direct URL to the image file.")}
          {field("name", "Image name", "Use a unique name for this image.")}
          <div className="upload-image-version">
            {field("family", "Family")}
            {field("version", "Version")}
          </div>
          {field("default_user", "Default user (optional)", "Used in SSH connection instructions.")}
          <section className="upload-image-storage" aria-labelledby={`${id}-storage`}>
            <h3 id={`${id}-storage`}>Image storage</h3>
            {destinations.kind === "loading" && !operationId && <p role="status">Loading image destinations…</p>}
            {destinations.kind === "error" && <Alert tone="error">{destinations.message}</Alert>}
            {destinations.kind === "ready" && <FormField id={`${id}-destination`} label="Store the original on" hint={storageHint}>
              {control => <Select {...control} value={draft.destination}
                onValueChange={next => onDraftChange({ ...draft, destination: next })}>
                <SelectItem value="" disabled>Choose a destination</SelectItem>
                {automatic && <SelectItem value="auto">Automatic</SelectItem>}
                {items.map(item => {
                  const value = destinationValue(item);
                  if (!value) return null;
                  return <SelectItem key={value} value={value} disabled={!item.available}>
                    {item.location === "nas" ? "Shared image library" : item.node?.name}
                    {!item.available && ` · ${item.reason || "Unavailable"}`}
                  </SelectItem>;
                })}
              </Select>}
            </FormField>}
          </section>
        </fieldset>
        {!recovery && <Alert><strong>Custom image</strong>
          <p>After import, review the image and enable it for new Orbs. Only import files from a source you trust.</p>
        </Alert>}
      </div>
      <footer className="edit-user-footer">
        {permitted && (recovery?.kind === "submission" || recovery?.kind === "expired") &&
          <div className="upload-image-progress" role="status">
            <p>{recovery.kind === "submission"
              ? "The import request is unconfirmed. Retry the original request to check its status."
              : "The import request is unconfirmed and its retry window has expired. Check the Images list for the result before clearing this request."}</p>
          </div>}
        {operationId && permitted && <div className="upload-image-progress" role="status">
          {pending && operation?.state !== "succeeded" && <>
            <Label htmlFor={`${id}-progress`}>Image import progress{progress != null && ` · ${progress}%`}</Label>
            <progress id={`${id}-progress`} max={100} value={progress} />
          </>}
          {operation?.state === "succeeded" && <p>{recovery?.kind === "review" && !pending
            ? "Image imported. Could not load it for review."
            : "Image imported. Review it before enabling it for new Orbs."}</p>}
          <p>Operation ID <code>{operationId}</code></p>
          {operation?.error?.request_id && <p>Request ID <code>{operation.error.request_id}</code></p>}
        </div>}
        <Button aria-disabled={!canClose} onClick={onClose}>{operationId || recovery ? "Close" : "Cancel"}</Button>
        {onReview && <Button ref={review} variant="primary" onClick={onReview}>Review image</Button>}
        {permitted && recovery && recovery.kind !== "expired" && <Button ref={retry} variant="primary" pending={pending}
          pendingLabel={recovery.kind === "submission" ? "Checking import…" : "Loading image…"} onClick={recovery.retry}>
          {recovery.kind === "submission" ? "Retry import request" : "Retry loading image"}
        </Button>}
        {permitted && recovery?.kind === "expired" && <Button variant="primary" aria-disabled={pending}
          onClick={recovery.clear}>Clear expired request</Button>}
        {!onReview && !recovery && <Button type="submit" variant="primary" aria-disabled={!canImport} pending={pending}
          pendingLabel="Importing…">Import</Button>}
      </footer>
    </form>
  </ModalDialog>;
}
