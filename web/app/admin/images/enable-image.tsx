// Renders the current A25 draft and emits explicit actions to its owner.
import { useId, useLayoutEffect, useRef } from "react";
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
  const automatic = automaticDestination(items);
  const selected = resolveDestination(items, destination);
  const node = selected?.node?.name;
  const hasNas = items.some(item => item.location === "nas");
  const freeBytes = selected?.free_bytes;
  const mostFree = freeBytes !== undefined && items
    .filter(item => item.available && item.location === "node" && item.node?.id)
    .every(item => item.free_bytes !== undefined && item.free_bytes <= freeBytes);
  const storageHint = destination === "auto" && selected
    ? selected.location === "nas" ? "Automatic placement uses the shared image library."
      : `${hasNas ? "Shared storage is unavailable. " : "No NAS configured. "}${mostFree ? `${node} has the most free space.` : `Automatic placement selects ${node ?? "a storage node"}.`}`
    : undefined;
  const canEnable = permitted && release && !release.retired && selected && !pending;

  return <dialog ref={dialog} role="alertdialog" className="image-details enable-image"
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
          {destinations.kind === "ready" && <>
            <FormField id={`${id}-destination`} label="Store the original on" hint={storageHint}>
              {control => <select {...control} value={selected ? destination : ""} disabled={!permitted || pending || !automatic}
                onChange={event => onDestinationChange(event.target.value)}>
                {!selected && <option value="" disabled>{destination ? "Selected destination unavailable" : "No available destination"}</option>}
                {automatic && <option value="auto">Automatic</option>}
                {items.map(item => {
                  const value = destinationValue(item);
                  if (!value) return null;
                  const label = item.location === "nas" ? "Shared image library" : item.node?.name;
                  return <option key={value} value={value} disabled={!item.available}>
                    {label}{!item.available && ` · ${item.reason || "Unavailable"}`}
                  </option>;
                })}
              </select>}
            </FormField>
            {!automatic && <p>No image destinations are available.</p>}
            {selected && <dl className="enable-image-placement">
              <dt>{selected.location === "nas" ? "Selected storage" : "Selected node"}</dt>
              <dd>{selected.location === "nas" ? "Shared image library" : node ?? "Unavailable"}</dd>
              <dt>Free space</dt><dd>{selected.free_bytes == null ? "Unavailable" : storageSize(selected.free_bytes)}</dd>
            </dl>}
          </>}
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
  </dialog>;
}
