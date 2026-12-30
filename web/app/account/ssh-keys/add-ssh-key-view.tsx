// Renders G16: the Add SSH key drawer over the G15 directory. The owner supplies the
// createSshKey mutation feedback; this screen renders the form and emits validated drafts only.
import { Input } from "../../../components/ui/input.tsx";
import { Textarea } from "../../../components/ui/textarea.tsx";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { FormField } from "../../../components/forms/form-field.tsx";
import { ValidationMessage } from "../../../components/forms/validation-message.tsx";
import { Button } from "../../../components/ui/button.tsx";
import "./ssh-keys.css";

export type SshKeyAddDraft = { name: string; public_key: string };
export type SshKeyAddField = keyof SshKeyAddDraft;
/** Owner-mapped violations for the failed create; keeps the draft and focus on rejection. */
export type SshKeyAddFailure = {
  messages?: readonly string[];
  fields?: Partial<Record<SshKeyAddField, readonly string[]>>;
} | null;

export type AddSshKeyViewProps = {
  /** True while the owner's createSshKey request is in flight. */
  pending?: boolean;
  failure?: SshKeyAddFailure;
  /** Emitted by Cancel, Close and Escape without a write. */
  onClose: () => void;
  /** Emitted once with the trimmed draft; the owner sends createSshKey. */
  onSubmit: (draft: SshKeyAddDraft) => void;
};

type DraftErrors = Partial<Record<SshKeyAddField, readonly string[]>>;

// The contract accepts only the three OpenSSH families; anything else stays local until fixed.
const keyPrefixes = ["ssh-ed25519 ", "ssh-rsa ", "ecdsa-sha2"] as const;
const draftFields: readonly SshKeyAddField[] = ["name", "public_key"];
export const sshKeyHint = "Starts with ssh-ed25519, ssh-rsa or ecdsa-sha2.";

export function validateSshKeyDraft(draft: SshKeyAddDraft): DraftErrors {
  const errors: DraftErrors = {};
  if (!draft.name.trim()) errors.name = ["Enter a name for the key."];
  const value = draft.public_key.trim();
  if (!value) errors.public_key = ["Paste the public key."];
  else if (!keyPrefixes.some(prefix => value.startsWith(prefix))) {
    errors.public_key = ["The public key must start with ssh-ed25519, ssh-rsa or ecdsa-sha2."];
  }
  return errors;
}

const focusableSelector = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

function closeIcon() {
  return <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
    <path d="M2.5 2.5l9 9M11.5 2.5l-9 9" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" />
  </svg>;
}

// G16: the right-hand drawer. It takes focus on open, traps Tab and hands focus back on exit.
export function AddSshKeyView({ pending = false, failure = null, onClose, onSubmit }: AddSshKeyViewProps) {
  const id = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const publicKeyRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState<SshKeyAddDraft>({ name: "", public_key: "" });
  const [touched, setTouched] = useState<ReadonlySet<SshKeyAddField>>(new Set());
  const [localErrors, setLocalErrors] = useState<DraftErrors>({});

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    nameRef.current?.focus();
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  // Only visible, enabled controls take part in the trap while the drawer is open.
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      // A create in flight owns the drawer; Escape must not close it mid-write.
      if (pending) return;
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const controls = [...(dialogRef.current?.querySelectorAll<HTMLElement>(focusableSelector) ?? [])]
      .filter(element => !element.hasAttribute("disabled") && element.getClientRects().length > 0);
    if (controls.length === 0) return;
    const first = controls[0];
    const last = controls[controls.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === dialogRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function editField(field: SshKeyAddField, value: string) {
    setDraft(previous => ({ ...previous, [field]: value }));
    setLocalErrors(previous => previous[field] ? { ...previous, [field]: [] } : previous);
  }

  function blurField(field: SshKeyAddField) {
    setTouched(previous => new Set([...previous, field]));
    setLocalErrors(previous => ({ ...previous, [field]: validateSshKeyDraft(draft)[field] ?? [] }));
  }

  function submitSave() {
    if (pending) return;
    const errors = validateSshKeyDraft(draft);
    setTouched(new Set(draftFields));
    setLocalErrors(errors);
    const invalid = draftFields.find(field => errors[field]?.length);
    if (invalid) {
      (invalid === "name" ? nameRef : publicKeyRef).current?.focus();
      return;
    }
    onSubmit({ name: draft.name.trim(), public_key: draft.public_key.trim() });
  }

  function fieldMessages(field: SshKeyAddField): readonly string[] {
    const server = failure?.fields?.[field] ?? [];
    const local = touched.has(field) ? (localErrors[field] ?? []) : [];
    return [...server, ...local];
  }

  return <>
    <div className="ssh-keys-overlay" aria-hidden="true" />
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} tabIndex={-1}
      className="ssh-keys-drawer ssh-keys-add" onKeyDown={onKeyDown}>
      <header className="ssh-keys-drawer-header">
        <div>
          <h2 id={`${id}-title`}>Add SSH key</h2>
          <p className="ssh-keys-drawer-subtitle">It's saved to your account and offered in Create Orb.</p>
        </div>
        <button type="button" className="ssh-keys-drawer-close" aria-label="Close" disabled={pending}
          onClick={onClose}>
          {closeIcon()}
        </button>
      </header>
      <form id={`${id}-form`} className="ssh-keys-drawer-body ssh-keys-add-form" noValidate
        onSubmit={event => { event.preventDefault(); submitSave(); }}>
        <FormField id="ssh-key-add-name" label="Name" messages={fieldMessages("name")}>
          {control => <Input {...control} ref={nameRef} maxLength={128} autoComplete="off" value={draft.name}
            onChange={event => editField("name", event.target.value)}
            onBlur={() => blurField("name")} />}
        </FormField>
        <FormField id="ssh-key-add-public-key" label="Public key" hint={sshKeyHint}
          messages={fieldMessages("public_key")}>
          {control => <Textarea {...control} ref={publicKeyRef} rows={6} spellCheck={false}
            className={control.className + " ssh-keys-add-key"} value={draft.public_key}
            onChange={event => editField("public_key", event.target.value)}
            onBlur={() => blurField("public_key")} />}
        </FormField>
        <Alert tone="info">
          <p><strong>Need a key for one Orb only?</strong> Add it in Create Orb instead; it isn't saved here.</p>
        </Alert>
        <ValidationMessage messages={failure?.messages ?? []} scope="form" />
      </form>
      <footer className="ssh-keys-drawer-footer">
        <Button aria-disabled={pending} onClick={onClose}>Cancel</Button>
        <Button type="submit" form={`${id}-form`} variant="primary" pending={pending}
          pendingLabel="Adding…">Add key</Button>
      </footer>
    </div>
  </>;
}
