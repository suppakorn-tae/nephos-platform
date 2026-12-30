// A62 renders the current device and its assignment draft supplied by A18.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { useEffect, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import type { Device, Project } from "../../../data/contract";
import type { Draft, Field } from "./use-devices";
import "../users/_edit-user/edit-user.css";

type Props = {
  device: Device;
  draft: Draft;
  projects: Project[];
  loadingProjects: boolean;
  pending: boolean;
  canSave: boolean;
  notice: string;
  review: boolean;
  fields: Partial<Record<Field, string[]>>;
  invalidField?: Field;
  onEdit: <K extends Field>(field: K, value: Draft[K]) => void;
  onSubmit: () => void;
  onClose: () => void;
};

export function DeviceAssignment({
  device, draft, projects, loadingProjects, pending, canSave, notice, review,
  fields, invalidField, onEdit, onSubmit, onClose,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const passthrough = useRef<HTMLSelectElement>(null);
  const project = useRef<HTMLSelectElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    if (pending) return;
    if (invalidField) {
      (invalidField === "assignable" ? passthrough : project).current?.focus();
    } else if (review) {
      feedback.current?.focus();
    }
  }, [invalidField, pending, review]);

  const currentProject = device.project;
  const hint = draft.assignable && draft.project_id && device.state !== "attached" && !device.attached_to
    ? `The selected project can attach the device to one Orb on ${device.node.name}.`
    : undefined;

  return (
    <ModalDialog ref={dialog} className="edit-user-drawer device-assignment" aria-labelledby="device-assignment-title"
      onCancel={event => {
        event.preventDefault();
        if (!pending) onClose();
      }}>
      <header className="edit-user-header">
        <div>
          <h2 id="device-assignment-title">Device assignment</h2>
          <p>Administration / Save assignment</p>
        </div>
        <Button aria-label="Close" title="Close" aria-disabled={pending} onClick={onClose}>×</Button>
      </header>
      <form className="edit-user-form" onSubmit={event => {
        event.preventDefault();
        if (canSave && !pending) onSubmit();
      }}>
        <div className="edit-user-body device-assignment-body">
          <dl className="device-assignment-summary">
            <dt>Device</dt>
            <dd>{device.description} <code>{device.pci_address}</code></dd>
            <dt>Node</dt>
            <dd>{device.node.name}</dd>
            {device.attached_to && <><dt>Used by</dt><dd>{device.attached_to.name}</dd></>}
          </dl>
          {notice && <div ref={feedback} tabIndex={-1}>
            <Alert tone={review ? "warning" : "error"}>
              <p>{notice}</p>
              {review && device.etag && <dl className="device-assignment-summary">
                <dt>Current passthrough</dt><dd>{device.state === "found" ? "Disabled" : "Enabled"}</dd>
                <dt>Current project</dt><dd>{currentProject?.name ?? "None"}</dd>
              </dl>}
            </Alert>
          </div>}
          <FormField id="device-assignable" label="Passthrough" messages={fields.assignable}>
            {control => <select {...control} ref={passthrough} value={String(draft.assignable)} disabled={pending}
              onChange={event => onEdit("assignable", event.target.value === "true")}>
              <option value="true">Enabled</option>
              <option value="false">Disabled</option>
            </select>}
          </FormField>
          <FormField id="device-project_id" label="Project" hint={hint} messages={fields.project_id}>
            {control => <select {...control} ref={project} value={draft.project_id} disabled={pending || loadingProjects}
              onChange={event => onEdit("project_id", event.target.value)}>
              <option value="">None</option>
              {currentProject && !projects.some(item => item.id === currentProject.id) &&
                <option value={currentProject.id}>{currentProject.name}</option>}
              {projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>}
          </FormField>
          {loadingProjects && <p role="status">Loading projects…</p>}
        </div>
        <footer className="edit-user-footer">
          <Button aria-disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" aria-disabled={!canSave || pending}
            pending={pending} pendingLabel="Saving…">Save assignment</Button>
        </footer>
      </form>
    </ModalDialog>
  );
}
