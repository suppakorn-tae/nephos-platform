// Renders the current A25/A26 draft and emits explicit actions to its owner.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { RadioGroup, RadioGroupItem } from "../../../components/ui/radio-group.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import type { CatalogRelease, ImageDestination, ImageDestinationList } from "../../../data/contract";
import { automaticDestination, destinationValue, resolveDestination } from "./enable-image-storage";
import "./image-details.css";
import "./enable-image.css";

export const names: Record<CatalogRelease["family"], string> = {
  ubuntu: "Ubuntu Server", debian: "Debian", rocky: "Rocky Linux",
  almalinux: "AlmaLinux", fedora: "Fedora Cloud", alpine: "Alpine Linux",
};

function storageSize(bytes: number) {
  const gib = bytes >= 1073741824;
  return `${Number((bytes / (gib ? 1073741824 : 1048576)).toFixed(1))} ${gib ? "GiB" : "MiB"}`;
}

export const formatSpace = (bytes?: number) => bytes == null ? "Free space unavailable" : `${storageSize(bytes)} free`;
export const destinationNodeId = (destination?: ImageDestination) => destination?.location === "node" ? destination.node?.id : undefined;

export type EnableDestinations =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; result: ImageDestinationList };

function destinationLabel(destination: ImageDestination) {
  return destination.location === "nas" ? "Shared image library" : destination.node?.name ?? "Unavailable";
}

function ChooseStorage({ items, destination, disabled, onChange }: {
  items: ImageDestinationList["items"];
  destination: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const automatic = automaticDestination(items);
  const selected = resolveDestination(items, destination);
  const freeBytes = selected?.free_bytes;
  const hasNas = items.some(item => item.location === "nas");
  const mostFree = freeBytes !== undefined && items
    .filter(item => item.available && item.location === "node" && item.node?.id)
    .every(item => item.free_bytes !== undefined && item.free_bytes <= freeBytes);
  const hint = destination === "auto" && selected
    ? selected.location === "nas" ? "Automatic placement uses the shared image library."
      : `${hasNas ? "Shared storage is unavailable. " : "No NAS configured. "}${mostFree
        ? `${destinationLabel(selected)} has the most free space.`
        : `Automatic placement selects ${destinationLabel(selected)}.`}`
    : undefined;
  const options = items.flatMap(item => {
    const value = destinationValue(item);
    return value ? [{
      value, label: destinationLabel(item), available: item.available,
      detail: item.available ? formatSpace(item.free_bytes) : item.reason || "Unavailable",
    }] : [];
  });
  if (automatic) options.unshift({
    value: "auto", label: "Automatic", available: true,
    detail: `${destinationLabel(automatic)} · ${formatSpace(automatic.free_bytes)}`,
  });
  const label = "Store the original on";
  const current = selected
    ? destination === "auto" ? "Automatic" : destinationLabel(selected)
    : destination ? "Selected destination unavailable" : "No available destination";

  return <div data-escape-scope={expanded || undefined} onKeyDown={event => {
    if (event.key !== "Escape" || !expanded) return;
    event.preventDefault();
    setExpanded(false);
    trigger.current?.focus();
  }}>
    <FormField id={id} label={label} hint={expanded ? undefined : hint}>
      {control => <>
        <Button {...control} ref={trigger} className="choose-storage-trigger"
          aria-label={`${label}: ${current}`} aria-expanded={expanded}
          aria-controls={`${id}-options`} disabled={disabled || options.length === 0}
          onClick={() => setExpanded(open => !open)}>
          {current}
        </Button>
        <RadioGroup asChild name={id} value={selected ? destination : ""} onValueChange={onChange} disabled={disabled}>
        <fieldset id={`${id}-options`} className="choose-storage-options" aria-label="Storage destinations"
          hidden={!expanded} disabled={disabled}>
          {options.map(option => <Label key={option.value} className="choose-storage-option">
            <RadioGroupItem className="sr-only" value={option.value} disabled={!option.available} />
            <span>{option.label}</span>
            <span>{option.detail}</span>
          </Label>)}
        </fieldset>
        </RadioGroup>
      </>}
    </FormField>
    {!automatic && <p>No image destinations are available.</p>}
    {!expanded && selected && <dl>
      <dt>{selected.location === "nas" ? "Selected storage" : "Selected node"}</dt>
      <dd>{destinationLabel(selected)}</dd>
      <dt>Free space</dt><dd>{freeBytes == null ? "Unavailable" : storageSize(freeBytes)}</dd>
    </dl>}
  </div>;
}

type EnableImageProps = {
  release?: CatalogRelease;
  sourceHost?: string;
  defaultUser?: CatalogRelease["default_user"];
  destinations: EnableDestinations;
  destination: string;
  permitted: boolean;
  pending: boolean;
  error?: string;
  onDestinationChange: (value: string) => void;
  onEnable: () => void;
  onClose: () => void;
};

export function EnableImage({
  release, sourceHost, defaultUser, destinations, destination, permitted, pending, error,
  onDestinationChange, onEnable, onClose,
}: EnableImageProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    cancel.current?.focus();
    return () => element?.close();
  }, []);

  useLayoutEffect(() => {
    if (error && !pending) feedback.current?.focus();
  }, [error, pending]);

  const items = destinations.kind === "ready" ? destinations.result.items : [];
  const selected = resolveDestination(items, destination);
  const canEnable = permitted && release && !release.retired && selected && !pending;

  return <ModalDialog ref={dialog} role="alertdialog" className="image-details enable-image"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`} onCancel={event => {
      event.preventDefault();
      if (!pending) onClose();
    }}>
    <header className="image-details-header">
      <div>
        <h2 id={`${id}-title`}>{release ? `Enable ${names[release.family]} ${release.version}` : "Image unavailable"}</h2>
        <p id={`${id}-description`}>Only this version will be downloaded.</p>
      </div>
      <Button className="image-details-dismiss" aria-label="Close" disabled={pending} onClick={onClose}>×</Button>
    </header>
    <div className="image-details-body enable-image-body">
      {release ? <>
        <dl>
          <dt>Source</dt><dd>{sourceHost ?? "Unavailable"}</dd>
          <dt>Architecture</dt><dd>{release.architecture}</dd>
          <dt>Download size</dt><dd>{storageSize(release.size_bytes)}</dd>
          <dt>Cloud-init</dt><dd>{release.cloud_init ? "Supported" : "Not supported"}</dd>
          <dt>Default user</dt><dd>{defaultUser || "Unavailable"}</dd>
        </dl>
        <section aria-labelledby={`${id}-storage`}>
          <h3 id={`${id}-storage`}>Image storage</h3>
          {destinations.kind === "loading" && <p role="status">Loading destinations…</p>}
          {destinations.kind === "error" && <Alert tone="error">{destinations.message}</Alert>}
          {destinations.kind === "ready" && <ChooseStorage items={items} destination={destination}
            disabled={!permitted || pending} onChange={onDestinationChange} />}
        </section>
      </> : <Alert tone="error">This release is no longer available in the current catalog.</Alert>}
      {(!permitted || error || release?.retired) && <div ref={feedback} tabIndex={-1} className="enable-image-feedback">
        <Alert tone="error">{error || (release?.retired ? "This release is retired." : "Only administrators can enable images.")}</Alert>
      </div>}
      <aside className="image-details-note enable-image-note">
        <strong>Before the image becomes available</strong>
        <p>Strata verifies the size and SHA-256 checksum. Other nodes fetch a copy when an Orb needs it.</p>
      </aside>
    </div>
    <footer className="image-details-footer enable-image-footer">
      <Button ref={cancel} disabled={pending} onClick={onClose}>Cancel</Button>
      {permitted && <Button variant="primary" disabled={!canEnable} pending={pending} onClick={onEnable}>Enable</Button>}
    </footer>
  </ModalDialog>;
}
