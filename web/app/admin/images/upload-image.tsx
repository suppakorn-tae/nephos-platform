// Renders the A29 draft and hands an explicit upload to the Images owner.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { Button } from "../../../components/ui/button";
import type { ImageCreate, ImageDestinationList, Operation } from "../../../data/contract";
import { formatSpace } from "./enable-image";
import "../users/_edit-user/edit-user.css";
import "./upload-image.css";

const optionalFields = ["family", "version", "default_user"] as const;
type OptionalField = typeof optionalFields[number];
type MetadataField = "name" | OptionalField;
export type UploadDraft = Record<MetadataField, string> & { destination: string; file: File | null };

export type UploadMetadata = Pick<ImageCreate, MetadataField | "location" | "node_id">;

export type UploadImageProps = {
  draft: UploadDraft;
  listImageDestinations:
    | { kind: "loading" }
    | { kind: "error"; message: string }
    | { kind: "ready"; result: ImageDestinationList };
  canCreateImage: boolean;
  canUploadImageFile: boolean;
  pending: boolean;
  metadataLocked?: boolean;
  submitBlocked?: boolean;
  operation?: Pick<Operation, "id" | "progress_pct">;
  error?: string;
  nameErrors?: readonly string[];
  onDraftChange: (draft: UploadDraft) => void;
  onUpload: (metadata: UploadMetadata, file: File) => void;
  onClose: () => void;
};

export function UploadImage({
  draft, listImageDestinations, canCreateImage, canUploadImageFile, pending, error, nameErrors,
  metadataLocked, submitBlocked, operation,
  onDraftChange, onUpload, onClose,
}: UploadImageProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const chooseFile = useRef<HTMLButtonElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const permitted = canCreateImage && canUploadImageFile;
  const operationId = operation?.id;
  const progress = operation?.progress_pct;
  const hasProgress = typeof progress === "number" && progress >= 0 && progress <= 100;
  const showProgress = pending && !submitBlocked;

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    (chooseFile.current?.disabled ? element?.querySelector("button") : chooseFile.current)?.focus();
    return () => element?.close();
  }, []);

  useEffect(() => {
    if (pending) return;
    if (nameErrors?.length) name.current?.focus();
    else if (error) feedback.current?.focus();
  }, [pending, error, nameErrors]);

  const destinations = listImageDestinations.kind === "ready" ? listImageDestinations.result.items : [];
  const availableNodes = destinations.filter(destination =>
    destination.available && destination.location === "node" && destination.node?.id);
  const preferredNode = availableNodes.find(destination => destination.recommended) ?? availableNodes[0];
  const hasNas = destinations.some(destination => destination.location === "nas");
  const choices = destinations.flatMap(destination => {
    const { location, node, available, reason, free_bytes } = destination;
    const value = location === "nas" ? "nas" : node?.id;
    if (!value) return [];
    return [{
      value,
      label: location === "nas" ? "Shared image library" : node?.name || "Node",
      available,
      hint: available ? formatSpace(free_bytes) : reason || "Unavailable",
    }];
  });
  const selected = choices.find(choice => choice.value === draft.destination);
  const automatic = draft.destination === "auto";
  const canSubmit = permitted && !pending && !submitBlocked && draft.file && draft.name.trim() &&
    (metadataLocked || (automatic ? preferredNode : selected?.available));
  const storageHint = automatic && preferredNode
    ? `${hasNas ? "" : "No NAS configured. "}${preferredNode.node?.name}: ${formatSpace(preferredNode.free_bytes)}.`
    : selected?.hint;

  return <ModalDialog ref={dialog} className="edit-user-drawer upload-image-drawer" aria-labelledby={`${id}-title`}
    aria-describedby={`${id}-description`} onCancel={event => {
      event.preventDefault();
      if (!pending) onClose();
    }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`}>Upload image</h2>
        <p id={`${id}-description`}>Add a custom cloud image to the cluster.</p>
      </div>
      <Button aria-label="Close" aria-disabled={pending} onClick={onClose}>×</Button>
    </header>
    <form className="edit-user-form" onSubmit={event => {
      event.preventDefault();
      if (!canSubmit || !draft.file) return;
      const metadata: UploadMetadata = { name: draft.name.trim(), location: draft.destination === "nas" ? "nas" : "node" };
      if (!automatic && selected && metadata.location === "node") metadata.node_id = selected.value;
      for (const field of optionalFields) {
        const value = draft[field].trim();
        if (value) metadata[field] = value;
      }
      onUpload(metadata, draft.file);
    }}>
      <div className="edit-user-body upload-image-body">
        {!permitted && <Alert tone="warning">You don’t have permission to upload an image.</Alert>}
        {error && <div ref={feedback} tabIndex={-1}>
          <ValidationMessage scope="form" messages={[error]} />
        </div>}
        <fieldset disabled={!permitted || pending} className="upload-image-fields">
          <FormField id={`${id}-file`} label="Image file">
            {control => <div className="upload-image-file">
              <div role="status" id={`${id}-file-summary`}>
                <strong>{draft.file?.name ?? "No file selected"}</strong>
                {draft.file && <small>{draft.file.size < 1048576
                  ? `${draft.file.size} bytes`
                  : formatSpace(draft.file.size).replace(" free", "")}</small>}
              </div>
              <Input type="file" ref={fileInput} hidden disabled={!!operationId} onChange={event => {
                const file = event.target.files?.[0];
                if (file) onDraftChange({ ...draft, file });
                event.target.value = "";
              }} />
              <Button id={control.id} ref={chooseFile} disabled={!permitted || pending || !!operationId}
                aria-label="Choose file" aria-describedby={`${id}-file-summary`}
                onClick={() => fileInput.current?.click()}>Choose file</Button>
            </div>}
          </FormField>
          <FormField id={`${id}-name`} label="Image name" hint="Use a unique name for this image." messages={nameErrors}>
            {control => <Input {...control} ref={name} required readOnly={metadataLocked} value={draft.name}
              onChange={event => onDraftChange({ ...draft, name: event.target.value })} />}
          </FormField>
          <div className="upload-image-version">
            <FormField id={`${id}-family`} label="Family">
              {control => <Input {...control} readOnly={metadataLocked} value={draft.family}
                onChange={event => onDraftChange({ ...draft, family: event.target.value })} />}
            </FormField>
            <FormField id={`${id}-version`} label="Version">
              {control => <Input {...control} readOnly={metadataLocked} value={draft.version}
                onChange={event => onDraftChange({ ...draft, version: event.target.value })} />}
            </FormField>
          </div>
          <FormField id={`${id}-user`} label="Default user (optional)" hint="Used in SSH connection instructions.">
            {control => <Input {...control} readOnly={metadataLocked} value={draft.default_user}
              onChange={event => onDraftChange({ ...draft, default_user: event.target.value })} />}
          </FormField>
          <section className="upload-image-storage" aria-labelledby={`${id}-storage`}>
            <h3 id={`${id}-storage`}>Image storage</h3>
            {listImageDestinations.kind === "loading" && <p role="status">Loading image destinations…</p>}
            {listImageDestinations.kind === "error" && <Alert tone="error">{listImageDestinations.message}</Alert>}
            {listImageDestinations.kind === "ready" && <FormField id={`${id}-destination`} label="Store the original on"
              hint={storageHint ?? (choices.some(choice => choice.available) ? undefined : "No image destinations are available.")}>
              {control => <Select {...control} disabled={metadataLocked} value={automatic || selected ? draft.destination : ""}
                onValueChange={next => onDraftChange({ ...draft, destination: next })}>
                <SelectItem value="" disabled>Choose a destination</SelectItem>
                {!!preferredNode && <SelectItem value="auto">Automatic</SelectItem>}
                {automatic && !preferredNode && <SelectItem value="auto" disabled>Automatic (unavailable)</SelectItem>}
                {choices.map(choice => <SelectItem key={choice.value} value={choice.value} disabled={!choice.available}>
                  {choice.label}{!choice.available && ` · ${choice.hint}`}
                </SelectItem>)}
              </Select>}
            </FormField>}
          </section>
        </fieldset>
        <Alert><strong>Custom image</strong>
          <p>After import, review the image and enable it for new Orbs. Only import files from a source you trust.</p>
        </Alert>
      </div>
      <footer className="edit-user-footer">
        {(showProgress || operationId) && <div className="upload-image-progress" role="status">
          {showProgress && <>
            <Label htmlFor={`${id}-progress`}>
              {operationId ? "Image import progress" : "Image upload progress"}{hasProgress && ` · ${progress}%`}
            </Label>
            <progress id={`${id}-progress`} max={100} value={hasProgress ? progress : undefined} />
          </>}
          {operationId && <p>Operation ID <code>{operationId}</code></p>}
        </div>}
        <Button aria-disabled={pending} onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" aria-disabled={!canSubmit}
          pending={pending} pendingLabel={operationId ? "Importing…" : "Uploading…"}>{operationId ? "Check status" : "Upload"}</Button>
      </footer>
    </form>
  </ModalDialog>;
}
