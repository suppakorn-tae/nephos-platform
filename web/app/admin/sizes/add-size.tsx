// Renders the A57 drawer and forwards draft edits and explicit actions to A15.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import "../users/_edit-user/edit-user.css";
import { parseVcpu, type Draft, type Field } from "./use-sizes";

type CreateDraft = Pick<Draft, "series" | "name" | "ram_mib"> & { vcpu: string };

type Props = {
  draft: CreateDraft;
  fields: Partial<Record<Field, string[]>>;
  pending: boolean;
  canSubmit: boolean;
  checkingPermission: boolean;
  notice: string;
  onEdit: (field: keyof CreateDraft, value: string) => void;
  onCheckPermission: () => void;
  onClose: () => void;
  onSubmit: () => void;
};

const controls = [
  { field: "series", label: "Series", inputMode: "text" },
  { field: "name", label: "Name", inputMode: "text" },
  { field: "millivcpu", label: "vCPU · up to 3 decimal places", inputMode: "decimal" },
  { field: "ram_mib", label: "RAM (MiB)", inputMode: "numeric" },
] as const;

export function AddSize({ draft, fields, pending, canSubmit, checkingPermission, notice, onEdit, onCheckPermission, onClose, onSubmit }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const formNotice = useRef<HTMLDivElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const previousFields = useRef(fields);
  const previousNotice = useRef(notice);
  const previousCanSubmit = useRef(canSubmit);
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useLayoutEffect(() => {
    const newNotice = notice && notice !== previousNotice.current;
    const permissionRestored = canSubmit && !previousCanSubmit.current;
    previousNotice.current = notice;
    previousCanSubmit.current = canSubmit;
    if (pending) return;
    const rejected = controls.find(({ field }) => fields[field]?.length && fields[field] !== previousFields.current[field]);
    if (rejected) dialog.current?.querySelector<HTMLInputElement>(`#size-${rejected.field}`)?.focus();
    else if (newNotice) formNotice.current?.focus();
    else if (permissionRestored) submitButton.current?.focus();
    previousFields.current = fields;
  }, [canSubmit, fields, notice, pending]);

  const millivcpu = Number(parseVcpu(draft.vcpu));
  const fractional = millivcpu > 0 && millivcpu <= 4294967295 && millivcpu % 1000 !== 0;
  const validNames = [draft.series, draft.name].every(value => /^[a-z][a-z0-9]*$/.test(value));
  const hint = fractional && validNames
    ? `Sparks and Cubes can use ${draft.series}.${draft.name}. Orbs require a whole number of vCPUs.`
    : "Orbs require a whole number of vCPUs.";

  return (
    <ModalDialog ref={dialog} className="edit-user-drawer add-size-drawer" aria-labelledby="add-size-title"
      onCancel={event => {
        event.preventDefault();
        if (!pending) onClose();
      }}>
      <header className="edit-user-header">
        <div>
          <h2 id="add-size-title">Add size</h2>
          <p>Administration / Add size</p>
        </div>
        <Button aria-label="Close" aria-disabled={pending} onClick={onClose}>×</Button>
      </header>
      <form className="edit-user-form" noValidate onSubmit={event => {
        event.preventDefault();
        if (canSubmit && !pending) onSubmit();
      }}>
        <div className="edit-user-body add-size-body">
          {notice && <div ref={formNotice} tabIndex={-1}>
            <Alert tone="error" action={!canSubmit && <Button pending={checkingPermission}
              pendingLabel="Checking permission…" onClick={onCheckPermission}>Check permission</Button>}>
              {notice}
            </Alert>
          </div>}
          {controls.map(({ field, label, inputMode }) => {
            const draftField = field === "millivcpu" ? "vcpu" : field;
            return (
              <FormField key={field} id={`size-${field}`} label={label} messages={fields[field]}
                hint={field === "ram_mib" ? hint : undefined}>
                {control => <Input {...control} inputMode={inputMode} value={draft[draftField]}
                  autoComplete="off" spellCheck={false} disabled={pending} required
                  onChange={event => onEdit(draftField, event.target.value)} />}
              </FormField>
            );
          })}
        </div>
        <footer className="edit-user-footer">
          <Button aria-disabled={pending} onClick={onClose}>Cancel</Button>
          <Button ref={submitButton} type="submit" variant="primary" disabled={!canSubmit}
            pending={pending} pendingLabel="Adding…">Add size</Button>
        </footer>
      </form>
    </ModalDialog>
  );
}
