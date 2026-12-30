// Renders the G4 create-project drawer and its G22 conflict state over the Projects directory.
// The owner hook handles the createProject write and its outcome.
import { Input } from "../../components/ui/input.tsx";
import { Fragment, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Alert } from "../../components/feedback/alert.tsx";
import { FormField } from "../../components/forms/form-field.tsx";
import { Button } from "../../components/ui/button.tsx";
import "./create-project.css";

export type CreateProjectSubmit = { name: string; description?: string };
/** Owner-mapped rejection: form-level messages plus the messages attached to the name field. */
export type CreateProjectFailure = {
  messages?: readonly string[];
  name?: readonly string[];
} | null;

export type CreateProjectViewProps = {
  /** created_projects from the owner's getMe read; drives the limit copy. */
  createdProjects: number;
  /** max_projects from the owner's getMe read; missing keeps the copy without a total. */
  maxProjects?: number | null;
  /**
   * Names the owner has already read. A trimmed match is a known conflict the UI can show
   * before the write; the server stays the authority for names on other pages.
   */
  existingNames: readonly string[];
  pending: boolean;
  failure?: CreateProjectFailure;
  onCancel: () => void;
  onSubmit: (draft: CreateProjectSubmit) => void;
};

const focusableSelector = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
const quotaLabels = ["vCPU", "RAM", "Disk", "Pseudo public IPs"];

// The design copy for a known conflict, kept beside the field it explains.
function duplicateMessage(name: string) {
  return `You already have a project named ${name}. Choose a different name.`;
}

export function CreateProjectView({
  createdProjects, maxProjects, existingNames, pending, failure = null, onCancel, onSubmit,
}: CreateProjectViewProps) {
  const id = useId();
  const [draft, setDraft] = useState({ name: "", description: "" });
  const dialogRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  // The trimmed name the last submission carried. A server conflict stays beside the field only
  // while the draft still holds it, so editing clears a stale rejection.
  const submittedName = useRef<string | null>(null);
  const hadConflict = useRef(false);

  const name = draft.name.trim();
  const knownConflict = name !== "" && existingNames.some(existing => existing === name);
  const serverConflict = failure?.name?.length && draft.name.trim() === submittedName.current
    ? failure.name
    : undefined;
  const nameMessages = serverConflict ?? (knownConflict ? [duplicateMessage(name)] : []);
  const createDisabled = pending || name === "" || nameMessages.length > 0;

  // Only visible, enabled controls take part in the trap while the drawer is open.
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
      return;
    }
    if (event.key !== "Tab") return;
    const controls = [...(dialogRef.current?.querySelectorAll<HTMLElement>(focusableSelector) ?? [])]
      .filter(element => !element.hasAttribute("disabled")
        && element.getAttribute("aria-disabled") !== "true" && element.getClientRects().length > 0);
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

  // The drawer takes focus on the name field and hands it back to the entry action on exit.
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    nameRef.current?.focus();
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  // G22 keeps the draft editable and returns focus to the name when a conflict appears, so a
  // rejection after submitting never leaves focus on the disabled action.
  useEffect(() => {
    const shown = nameMessages.length > 0;
    if (shown && !hadConflict.current && document.activeElement !== nameRef.current) {
      nameRef.current?.focus();
    }
    hadConflict.current = shown;
  }, [nameMessages.length]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || name === "" || nameMessages.length > 0) return;
    submittedName.current = name;
    onSubmit({ name, description: draft.description.trim() || undefined });
  }

  return <>
    <div className="create-project-overlay" aria-hidden="true" onClick={onCancel} />
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`}
      tabIndex={-1} className="create-project-drawer" onKeyDown={onKeyDown}>
      <header className="create-project-drawer-header">
        <div>
          <h2 id={`${id}-title`}>Create project</h2>
          <p className="create-project-subtitle">
            {`You become its owner. You have created ${createdProjects}${maxProjects != null ? ` of ${maxProjects}` : ""}.`}
          </p>
        </div>
        <button type="button" className="create-project-drawer-close" aria-label="Close" onClick={onCancel}>
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M2.5 2.5l9 9M11.5 2.5l-9 9" stroke="currentColor" strokeWidth="1.5"
              strokeLinecap="round" />
          </svg>
        </button>
      </header>
      <form className="create-project-form" noValidate onSubmit={submit}>
        <div className="create-project-fields">
          {!!failure?.messages?.length && <Alert tone="error">
            {failure.messages.map((message, index) => <p key={index}>{message}</p>)}
          </Alert>}
          <FormField id="create-project-name" label="Project name"
            hint="Lowercase letters, digits and dashes; starts with a letter. Unique per creator."
            messages={nameMessages}>
            {control => <Input {...control} ref={nameRef} value={draft.name} autoComplete="off"
              onChange={event => setDraft(previous => ({ ...previous, name: event.target.value }))} />}
          </FormField>
          <FormField id="create-project-description"
            label={<span>Description <span className="create-project-optional">optional</span></span>}>
            {control => <Input {...control} value={draft.description} autoComplete="off"
              onChange={event => setDraft(previous => ({ ...previous, description: event.target.value }))} />}
          </FormField>
          <section className="create-project-quotas" aria-labelledby={`${id}-quotas`}>
            <h3 id={`${id}-quotas`}>Quotas</h3>
            {/* The self-scoped create flow has no read for the numeric cluster defaults. */}
            <dl>
              {quotaLabels.map(label => <Fragment key={label}>
                <dt>{label}</dt>
                <dd>Cluster default</dd>
              </Fragment>)}
            </dl>
            <p>An owner can change these later on the Quotas page.</p>
          </section>
        </div>
        <footer className="create-project-drawer-footer">
          <Button aria-disabled={pending || undefined} onClick={onCancel}>Cancel</Button>
          <Button type="submit" variant="primary" pending={pending} pendingLabel="Creating…"
            aria-disabled={createDisabled || undefined}>Create project</Button>
        </footer>
      </form>
    </div>
  </>;
}
