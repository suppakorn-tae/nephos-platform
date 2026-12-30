// Renders the A12 drawer and emits edits and password resets through typed callbacks.
import { ModalDialog } from "../../../../components/ui/dialog.tsx";
import { Input } from "../../../../components/ui/input.tsx";
import { Label } from "../../../../components/ui/label.tsx";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Alert } from "../../../../components/feedback/alert.tsx";
import { ErrorState, Skeleton } from "../../../../components/feedback/read-state.tsx";
import { FormField } from "../../../../components/forms/form-field.tsx";
import { Button } from "../../../../components/ui/button.tsx";
import { StatusBadge } from "../../../../components/ui/status-badge.tsx";
import type { AdminUser, AdminUserUpdate, AuthConfig } from "../../../../data/contract.ts";
import type { EditUserFailure, ResetUserResult } from "./use-edit-user.ts";
import "./edit-user.css";

type EditUserProps = {
  name: string;
  user?: AdminUser;
  defaultLimit?: number | null;
  sso?: AuthConfig["sso"];
  pending: boolean;
  readFailure?: EditUserFailure;
  saveFailure?: EditUserFailure;
  needsReview: boolean;
  needsRefresh: boolean;
  onClose: () => void;
  onRetry: () => void;
  onSave: (patch: AdminUserUpdate) => void;
  onResetPassword: (password: string) => Promise<ResetUserResult>;
};

type EditFormProps = Omit<EditUserProps, "name" | "user" | "readFailure"> & { user: AdminUser };

type Draft = { limit?: string; admin?: boolean; requireSso?: boolean; disabled?: boolean };

const creationDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

function errorsFor(failure: EditUserFailure | undefined, field: string) {
  return failure?.violations?.filter(violation => violation.field?.split("/").at(-1) === field)
    .map(violation => violation.message) ?? [];
}

function ActionError({ failure, field }: { failure?: EditUserFailure; field: string }) {
  if (!failure) return null;
  const otherErrors = failure.violations?.filter(violation => violation.field?.split("/").at(-1) !== field);
  return <Alert tone="error">
    <p>{failure.message}</p>
    {otherErrors?.map(({ message }, index) => <p key={index}>{message}</p>)}
    {failure.requestId && <p>Request ID <code>{failure.requestId}</code></p>}
  </Alert>;
}

function ResetPasswordForm({ pending, onCancel, onReset }: {
  pending: boolean;
  onCancel: () => void;
  onReset: (password: string) => Promise<ResetUserResult>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [failure, setFailure] = useState<EditUserFailure>();
  const [invalid, setInvalid] = useState(false);
  useEffect(() => input.current?.focus(), []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (password.length < 12) {
      setInvalid(true);
      input.current?.focus();
      return;
    }
    setFailure(undefined);
    const result = await onReset(password);
    if (result && result !== "saved") setFailure(result);
  }

  return <form data-escape-scope className="edit-user-form" onSubmit={submit} onKeyDown={event => {
    if (event.key === "Escape" && !pending) {
      event.preventDefault();
      onCancel();
    }
  }}>
    <div className="edit-user-body">
      <h3>Reset password</h3>
      <p>The new password works at the next sign-in. Other sessions end.</p>
      <ActionError failure={failure} field="new_password" />
      <FormField id="edit-user-password" label="New password" hint="Use at least 12 characters."
        messages={invalid ? ["Use at least 12 characters."] : errorsFor(failure, "new_password")}>
        {control => <Input {...control} ref={input} type="password" autoComplete="new-password" value={password}
          readOnly={pending} onChange={event => {
            setPassword(event.target.value);
            setInvalid(false);
            setFailure(undefined);
          }} />}
      </FormField>
    </div>
    <footer className="edit-user-footer">
      <Button aria-disabled={pending} onClick={onCancel}>Cancel</Button>
      <Button variant="primary" type="submit" pending={pending} pendingLabel="Setting…">Set password</Button>
    </footer>
  </form>;
}

function EditUserForm({
  user, defaultLimit, sso, pending, saveFailure, needsReview, needsRefresh,
  onClose, onRetry, onSave, onResetPassword,
}: EditFormProps) {
  const input = useRef<HTMLInputElement>(null);
  const resetButton = useRef<HTMLButtonElement>(null);
  const returnToReset = useRef(false);
  const [draft, setDraft] = useState<Draft>({});
  const [invalid, setInvalid] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  useEffect(() => {
    if (!resetting) (returnToReset.current ? resetButton.current : input.current)?.focus();
  }, [resetting]);

  const storedLimit = user.max_projects ?? null;
  const storedLimitText = storedLimit == null ? "" : String(storedLimit);
  const limitText = draft.limit ?? storedLimitText;
  const validLimit = limitText === "" || (/^\d+$/.test(limitText) && Number.isSafeInteger(Number(limitText)));
  const limit = limitText === "" ? null : Number(limitText);
  const effectiveLimit = limit ?? defaultLimit;
  const created = user.projects_created;
  const overLimit = validLimit && (created !== undefined && effectiveLimit != null
    ? created > effectiveLimit
    : effectiveLimit !== null && limit === storedLimit && user.over_limit);
  const admin = draft.admin ?? user.is_admin;
  const methods = user.sign_in;
  const disabled = draft.disabled ?? !!user.disabled;
  const linked = user.kind !== "iam" && !!methods?.has_sso;
  const canRequireSso = linked && sso?.enabled !== false;
  const storedSsoPolicy = !!methods?.sso_only;
  const requiresSso = (!canRequireSso && draft.requireSso) ? storedSsoPolicy : draft.requireSso ?? storedSsoPolicy;
  const canReset = user.kind !== "iam" && !!methods?.has_password && !methods.sso_only && !user.disabled;

  const patch: AdminUserUpdate = {};
  if (validLimit && limit !== storedLimit) patch.max_projects = limit;
  if (admin !== user.is_admin) patch.is_admin = admin;
  if (requiresSso !== storedSsoPolicy) patch.sso_only = requiresSso;
  if (disabled !== !!user.disabled) patch.disabled = disabled;
  const canSave = Object.keys(patch).length > 0 || !validLimit;

  const limitHint = (defaultLimit === undefined ? "Empty: use the system default."
    : defaultLimit === null ? "Empty: use the system default of no limit."
    : "Empty: use the default, " + defaultLimit + ".")
    + (created === undefined ? "" : " " + user.display_name + " has created " + created + ".");

  function save(event: FormEvent) {
    event.preventDefault();
    if (pending || needsRefresh || !canSave) return;
    if (!validLimit) {
      setInvalid(true);
      input.current?.focus();
      return;
    }
    onSave(patch);
  }

  if (resetting) return <ResetPasswordForm pending={pending}
    onCancel={() => { setResetting(false); setResetDone(false); }}
    onReset={async password => {
      const result = await onResetPassword(password);
      if (result === "saved") {
        setResetting(false);
        setResetDone(true);
      }
      return result;
    }} />;

  return <form className="edit-user-form" onSubmit={save} noValidate>
    <div className="edit-user-body">
      <ActionError failure={saveFailure} field="max_projects" />
      {needsRefresh && <Button aria-disabled={pending} onClick={onRetry}>Refresh user</Button>}
      {needsReview && <Alert tone="warning">
        <p><strong>This user changed since you opened the editor.</strong> Review the latest settings before saving again.</p>
        <p>Current project limit: {storedLimit ?? "system default"}. Admin: {user.is_admin ? "yes" : "no"}.
          {" "}SSO required: {methods?.sso_only ? "yes" : "no"}. Account: {user.disabled ? "disabled" : "active"}.</p>
      </Alert>}
      <FormField id="edit-user-limit" label="Project limit" hint={limitHint}
        messages={invalid ? ["Enter a non-negative whole number or leave empty."] : errorsFor(saveFailure, "max_projects")}>
        {control => <Input {...control} ref={input} type="text" inputMode="numeric" value={limitText}
          readOnly={pending} onChange={event => {
            const value = event.target.value;
            setDraft(current => ({ ...current, limit: value === storedLimitText ? undefined : value }));
            setInvalid(false);
          }} />}
      </FormField>
      {overLimit && <Alert tone="warning"><p>
        <strong>{user.display_name} will be over the limit.</strong>{" "}
        {user.display_name} keeps {created === undefined ? "their existing projects" : "all " + created + " projects"}.
        {effectiveLimit ? " They can’t create one until under " + effectiveLimit + "."
          : " Set a higher limit to allow new projects."}
      </p></Alert>}
      <Label className="edit-user-switch">
        <input type="checkbox" role="switch" checked={admin} disabled={pending}
          onChange={event => {
            const checked = event.target.checked;
            setDraft({ ...draft, admin: checked === user.is_admin ? undefined : checked });
          }} />
        Admin
      </Label>
      <section aria-labelledby="edit-user-sign-in">
        <h3 id="edit-user-sign-in">Sign-in methods</h3>
        <div className="edit-user-methods">
          {methods?.has_password && <StatusBadge>Local password</StatusBadge>}
          {methods?.has_sso && <StatusBadge variant="info">SSO</StatusBadge>}
          {methods?.sso_only && <StatusBadge variant="info">SSO required</StatusBadge>}
          {!methods?.has_password && !methods?.has_sso && <span>No personal sign-in methods</span>}
        </div>
        <Label className="edit-user-switch">
          <input type="checkbox" role="switch" checked={requiresSso}
            disabled={pending || (!canRequireSso && !storedSsoPolicy)} aria-describedby="edit-user-sso-hint"
            onChange={event => {
              const checked = event.target.checked;
              setDraft({ ...draft, requireSso: checked === storedSsoPolicy ? undefined : checked });
            }} />
          Require SSO
        </Label>
        <p className="edit-user-hint" id="edit-user-sso-hint">
          {!linked ? "Requires a linked SSO identity." : sso?.enabled === false ? "The SSO provider is disabled."
            : "Ends active sessions and blocks local sign-in, resets and unlinking."}
        </p>
        <Button ref={resetButton} disabled={!canReset} aria-disabled={pending} onClick={() => {
          returnToReset.current = true;
          setResetDone(false);
          setResetting(true);
        }}>Reset password</Button>
        {!canReset && <p className="edit-user-hint">
          Password reset is available for active accounts with a local password and optional SSO.
        </p>}
        {resetDone && <Alert tone="info"><p>Password reset.</p></Alert>}
      </section>
      <section aria-labelledby="edit-user-account">
        <h3 id="edit-user-account">Account</h3>
        <Button className={disabled ? undefined : "edit-user-disable"} aria-disabled={pending}
          onClick={() => setDraft({ ...draft, disabled: draft.disabled === undefined ? !disabled : undefined })}>
          {disabled ? "Enable account" : "Disable account"}
        </Button>
        {disabled !== !!user.disabled && <p className="edit-user-hint">
          {disabled ? "Save to disable this account and end its active sessions." : "Save to enable this account."}
        </p>}
      </section>
    </div>
    <footer className="edit-user-footer">
      <Button aria-disabled={pending} onClick={onClose}>Cancel</Button>
      <Button type="submit" variant="primary" pending={pending} pendingLabel="Saving…"
        aria-disabled={!canSave || needsRefresh}>Save</Button>
    </footer>
  </form>;
}

export function EditUserView({ name, user, readFailure, ...props }: EditUserProps) {
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = drawer.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return <ModalDialog ref={drawer} className="edit-user-drawer" aria-labelledby="edit-user-title"
    aria-describedby={user ? "edit-user-summary" : undefined} onCancel={event => {
      event.preventDefault();
      if (!props.pending) props.onClose();
    }}>
    <header className="edit-user-header">
      <div>
        <h2 id="edit-user-title">Edit {user?.display_name ?? name}</h2>
        {user && <p id="edit-user-summary">{user.username} · Created{" "}
          <time dateTime={user.created_at}>{creationDate.format(new Date(user.created_at))}</time>
        </p>}
      </div>
      <Button aria-label="Close" aria-disabled={props.pending} onClick={props.onClose}>×</Button>
    </header>
    {user ? <EditUserForm {...props} user={user} /> : <div className="edit-user-body">
      {readFailure ? <ErrorState title={readFailure.message} instruction="Retry to reload the current account."
        requestId={readFailure.requestId} action={<Button onClick={props.onRetry}>Retry</Button>} />
        : <Skeleton label="Loading user…" />}
    </div>}
  </ModalDialog>;
}
