// Renders G14 profile details and the G18/G19 password states from typed owner inputs.
// The owner supplies reads, drafts, pending and failure state; this screen only renders and emits.
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { useEffect } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { ErrorState, Skeleton } from "../../../components/feedback/read-state.tsx";
import { FormField } from "../../../components/forms/form-field.tsx";
import { RouteShell } from "../../../components/route-shell.tsx";
import { Button } from "../../../components/ui/button.tsx";
import { StatusBadge } from "../../../components/ui/status-badge.tsx";
import type { Me } from "../../../data/contract.ts";
import "./profile.css";

export type ProfileDetailsField = "email" | "timeZone";
export type ProfilePasswordField = "current" | "next" | "confirm";
export type ProfileDetailsDraft = { email: string; timeZone: string };
export type ProfilePasswordDraft = { current: string; next: string; confirm: string };
export type ProfileReadFailure = { title: string; instruction: string; requestId?: string };
/** Set by the owner to focus the invalid field or recovery state. */
export type ProfileInvalidFocus = { section: "details"; field: ProfileDetailsField }
  | { section: "password"; field: ProfilePasswordField | "entry" | "heading" };
export type ProfilePasswordMode = { kind: "change"; allowed: boolean }
  | { kind: "setup"; providerLabel: string; open: boolean }
  | { kind: "unavailable"; reason: string };

export type ProfileViewProps = {
  /** The owner's current getMe result; undefined while the first read runs or failed. */
  me?: Me;
  loading: boolean;
  failure?: ProfileReadFailure | null;
  draft: ProfileDetailsDraft;
  detailsErrors?: Partial<Record<ProfileDetailsField, readonly string[]>>;
  detailsMessages?: readonly string[];
  savePending: boolean;
  reviewNotice: boolean;
  passwordMode: ProfilePasswordMode;
  passwordDraft: ProfilePasswordDraft;
  passwordErrors?: Partial<Record<ProfilePasswordField, readonly string[]>>;
  passwordMessages?: readonly string[];
  passwordPending: boolean;
  invalidFocus?: ProfileInvalidFocus | null;
  onEdit: (field: ProfileDetailsField, value: string) => void;
  onSave: () => void;
  onEditPassword: (field: ProfilePasswordField, value: string) => void;
  onChangePassword: () => void;
  onOpenPasswordSetup: () => void;
  onCancelPassword: () => void;
  onRefresh: () => void;
  onDismissReview: () => void;
};

// Reference zones for the picker; the account's stored zone is always added when missing.
const zoneCatalog: readonly string[] = [
  "UTC", "Asia/Bangkok", "Asia/Tokyo", "Asia/Singapore", "Asia/Kolkata",
  "Europe/London", "Europe/Berlin", "America/New_York", "America/Sao_Paulo", "Australia/Sydney",
];

// The picker label pairs the IANA name with its offset, as the design shows "Asia/Bangkok (UTC+7)".
function offsetLabel(zone: string) {
  try {
    const offset = new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "shortOffset" })
      .formatToParts(new Date(0)).find(part => part.type === "timeZoneName")?.value ?? "";
    return offset.replace(/^GMT/, "UTC");
  } catch {
    return "";
  }
}

function zoneOptions(current: string) {
  const zones = zoneCatalog.includes(current) ? [...zoneCatalog] : [current, ...zoneCatalog];
  return zones.map(zone => {
    const offset = offsetLabel(zone);
    return { value: zone, label: offset ? zone + " (" + offset + ")" : zone };
  });
}

function initials(displayName: string) {
  return displayName.split(/\s+/).filter(Boolean).slice(0, 2)
    .map(part => part.charAt(0).toUpperCase()).join("");
}

const focusTargets: Record<string, string> = {
  email: "profile-email",
  timeZone: "profile-time-zone",
  current: "profile-current-password",
  next: "profile-new-password",
  confirm: "profile-confirm-password",
  entry: "profile-password-entry",
  heading: "profile-password-heading",
};

export function ProfileView({
  me, loading, failure = null, draft, detailsErrors = {}, detailsMessages = [], savePending,
  reviewNotice, passwordMode, passwordDraft, passwordErrors = {}, passwordMessages = [], passwordPending,
  invalidFocus = null, onEdit, onSave, onEditPassword, onChangePassword, onOpenPasswordSetup,
  onCancelPassword, onRefresh, onDismissReview,
}: ProfileViewProps) {
  // Move focus once the owner-selected control or recovery state has mounted.
  useEffect(() => {
    if (invalidFocus) document.getElementById(focusTargets[invalidFocus.field])?.focus();
  }, [invalidFocus]);

  const account = me?.account;
  const setup = passwordMode.kind === "setup" ? passwordMode : undefined;
  const passwordDisabled = passwordMode.kind === "change" && !passwordMode.allowed;
  const passwordActive = passwordDraft.current !== "" || passwordDraft.next !== "" || passwordDraft.confirm !== "";

  return <RouteShell scope="public" className={setup ? "profile-main profile-setup" : "profile-main"}>
    <header className="profile-header">
      <h1>Profile</h1>
      <p className="profile-subtitle">How others see you in Nephos.</p>
    </header>
    {failure && <ErrorState {...failure} action={<Button onClick={onRefresh}>Retry</Button>} />}
    {!failure && loading && <Skeleton label="Loading profile…" />}
    {!failure && !loading && account && <div className="profile-grid">
      {reviewNotice && <Alert tone="warning" className="profile-review"
        action={<Button onClick={onDismissReview}>Dismiss</Button>}>
        <strong>Your profile changed since you loaded this page.</strong> Review the refreshed values,
        then save again to keep your edits.
      </Alert>}
      <section className="profile-panel" aria-labelledby="profile-details-heading">
        <h2 id="profile-details-heading">Details</h2>
        <div className="profile-identity">
          <span className="profile-avatar" aria-hidden="true">{initials(account.display_name)}</span>
          {/* MVP 1 has no avatar operation; the control stays visible but unavailable. */}
          <Button aria-disabled="true">Change picture</Button>
        </div>
        {detailsMessages.length > 0 && <Alert tone="error" className="profile-alert">
          {detailsMessages.length === 1 ? detailsMessages[0] : <ul>
            {detailsMessages.map((message, index) => <li key={index}>{message}</li>)}
          </ul>}
        </Alert>}
        <div className="profile-fields">
          <FormField id="profile-display-name" label="Display name">
            {control => <Input {...control} readOnly value={account.display_name} />}
          </FormField>
          <FormField id="profile-username" label="Username" hint="Set by an admin.">
            {control => <Input {...control} disabled value={account.username} />}
          </FormField>
          <FormField id="profile-email" label={<span>Email <span className="profile-optional">optional</span></span>}
            messages={detailsErrors.email}>
            {control => <Input {...control} type="email" value={draft.email} autoComplete="off"
              onChange={event => onEdit("email", event.target.value)} />}
          </FormField>
          <FormField id="profile-time-zone" label="Time zone"
            hint="Nephos stores times in UTC and shows them in this zone."
            messages={detailsErrors.timeZone}>
            {control => <Select {...control} value={draft.timeZone}
              onValueChange={next => onEdit("timeZone", next)}>
              {zoneOptions(draft.timeZone).map(option => <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>)}
            </Select>}
          </FormField>
        </div>
        <div className="profile-footer">
          {/* One primary action leads: the password submit takes over while its form is being filled. */}
          <Button pending={savePending} pendingLabel="Saving…"
            variant={passwordActive ? "default" : "primary"} onClick={onSave}>Save</Button>
        </div>
      </section>
      <section className="profile-panel" aria-labelledby="profile-password-heading">
        <h2 id="profile-password-heading" tabIndex={-1}>{setup ? "Set local password" :
          passwordMode.kind === "unavailable" ? "Local password" : "Change local password"}</h2>
        {passwordMessages.length > 0 && <Alert tone="error" className="profile-alert">
          {passwordMessages.length === 1 ? passwordMessages[0] : <ul>
            {passwordMessages.map((message, index) => <li key={index}>{message}</li>)}
          </ul>}
        </Alert>}
        {passwordMode.kind === "unavailable" ? (
          <p className="profile-note" id="profile-password-entry" tabIndex={-1}>{passwordMode.reason}</p>
        ) : <>
          {setup && <div className="profile-setup-note">
            <StatusBadge variant="success">{setup.providerLabel} verified</StatusBadge>
            <p className="profile-note" id="profile-setup-hint">
              You can still use SSO after setting a password. Use at least 12 characters.
            </p>
          </div>}
          {setup && !setup.open ? (
            <div className="profile-footer">
              <Button id="profile-password-entry" variant="primary" onClick={onOpenPasswordSetup}>
                Set local password
              </Button>
            </div>
          ) : <form className="profile-password-form" onSubmit={event => {
            event.preventDefault();
            if (!passwordDisabled && !passwordPending) onChangePassword();
          }}>
            {!setup && <FormField id="profile-current-password" label="Current password" messages={passwordErrors.current}>
              {control => <Input {...control} type="password" autoComplete="current-password"
                disabled={passwordDisabled || passwordPending} value={passwordDraft.current}
                onChange={event => onEditPassword("current", event.target.value)} />}
            </FormField>}
            <FormField id="profile-new-password" label="New password"
              hint={setup || passwordDraft.next === "" ? undefined
                : "Use at least 12 characters. Changing your password ends other sessions."}
              messages={passwordErrors.next}>
              {control => <Input {...control} type="password" autoComplete="new-password"
                aria-describedby={setup ? [control["aria-describedby"], "profile-setup-hint"].filter(Boolean).join(" ")
                  : control["aria-describedby"]}
                placeholder="At least 12 characters" disabled={passwordDisabled || passwordPending}
                value={passwordDraft.next} onChange={event => onEditPassword("next", event.target.value)} />}
            </FormField>
            {(setup || passwordDraft.next !== "") && <FormField id="profile-confirm-password" label="Confirm password"
              messages={passwordErrors.confirm}>
              {control => <Input {...control} type="password" autoComplete="new-password"
                disabled={passwordDisabled || passwordPending} value={passwordDraft.confirm}
                onChange={event => onEditPassword("confirm", event.target.value)} />}
            </FormField>}
            <div className="profile-footer">
              {setup && <Button aria-disabled={passwordPending} onClick={onCancelPassword}>Cancel</Button>}
              <Button type="submit" pending={passwordPending} pendingLabel={setup ? "Setting…" : "Changing…"}
                variant={setup || passwordActive ? "primary" : "default"} aria-disabled={passwordDisabled}>
                {setup ? "Set password" : "Change password"}
              </Button>
              {!setup && <Button aria-disabled={!passwordActive || passwordPending} onClick={onCancelPassword}>
                Cancel
              </Button>}
            </div>
          </form>}
        </>}
      </section>
    </div>}
  </RouteShell>;
}
