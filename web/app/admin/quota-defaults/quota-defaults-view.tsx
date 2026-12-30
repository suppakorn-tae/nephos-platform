// Renders A55: the default quotas form with per-resource caps, stale-edit review and the
// admin gate. The owner supplies reads and mutation feedback; this screen only renders and emits.
import { Input } from "../../../components/ui/input.tsx";
import { useEffect, useRef, useState } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { ErrorState, Skeleton } from "../../../components/feedback/read-state.tsx";
import { FormField } from "../../../components/forms/form-field.tsx";
import { createSubmitGuard } from "../../../components/forms/submit-guard.ts";
import { RouteShell } from "../../../components/route-shell.tsx";
import { Button } from "../../../components/ui/button.tsx";
import type { QuotaDefaults } from "../../../data/contract.ts";
import "./quota-defaults.css";

export type QuotaField = "millivcpu" | "ram_mib" | "disk_gib" | "public_ip";
/** Draft keys match the contract field names; values use display units (vCPU, GiB, count). */
export type QuotaDraft = Record<QuotaField, string>;
export type QuotaReadFailure = { title: string; instruction: string; requestId?: string };
/** Owner-mapped violations for the failed save; keeps drafts and focus on rejection. */
export type QuotaMutationFailure = {
  messages?: readonly string[];
  fields?: Partial<Record<QuotaField, readonly string[]>>;
} | null;

export type QuotaDefaultsViewProps = {
  /** The owner's current quota-default read; undefined until the first read lands. */
  quotaDefaults?: QuotaDefaults;
  /** Admin-role gate: hides the form and every mutation control when false. */
  isAdmin: boolean;
  loading: boolean;
  failure?: QuotaReadFailure | null;
  pending?: boolean;
  mutationFailure?: QuotaMutationFailure;
  /** True after a 412 refresh: the admin reviews the refreshed caps before saving again. */
  reviewNotice?: boolean;
  onSave: (draft: QuotaDraft) => void;
  onRefresh: () => void;
  onDismissReview: () => void;
};

const quotaFields: readonly QuotaField[] = ["millivcpu", "ram_mib", "disk_gib", "public_ip"];
const quotaLabels: Record<QuotaField, string> = {
  millivcpu: "vCPU", ram_mib: "RAM (GiB)", disk_gib: "Disk (GiB)", public_ip: "Pseudo public IPs",
};
const quotaHints: Partial<Record<QuotaField, string>> = {
  millivcpu: "up to 3 decimal places",
};
const decimalPattern = /^\d+(\.\d{1,3})?$/;
const wholePattern = /^\d+$/;

// Contract units become display units: millicores as vCPU, mebibytes as GiB.
function displayValue(value: number | null | undefined, divisor: number): string {
  if (value == null) return "";
  return String(Number((value / divisor).toFixed(3)));
}

export function draftOf(quotaDefaults?: QuotaDefaults): QuotaDraft | null {
  if (!quotaDefaults) return null;
  return {
    millivcpu: displayValue(quotaDefaults.millivcpu, 1000),
    ram_mib: displayValue(quotaDefaults.ram_mib, 1024),
    disk_gib: quotaDefaults.disk_gib == null ? "" : String(quotaDefaults.disk_gib),
    public_ip: quotaDefaults.public_ip == null ? "" : String(quotaDefaults.public_ip),
  };
}

type DraftErrors = Partial<Record<QuotaField, readonly string[]>>;

// Drafts stay editable text; only a bounded, non-negative number may leave the screen.
function validateField(field: QuotaField, draft: QuotaDraft): readonly string[] {
  const value = draft[field];
  if (value === "") return [];
  if (field === "disk_gib" || field === "public_ip") {
    return wholePattern.test(value) ? [] : ["Enter a whole number or leave empty."];
  }
  if (field === "millivcpu") {
    return decimalPattern.test(value) ? [] : ["Enter a number with up to 3 decimal places, or leave empty."];
  }
  return decimalPattern.test(value) ? [] : ["Enter a number or leave empty."];
}

function validateDraft(draft: QuotaDraft): DraftErrors {
  const errors: DraftErrors = {};
  for (const field of quotaFields) {
    const messages = validateField(field, draft);
    if (messages.length) errors[field] = messages;
  }
  return errors;
}

export function QuotaDefaultsView({
  quotaDefaults, isAdmin, loading, failure, pending = false, mutationFailure = null,
  reviewNotice = false, onSave, onRefresh, onDismissReview,
}: QuotaDefaultsViewProps) {
  const [draft, setDraft] = useState<QuotaDraft | null>(() => draftOf(quotaDefaults));
  const [touched, setTouched] = useState<ReadonlySet<QuotaField>>(new Set());
  const [localErrors, setLocalErrors] = useState<DraftErrors>({});
  const fieldRefs = useRef<Partial<Record<QuotaField, HTMLInputElement | null>>>({});
  const [submit] = useState(() => createSubmitGuard(() => {}));

  // A fresh read (load, save or 412 refresh) replaces the draft with the server's values.
  useEffect(() => {
    setDraft(draftOf(quotaDefaults));
    setTouched(new Set());
    setLocalErrors({});
  }, [quotaDefaults]);

  function editField(field: QuotaField, value: string) {
    setDraft(previous => previous ? { ...previous, [field]: value } : previous);
    setLocalErrors(previous => previous[field] ? { ...previous, [field]: [] } : previous);
  }

  function blurField(field: QuotaField) {
    if (!draft) return;
    setTouched(previous => new Set([...previous, field]));
    setLocalErrors(previous => ({ ...previous, [field]: validateField(field, draft) }));
  }

  // Cancel discards local edits and returns focus to the first cap field.
  function cancel() {
    setDraft(draftOf(quotaDefaults));
    setTouched(new Set());
    setLocalErrors({});
    fieldRefs.current.millivcpu?.focus();
  }

  function submitSave() {
    if (!draft) return;
    const errors = validateDraft(draft);
    setTouched(new Set(quotaFields));
    setLocalErrors(errors);
    const invalid = quotaFields.find(field => errors[field]?.length);
    if (invalid) {
      fieldRefs.current[invalid]?.focus();
      return;
    }
    void submit(() => Promise.resolve(onSave(draft)));
  }

  function fieldMessages(field: QuotaField): readonly string[] {
    const server = mutationFailure?.fields?.[field] ?? [];
    const local = touched.has(field) ? (localErrors[field] ?? []) : [];
    return [...server, ...local];
  }

  const ready = isAdmin && !!draft && !loading && !failure;

  return <RouteShell scope="public" className="quota-defaults-main">
    <h1>Default quotas</h1>
    <p className="quota-defaults-subtitle">Administration / Save defaults</p>
    {!isAdmin && <Alert tone="error">
      <p><strong>Only administrators can change default quotas.</strong></p>
      <p>Ask an administrator to grant you access, then retry.</p>
    </Alert>}
    {/* A failed read is feedback, not a privileged collection: it stays visible behind the gate. */}
    {failure && <ErrorState {...failure} action={<Button onClick={onRefresh}>Retry</Button>} />}
    {isAdmin && reviewNotice && <Alert tone="warning" action={<Button onClick={onDismissReview}>Dismiss</Button>}>
      <strong>The default quotas changed since you loaded this page.</strong>{" "}
      Review the refreshed caps below, then save again to keep your edits.
    </Alert>}
    {isAdmin && pending && <Alert tone="info"><p>Saving default quotas…</p></Alert>}
    {isAdmin && mutationFailure && <Alert tone="error">
      {mutationFailure.messages?.length
        ? (mutationFailure.messages.length === 1
          ? <p>{mutationFailure.messages[0]}</p>
          : <ul>{mutationFailure.messages.map(message => <li key={message}>{message}</li>)}</ul>)
        : null}
    </Alert>}
    {isAdmin && !failure && loading && <Skeleton label="Loading default quotas…" />}
    {isAdmin && !loading && !failure && draft && <section className="quota-defaults-panel" aria-label="Default quotas">
      <p className="quota-defaults-semantics">Empty: no cap. 0: none.</p>
      <div className="quota-defaults-fields">
        {quotaFields.map(field => <FormField key={field} id={"quota-defaults-" + field}
          label={quotaLabels[field]} hint={quotaHints[field]} messages={fieldMessages(field)}>
          {control => <Input {...control} ref={node => { fieldRefs.current[field] = node; }}
            inputMode={field === "public_ip" || field === "disk_gib" ? "numeric" : "decimal"}
            disabled={!ready} value={draft[field]}
            onChange={event => editField(field, event.target.value)}
            onBlur={() => blurField(field)} />}
        </FormField>)}
      </div>
      <p className="quota-defaults-note">These are initial caps for new projects. An empty value means unlimited. Zero allows none.</p>
      <footer className="quota-defaults-footer">
        <Button disabled={!ready} onClick={cancel}>Cancel</Button>
        <Button variant="primary" pending={pending} pendingLabel="Saving…" aria-disabled={!ready}
          onClick={submitSave}>Save defaults</Button>
      </footer>
    </section>}
  </RouteShell>;
}
