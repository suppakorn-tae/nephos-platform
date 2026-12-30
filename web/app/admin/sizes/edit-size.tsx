// Renders A58 using the catalog owner's current values and draft.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import type { Size } from "../../../data/contract";
import "../users/_edit-user/edit-user.css";

const controls = [
  { field: "millivcpu", draftField: "vcpu", label: "vCPU · up to 3 decimal places", inputMode: "decimal" },
  { field: "ram_mib", draftField: "ram_mib", label: "RAM (MiB)", inputMode: "numeric" },
] as const;

type DraftField = (typeof controls)[number]["draftField"];
type Props = {
  current: Pick<Size, "full_name" | "millivcpu" | "ram_mib" | "workload_count">;
  draft: Record<DraftField, string>;
  fields: Partial<Record<(typeof controls)[number]["field"], readonly string[]>>;
  pending: boolean;
  canSubmit: boolean;
  reviewing: boolean;
  notice: string;
  onEdit: (field: DraftField, value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
};

export function EditSize({ current, draft, fields, pending, canSubmit, reviewing, notice, onEdit, onClose, onSubmit }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const previousFields = useRef(fields);
  const previousNotice = useRef(notice);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useLayoutEffect(() => {
    const rejected = controls.find(({ field }) => fields[field]?.length && fields[field] !== previousFields.current[field]);
    const newNotice = notice && notice !== previousNotice.current;
    previousFields.current = fields;
    previousNotice.current = notice;
    if (pending) return;
    if (rejected) dialog.current?.querySelector<HTMLInputElement>(`#size-${rejected.field}`)?.focus();
    else if (newNotice) feedback.current?.focus();
  }, [fields, notice, pending]);

  return (
    <ModalDialog ref={dialog} className="edit-user-drawer edit-size-drawer" aria-labelledby="edit-size-title"
      onCancel={event => {
        event.preventDefault();
        if (!pending) onClose();
      }}>
      <header className="edit-user-header">
        <div>
          <h2 id="edit-size-title">Edit size</h2>
          <p>Administration / Save size</p>
        </div>
        <Button aria-label="Close" aria-disabled={pending} onClick={onClose}>×</Button>
      </header>
      <form className="edit-user-form" noValidate onSubmit={event => {
        event.preventDefault();
        if (canSubmit && !pending) onSubmit();
      }}>
        <div className="edit-user-body edit-size-body">
          {(notice || reviewing) && <div ref={feedback} tabIndex={-1} className="edit-size-feedback">
            {notice && <Alert tone={reviewing && canSubmit ? "info" : "error"}>{notice}</Alert>}
            {reviewing && <p>Latest saved values · {current.millivcpu / 1000} vCPU · {current.ram_mib} MiB RAM</p>}
          </div>}
          <dl className="edit-size-detail"><dt>Name</dt><dd>{current.full_name}</dd></dl>
          <div className="edit-size-fields">
            {controls.map(({ field, draftField, label, inputMode }) => (
              <FormField key={field} id={`size-${field}`} label={label} messages={fields[field]}>
                {control => <Input {...control} inputMode={inputMode} value={draft[draftField]} required
                  autoComplete="off" spellCheck={false} disabled={pending}
                  onChange={event => onEdit(draftField, event.target.value)} />}
              </FormField>
            ))}
          </div>
          <dl className="edit-size-detail"><dt>Orbs using it</dt><dd>{current.workload_count ?? "Unknown"}</dd></dl>
          <p className="edit-size-impact">Existing Orbs keep their current allocation. This change affects future size selections.</p>
        </div>
        <footer className="edit-user-footer">
          <Button aria-disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!canSubmit} pending={pending} pendingLabel="Saving…">Save size</Button>
        </footer>
      </form>
    </ModalDialog>
  );
}
