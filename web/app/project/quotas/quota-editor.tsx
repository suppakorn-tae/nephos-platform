// Renders the O14 quota drawer with scoped cap fields and inline feedback.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { useEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { FormField } from "../../../components/forms/form-field.tsx";
import { ValidationMessage } from "../../../components/forms/validation-message.tsx";
import { Button } from "../../../components/ui/button.tsx";
import type { QuotaLine } from "../../../data/contract.ts";
import { isQuotaCapField, quotaCapOrigin, quotaDisplayValue, quotaResources, type useQuotaEditor } from "./use-quotas.ts";

type Props = {
  name: string;
  lines: readonly QuotaLine[];
  editor: ReturnType<typeof useQuotaEditor>;
  onClose: () => void;
};

function amount(resource: QuotaLine["resource"], value: number) {
  const { unit } = quotaResources[resource];
  return quotaDisplayValue(resource, value) + (unit ? " " + unit : "");
}

function capHint(line: QuotaLine) {
  if (line.resource === "orbs") return "Empty: no cap.";
  if (line.source === "project") return "Empty: use the cluster default.";
  const cap = line.cap == null ? "no cap" : amount(line.resource, line.cap);
  return "Empty: use the cluster default, " + cap + ".";
}

export function QuotaEditor({ name, lines, editor, onClose }: Props) {
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = drawer.current;
    dialog?.showModal();
    dialog?.querySelector<HTMLInputElement>("input:not([readonly])")?.focus();
    return () => dialog?.close();
  }, []);
  useEffect(() => {
    if (editor.focus) {
      drawer.current?.querySelector<HTMLInputElement>("#quota-cap-" + editor.focus.field.slice(1))?.focus();
    }
  }, [editor.focus]);

  return <ModalDialog ref={drawer} className="quota-editor" aria-labelledby="quota-editor-title"
    aria-describedby="quota-editor-description" onCancel={event => {
      event.preventDefault();
      if (!editor.busy) onClose();
    }}>
    <header className="quota-editor-header">
      <div>
        <h2 id="quota-editor-title">Edit quotas for {name}</h2>
        <p id="quota-editor-description">Only owners can change these.</p>
      </div>
      <Button className="quota-editor-close" aria-label="Close" aria-disabled={editor.busy} onClick={onClose}>×</Button>
    </header>
    <form onSubmit={event => { event.preventDefault(); editor.save(); }}>
      <div className="quota-editor-body">
        {editor.refreshNotice && <Alert tone="warning">{editor.refreshNotice}</Alert>}
        <ValidationMessage messages={editor.formErrors} scope="form" />
        {editor.refreshRequired && <Alert tone="warning" action={<Button onClick={editor.refresh} aria-disabled={editor.busy}>
          Refresh quotas
        </Button>}>A current quota version is required to save.</Alert>}
        {lines.map(line => {
          const { resource } = line;
          const { label, divisor, unit } = quotaResources[resource];
          const field = isQuotaCapField(resource) ? { ...line, resource } : undefined;
          if (!field && resource !== "orbs") return null;
          const id = "quota-cap-" + resource;
          const messages = editor.errors.get("/" + resource);
          return <div key={resource} className="quota-editor-row">
            <FormField id={id} label={resource === "millivcpu" ? "vCPU · up to 3 decimal places" : label}
              hint={capHint(line)} messages={messages}>
              {control => field ? <div className="quota-editor-control">
                <div className="quota-editor-input">
                  <Input {...control} aria-describedby={[control["aria-describedby"], id + "-current"].join(" ")}
                    inputMode={divisor === 1 ? "numeric" : "decimal"} autoComplete="off"
                    value={editor.fieldValue(field)} readOnly={editor.busy}
                    onChange={event => editor.change(field.resource, event.currentTarget.value)}
                    onBlur={event => { if (!messages?.length) editor.checkField(field.resource, event.currentTarget.value); }} />
                  {unit && <span aria-hidden="true">{unit}</span>}
                </div>
                <Button aria-label={"Decrease " + label} aria-disabled={editor.busy} onClick={() => editor.step(field, -1)}>−</Button>
                <Button aria-label={"Increase " + label} aria-disabled={editor.busy} onClick={() => editor.step(field, 1)}>+</Button>
              </div> : <Input {...control} className={control.className + " quota-editor-readonly"}
                aria-describedby={[control["aria-describedby"], id + "-current"].join(" ")}
                readOnly value={line.cap ?? ""} placeholder="No cap" />}
            </FormField>
            <p id={id + "-current"} className="quota-editor-current">
              Used: {amount(resource, line.used)} · Cap: {line.cap == null ? "No cap" : amount(resource, line.cap)} · {quotaCapOrigin(line, name)}
            </p>
          </div>;
        })}
        <Alert className="feedback-alert quota-editor-note">
          <strong>Empty means no cap of its own. 0 means none.</strong>{" "}
          With 0 pseudo public IPs, new Orbs in {name} get none.
        </Alert>
      </div>
      <footer className="quota-editor-footer">
        <Button aria-disabled={editor.busy} onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" pending={editor.busy} pendingLabel="Saving…"
          aria-disabled={editor.refreshRequired || !lines.some(line => isQuotaCapField(line.resource))}>Save</Button>
      </footer>
    </form>
  </ModalDialog>;
}
