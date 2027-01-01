// Renders A78 over the backup inventory and emits candidate test and create intents.
"use client";

import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { Select, SelectItem } from "../../../components/ui/select";
import { StatusBadge } from "../../../components/ui/status-badge";
import "../../project/operations/operations.css";
import { bytesLabel } from "./backup-capacity";
import { destinationKinds, type DestinationInput } from "./backups-view";
import "./add-destination.css";

export type DestinationDraft = Pick<DestinationInput, "name" | "kind" | "external"> & {
  server: string;
  exportPath: string;
  share: string;
  username: string;
  password: string;
  hostId: string;
  filesystemUuid: string;
  mountPath: string;
  expectedIdentity: string;
};

// The owner clears the probe on edits and associates each result with the submitted candidate.
export type DestinationProbe = { candidate: DestinationInput } & (
  | { state: "pending" }
  | { state: "failed"; error: string }
  | { state: "connected"; mountIdentity: string; verifiedNodes?: number; availableBytes?: number }
);

type Props = {
  draft: DestinationDraft;
  probe?: DestinationProbe;
  saving?: boolean;
  saveError?: string;
  onDraftChange: (draft: DestinationDraft) => void;
  onTestConnection: (candidate: DestinationInput) => void;
  onCreateDestination: (candidate: DestinationInput & { mount_identity: string }) => void;
  onClose: () => void;
};

const fields = {
  nfs4: [["server", "Server"], ["exportPath", "Export path"]],
  smb3: [["server", "Server"], ["share", "Share"], ["username", "Username"], ["password", "Password"]],
  usb: [["hostId", "Host ID"], ["filesystemUuid", "Filesystem UUID"]],
  path: [["mountPath", "Mount path"], ["expectedIdentity", "Expected mount identity"]],
} as const;

function candidateFor(draft: DestinationDraft): DestinationInput | undefined {
  const { kind, external, password } = draft;
  const name = draft.name.trim();
  const server = draft.server.trim();
  const validServer = server && !/[\s/@\\]/.test(server);
  if (!name) return;
  const common = { name, kind, external };

  switch (kind) {
    case "nfs4": {
      const exportPath = draft.exportPath.trim();
      if (validServer && exportPath.startsWith("/")) return { ...common, source: `${server}:${exportPath}` };
      break;
    }
    case "smb3": {
      const share = draft.share.trim();
      const username = draft.username.trim();
      if (validServer && share && !/[/\\]/.test(share) && username && password) {
        return { ...common, source: `${server}/${share}`, username, password };
      }
      break;
    }
    case "usb": {
      const source = draft.filesystemUuid.trim();
      const executor_id = draft.hostId.trim();
      if (source && executor_id) return { ...common, source, executor_id };
      break;
    }
    case "path": {
      const source = draft.mountPath.trim();
      const mount_identity = draft.expectedIdentity.trim();
      if (source.startsWith("/")) return { ...common, source, mount_identity: mount_identity || undefined };
    }
  }
}

function matches(a: DestinationInput, b: DestinationInput) {
  return a.kind === b.kind && a.name === b.name && a.source === b.source && a.external === b.external
    && a.executor_id === b.executor_id && a.directory === b.directory && a.mount_identity === b.mount_identity
    && a.username === b.username && a.password === b.password;
}

export function AddDestination({
  draft, probe, saving, saveError, onDraftChange, onTestConnection, onCreateDestination, onClose,
}: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const candidate = candidateFor(draft);
  const check = candidate && probe && matches(candidate, probe.candidate) ? probe : undefined;
  const mountIdentity = check?.state === "connected" && check.mountIdentity.trim() ? check.mountIdentity : undefined;
  const testing = check?.state === "pending";
  const observations = check?.state === "connected" ? [
    check.verifiedNodes == null ? null
      : `${check.verifiedNodes} control ${check.verifiedNodes === 1 ? "node" : "nodes"} verified`,
    check.availableBytes == null ? null : `${bytesLabel(check.availableBytes)} available`,
  ].filter(Boolean).join(" · ") : "";

  useLayoutEffect(() => {
    const drawer = dialog.current!;
    const opener = document.activeElement;
    drawer.showModal();
    heading.current?.focus();
    return () => {
      drawer.close();
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  function field(key: "name" | (typeof fields)[keyof typeof fields][number][0], label: string) {
    const fieldId = `${id}-${key}`;
    return <div className="form-field" key={key}>
      <Label htmlFor={fieldId} className="form-field-label">{label}</Label>
      <Input id={fieldId} className="form-field-control" value={draft[key]} disabled={saving}
        type={key === "password" ? "password" : "text"}
        autoComplete={key === "password" ? "new-password" : undefined}
        data-code={key !== "name" && key !== "username" && key !== "password" ? "" : undefined}
        required={key !== "expectedIdentity"}
        onChange={event => onDraftChange({ ...draft, [key]: event.target.value })} />
    </div>;
  }

  return <ModalDialog ref={dialog} className="operations-drawer add-destination" aria-labelledby={id}
    aria-describedby={`${id}-summary`} onCancel={event => { event.preventDefault(); onClose(); }}>
    <form className="operations-layout" onSubmit={event => {
      event.preventDefault();
      if (candidate && mountIdentity && !saving) onCreateDestination({ ...candidate, mount_identity: mountIdentity });
    }}>
      <header className="operations-header">
        <div>
          <h2 id={id} ref={heading} tabIndex={-1}>Add destination</h2>
          <p id={`${id}-summary`}>Connect storage for system or Orb backups.</p>
        </div>
        <Button className="operations-close" aria-label="Close add destination" onClick={onClose}>
          <X aria-hidden="true" />
        </Button>
      </header>
      <div className="operations-body">
        {field("name", "Name")}
        <div className="form-field">
          <Label htmlFor={`${id}-type`} className="form-field-label">Type</Label>
          <Select id={`${id}-type`} value={draft.kind} disabled={saving}
            onValueChange={kind => onDraftChange({ ...draft, kind: kind as DestinationDraft["kind"] })}>
            {Object.entries(destinationKinds).map(([kind, label]) => <SelectItem key={kind} value={kind}>{label}</SelectItem>)}
          </Select>
        </div>
        {fields[draft.kind].map(([key, label]) => field(key, label))}
        <div className="add-destination-external">
          <Checkbox id={`${id}-external`} checked={draft.external} disabled={saving}
            aria-describedby={`${id}-external-hint`}
            onCheckedChange={checked => onDraftChange({ ...draft, external: checked === true })} />
          <Label htmlFor={`${id}-external`}>This storage is independent of the cluster.</Label>
          <p id={`${id}-external-hint`} className="form-field-hint">Required for system backups.</p>
        </div>
        <div className="add-destination-connection">
          <div className="add-destination-test">
            <Button aria-disabled={!candidate || saving} pending={testing} pendingLabel="Testing…"
              onClick={() => { if (candidate && !testing && !saving) onTestConnection(candidate); }}>
              Test connection
            </Button>
            <div role="status">
              {check?.state === "connected" && <StatusBadge variant="success">Connected</StatusBadge>}
            </div>
          </div>
          {observations && <p>{observations}</p>}
          {!check && !saveError && <p>{candidate ? "Test the connection before adding this destination."
            : "Enter the required destination details to test the connection."}</p>}
          {check?.state === "failed" && <p role="alert" className="validation-message">{check.error}</p>}
          {saveError && <p role="alert" className="validation-message">{saveError}</p>}
        </div>
      </div>
      <footer className="operations-footer">
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" aria-disabled={!mountIdentity}
          pending={saving === true} pendingLabel="Adding destination">Add destination</Button>
      </footer>
    </form>
  </ModalDialog>;
}
