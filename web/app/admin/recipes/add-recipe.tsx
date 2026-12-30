import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Textarea } from "../../../components/ui/textarea.tsx";
import { useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import type { Draft, Field } from "./use-recipes";
import "../users/_edit-user/edit-user.css";

type Props = {
  draft: Draft;
  fields: Partial<Record<Field, string[]>>;
  canSubmit: boolean;
  pending: boolean;
  notice: string;
  onEdit: (field: Field, value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
};

const controls = [
  { field: "name", label: "Name" },
  { field: "title", label: "Display name" },
  { field: "file", label: "Recipe file" },
  { field: "vendor", label: "Suggested PCI vendor (optional)" },
] as const;

export function AddRecipe({ draft, fields, canSubmit, pending, notice, onEdit, onClose, onSubmit }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const previousFields = useRef(fields);
  const previousNotice = useRef(notice);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    element?.querySelector<HTMLInputElement>("#recipe-name")?.focus();
    return () => element?.close();
  }, []);

  useLayoutEffect(() => {
    if (pending) {
      if (!notice) previousNotice.current = "";
      return;
    }
    const rejected = controls.find(({ field }) => fields[field]?.length && fields[field] !== previousFields.current[field]);
    const newNotice = notice && notice !== previousNotice.current;
    previousFields.current = fields;
    previousNotice.current = notice;
    if (rejected) dialog.current?.querySelector<HTMLElement>(`#recipe-${rejected.field}`)?.focus();
    else if (newNotice) feedback.current?.focus();
  }, [fields, notice, pending]);

  return (
    <ModalDialog ref={dialog} className="edit-user-drawer add-recipe-drawer" aria-labelledby="add-recipe-title"
      onCancel={event => {
        event.preventDefault();
        if (!pending) onClose();
      }}>
      <header className="edit-user-header">
        <div>
          <h2 id="add-recipe-title">Add recipe</h2>
          <p>Administration / Add recipe</p>
        </div>
        <Button aria-label="Close" aria-disabled={pending} onClick={onClose}>×</Button>
      </header>
      <form className="edit-user-form" noValidate onSubmit={event => {
        event.preventDefault();
        if (canSubmit && !pending) onSubmit();
      }}>
        <div className="edit-user-body add-recipe-body">
          {notice && <div ref={feedback} tabIndex={-1}><Alert tone="error">{notice}</Alert></div>}
          {controls.map(({ field, label }) => (
            <FormField key={field} id={`recipe-${field}`} label={label} messages={fields[field]}
              hint={field === "vendor" ? "Review the installation script and supported images before publishing a version." : undefined}>
              {control => field === "file"
                ? <Textarea {...control} rows={5} value={draft.file} disabled={pending} required spellCheck={false}
                    onChange={event => onEdit("file", event.target.value)} />
                : <Input {...control} value={draft[field]} disabled={pending} required={field !== "vendor"}
                    autoComplete="off" spellCheck={false} onChange={event => onEdit(field, event.target.value)} />}
            </FormField>
          ))}
        </div>
        <footer className="edit-user-footer">
          <Button aria-disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!canSubmit} pending={pending} pendingLabel="Adding…">Add recipe</Button>
        </footer>
      </form>
    </ModalDialog>
  );
}
