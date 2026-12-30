// Renders the A11 admin user directory and A49 row actions with typed callbacks.
// The owner supplies reads, pending and failure state; this screen only renders and emits.
import { DashboardPopover, MenuAction } from "../../../components/ui/popover.tsx";
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Checkbox } from "../../../components/ui/checkbox.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import * as AlertDialog from "../../../components/ui/alert-dialog.tsx";
import { Alert } from "../../../components/feedback/alert.tsx";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state.tsx";
import { FormField } from "../../../components/forms/form-field.tsx";
import { createSubmitGuard } from "../../../components/forms/submit-guard.ts";
import { RouteShell } from "../../../components/route-shell.tsx";
import { Button } from "../../../components/ui/button.tsx";
import { ConfirmDialog } from "../../../components/ui/confirm-dialog.tsx";
import { StatusBadge } from "../../../components/ui/status-badge.tsx";
import type { AdminUser, AdminUserList } from "../../../data/contract.ts";
import { EditUserPage } from "./_edit-user/page.tsx";
import { DisableAccount, type DisableRecovery } from "./disable-account.tsx";
import { DeleteAccount, type DeleteRecovery } from "./delete-account.tsx";
import "./users.css";

export type UsersKindFilter = "all" | "local" | "sso" | "iam";
export type UsersSort = "name-asc" | "name-desc";
export type UsersNavigation = {
  filter: string;
  kind: UsersKindFilter;
  number: number;
  pageSize: number;
  sort: UsersSort;
};
export type UsersReadFailure = { title: string; instruction: string; requestId?: string };
export type UsersPage = AdminUserList & { currentAccountId?: string };
export type UsersMutationAction = "create" | "edit" | "reset" | "disable" | "delete";
/** Set by the owner while a mutation is in flight so controls show their pending state. */
export type UsersPending = { action: UsersMutationAction; userId?: string } | null;
export type UserDraftField = "username" | "displayName" | "email" | "password" | "maxProjects";
/** Owner-mapped violations for the dialog whose action matches; keeps drafts and focus on failure. */
export type UsersMutationFailure = {
  action: UsersMutationAction;
  userId?: string;
  messages?: readonly string[];
  fields?: Partial<Record<UserDraftField, readonly string[]>>;
  disableRecovery?: DisableRecovery;
  deleteRecovery?: DeleteRecovery;
} | null;
export type UserCreateDraft = {
  username: string;
  displayName: string;
  email: string;
  password: string;
  isAdmin: boolean;
  maxProjects: string;
};
export type UserEditDraft = { displayName: string; email: string; maxProjects: string };

export type UsersViewProps = {
  /** The owner's current listUsers page; undefined while the first read runs or failed. */
  page?: UsersPage;
  navigation: UsersNavigation;
  /** Admin-role gate: hides the collection and every mutation control when false. */
  isAdmin: boolean;
  loading: boolean;
  failure?: UsersReadFailure | null;
  pending?: UsersPending;
  mutationFailure?: UsersMutationFailure;
  onCreate: (draft: UserCreateDraft) => void;
  onEdit: (user: AdminUser, draft: UserEditDraft) => void;
  onResetPassword: (user: AdminUser, newPassword: string) => void;
  onSetDisabled: (user: AdminUser, disabled: boolean) => void | Promise<boolean | void>;
  onDelete: (user: AdminUser) => void | Promise<boolean | void>;
  onFilter: (value: string) => void;
  onKindChange: (kind: UsersKindFilter) => void;
  onSortChange: (sort: UsersSort) => void;
  onPageSize: (size: number) => void;
  onRefresh: () => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
};

const kindFilters: readonly { value: UsersKindFilter; label: string }[] = [
  { value: "all", label: "All accounts" },
  { value: "local", label: "Local" },
  { value: "sso", label: "SSO" },
  { value: "iam", label: "IAM" },
];
const kindLabels: Record<AdminUser["kind"], string> = { local: "Local", sso: "SSO", iam: "IAM" };
const kindVariants: Record<AdminUser["kind"], "neutral" | "info" | "shared"> = {
  local: "neutral", sso: "info", iam: "shared",
};
const pageSizes: readonly number[] = [10, 25, 50, 100];
const passwordMinimum = 12;
// A50 copy: the create dialog's password hint and the closing helper under its form.
export const createPasswordHint = "Use at least " + passwordMinimum + " characters.";
/** Names the account being typed; falls back to neutral wording while the username is empty. */
export function createUserHelper(username: string): string {
  const name = username.trim();
  return name
    ? name + " can link SSO later in Profile. Add " + name + " to a project to grant access."
    : "This user can link SSO later in Profile.";
}
// A51 copy: the reset drawer's account row and the guidance under its confirm field.
/** Names the credential the reset touches; accounts without a local password say SSO required. */
export function resetAccountSummary(user: AdminUser): string {
  const methods = user.sign_in;
  const credential = !methods?.has_password || methods.sso_only || user.kind === "iam"
    ? "SSO required"
    : methods.has_sso ? "Local password and Homelab SSO" : "Local password";
  return user.username + " · " + credential;
}
/** The SSO sentence only applies while the account links SSO; local-only accounts drop it. */
export function resetPasswordGuidance(hasSso: boolean): string {
  return "Use at least " + passwordMinimum + " characters. Resetting the password ends other sessions. "
    + (hasSso ? "Homelab SSO stays connected." : "This account has no SSO link.");
}

function sameLocalDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// Mirrors the design copy: "Today, 14:02", "Yesterday", "3 Dec", "Never".
function lastSignInLabel(value: string | null | undefined, now: Date) {
  if (!value) return "Never";
  const date = new Date(value);
  if (sameLocalDay(date, now)) {
    return "Today, " + new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameLocalDay(date, yesterday)) return "Yesterday";
  const day = new Intl.DateTimeFormat(undefined, { day: "numeric" }).format(date);
  const month = new Intl.DateTimeFormat(undefined, { month: "short" }).format(date);
  return date.getFullYear() === now.getFullYear()
    ? day + " " + month
    : day + " " + month + " " + date.getFullYear();
}

function projectsCreated(user: AdminUser) {
  const created = user.projects_created ?? 0;
  if (user.max_projects == null) return { created, ratio: 0, text: created + " · no limit" };
  return { created, ratio: Math.min(1, created / Math.max(1, user.max_projects)), text: created + " of " + user.max_projects };
}

type DraftErrors = Partial<Record<UserDraftField, readonly string[]>>;

function validateField(field: UserDraftField, draft: UserCreateDraft): readonly string[] {
  switch (field) {
    case "username": {
      if (!draft.username.trim()) return ["Enter a username."];
      if (draft.username.length > 64) return ["Use at most 64 characters."];
      return [];
    }
    case "displayName":
      return draft.displayName.trim() ? [] : ["Enter a display name."];
    case "password": {
      if (!draft.password) return ["Enter a password."];
      if (draft.password.length < passwordMinimum) return ["Use at least " + passwordMinimum + " characters."];
      return [];
    }
    case "email":
      return draft.email && !/^\S+@\S+\.\S+$/.test(draft.email.trim())
        ? ["Enter a valid email address."] : [];
    case "maxProjects":
      return draft.maxProjects && !/^\d+$/.test(draft.maxProjects.trim())
        ? ["Enter a whole number or leave empty."] : [];
  }
}

const createFields: readonly UserDraftField[] = ["username", "displayName", "email", "password", "maxProjects"];
const editFields: readonly UserDraftField[] = ["displayName", "email", "maxProjects"];

function validateDraft(fields: readonly UserDraftField[], draft: UserCreateDraft): DraftErrors {
  const errors: DraftErrors = {};
  for (const field of fields) {
    const messages = validateField(field, draft);
    if (messages.length) errors[field] = messages;
  }
  return errors;
}

const emptyCreate: UserCreateDraft = { username: "", displayName: "", email: "", password: "", isAdmin: false, maxProjects: "" };

type ResetDraftErrors = { password?: readonly string[]; confirm?: readonly string[] };

// A51 confirmation runs locally before submit: both fields required, and they must match.
function validateReset(password: string, confirm: string): ResetDraftErrors {
  const errors: ResetDraftErrors = {};
  if (!password) errors.password = ["Enter a password."];
  else if (password.length < passwordMinimum) errors.password = ["Use at least " + passwordMinimum + " characters."];
  if (!confirm) errors.confirm = ["Enter the password again."];
  else if (confirm !== password) errors.confirm = ["The passwords do not match."];
  return errors;
}

function editDraftOf(user: AdminUser): UserEditDraft {
  return {
    displayName: user.display_name,
    email: user.email ?? "",
    maxProjects: user.max_projects == null ? "" : String(user.max_projects),
  };
}

function createDraftOfEdit(draft: UserEditDraft): UserCreateDraft {
  return { ...emptyCreate, ...draft, password: "" };
}

const actionPaths = {
  edit: "m13.5 6.5 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z",
  power: "M12 2v10m5-7a8 8 0 1 1-10 0",
  reset: "m14 10 7-7m-4 4 3 3m-6 0a5 5 0 1 1-7 7 5 5 0 0 1 7-7Z",
  delete: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13m-8 3v7m4-7v7",
};

function ActionIcon({ action }: { action: keyof typeof actionPaths }) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={actionPaths[action]} />
  </svg>;
}

type OpenDialog =
  | { kind: "create" }
  | { kind: "edit"; user: AdminUser }
  | { kind: "edit-account"; user: AdminUser }
  | { kind: "reset"; user: AdminUser }
  | { kind: "disable"; user: AdminUser }
  | { kind: "delete"; user: AdminUser }
  | null;

function UserRow({ user, now, pending, onOpenDialog }: {
  user: AdminUser;
  now: Date;
  pending: UsersPending;
  onOpenDialog: (dialog: OpenDialog, opener: HTMLButtonElement | null) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const projects = projectsCreated(user);
  const unavailable = pending?.userId === user.id;
  const canReset = user.kind !== "iam" && !user.disabled && user.sign_in?.has_password && !user.sign_in.sso_only;
  const toggleLabel = user.disabled ? "Enable" : "Disable";
  const actionsLabel = "Actions for " + user.display_name;
  const menuId = "users-row-menu-" + user.id;

  return <li>
    <div>
      <Button className="users-row-name" onClick={event => onOpenDialog({ kind: "edit", user }, event.currentTarget)}
        aria-label={"Edit " + user.display_name}>
        <span>{user.display_name}</span>
        <small>{user.username}</small>
      </Button>
    </div>
    <div><StatusBadge variant={kindVariants[user.kind]}>{kindLabels[user.kind]}</StatusBadge></div>
    <div>{user.is_admin ? "Yes" : "No"}</div>
    <div>
      <span className="users-bar" data-tone={user.over_limit ? "danger" : undefined} aria-hidden="true">
        <span style={{ width: Math.round(projects.ratio * 100) + "%" }} />
      </span>
      <span className="users-projects-text">{projects.text}</span>
    </div>
    <div><time dateTime={user.last_sign_in_at ?? undefined}>{lastSignInLabel(user.last_sign_in_at, now)}</time></div>
    <div>
      {user.disabled
        ? <StatusBadge variant="neutral">Disabled</StatusBadge>
        : <StatusBadge variant="success">Active</StatusBadge>}
    </div>
    <div className="users-row-actions">
      <Button aria-label={"Edit account for " + user.display_name} disabled={unavailable}
        onClick={event => onOpenDialog({ kind: "edit-account", user }, event.currentTarget)}>
        <ActionIcon action="edit" /> <span>Edit</span>
      </Button>
      <Button aria-label={toggleLabel + " " + user.display_name} disabled={unavailable}
        onClick={event => onOpenDialog({ kind: "disable", user }, event.currentTarget)}>
        <ActionIcon action="power" /> <span>{toggleLabel}</span>
      </Button>
      {canReset && <Button className="users-row-reset" aria-label={"Reset password for " + user.display_name}
        disabled={unavailable} onClick={event => onOpenDialog({ kind: "reset", user }, event.currentTarget)}>
        <ActionIcon action="reset" /> <span>Reset password</span>
      </Button>}
      {user.disabled && <>
        <DashboardPopover menu open={menuOpen} onOpenChange={setMenuOpen} trigger={
          <Button ref={trigger} className="users-row-menu-trigger" aria-label={actionsLabel}
            aria-haspopup="menu" aria-expanded={menuOpen} aria-controls={menuId}
            disabled={unavailable}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="12" cy="5" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="12" cy="19" r="1.6" />
            </svg>
          </Button>
        } id={menuId} ref={panel} className="users-row-menu" aria-label={actionsLabel}
          onVisibility={(opened, element) => {
            const rect = trigger.current?.getBoundingClientRect();
            const menu = element;
            if (!opened || !rect) return;
            const below = rect.bottom + 4;
            menu.style.setProperty("--menu-top", (below + menu.offsetHeight <= window.innerHeight
              ? below : Math.max(8, rect.top - menu.offsetHeight - 4)) + "px");
            menu.style.setProperty("--menu-left", Math.max(8, rect.right - menu.offsetWidth) + "px");
            menu.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus();
          }}>
          <MenuAction role="menuitem" onClick={() => {
            setMenuOpen(false);
            onOpenDialog({ kind: "delete", user }, trigger.current);
          }}>
            <ActionIcon action="delete" /> <span>Delete user</span>
          </MenuAction>
        </DashboardPopover>
      </>}
    </div>
  </li>;
}

// Modal shell for the create, edit and reset-password forms: focus trap, restore and one submit.
function FormDialog({ open, onOpenChange, title, subtitle, messages, pending, pendingLabel, submitLabel, onSubmit, children }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  messages?: readonly string[];
  pending: boolean;
  pendingLabel: string;
  submitLabel: string;
  onSubmit: () => void;
  children: ReactNode;
}) {
  return <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="confirm-overlay" />
      <AlertDialog.Content className="confirm-dialog users-dialog" onEscapeKeyDown={event => {
        if (pending) event.preventDefault();
      }} onKeyDown={event => {
        // A form dialog must always close on Escape unless a submission is pending.
        if (event.key === "Escape" && !pending) {
          event.preventDefault();
          onOpenChange(false);
        }
      }}>
        <AlertDialog.Title className="confirm-dialog-title">{title}</AlertDialog.Title>
        {subtitle && <AlertDialog.Description className="confirm-dialog-description">{subtitle}</AlertDialog.Description>}
        <form className="users-dialog-form" onSubmit={event => {
          event.preventDefault();
          onSubmit();
        }}>
          {messages && messages.length
            ? <Alert tone="error" className="users-dialog-alert">{messages.map(message => <p key={message}>{message}</p>)}</Alert>
            : null}
          {children}
          <div className="confirm-dialog-actions">
            <AlertDialog.Cancel asChild>
              <Button aria-disabled={pending}>Cancel</Button>
            </AlertDialog.Cancel>
            <Button type="submit" variant="primary" pending={pending} pendingLabel={pendingLabel}>{submitLabel}</Button>
          </div>
        </form>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}

// Off-flow anchor that keeps ConfirmDialog's focus-restore target inside its row.
function ConfirmAnchor({ label }: { label: string }) {
  return <Button type="button" tabIndex={-1} className="visually-hidden" aria-label={label} />;
}

type ResetDrawerProps = {
  user: AdminUser;
  pending: boolean;
  messages?: readonly string[];
  passwordMessages: readonly string[];
  confirmMessages: readonly string[];
  password: string;
  confirm: string;
  onPasswordChange: (value: string) => void;
  onConfirmChange: (value: string) => void;
  onBlurField: (field: "password" | "confirm") => void;
  onSubmit: () => void;
  onCancel: () => void;
  passwordRef: RefObject<HTMLInputElement | null>;
  confirmRef: RefObject<HTMLInputElement | null>;
};

// A51 right drawer: account summary, two password fields, guidance and pinned actions.
// It reuses the A12 drawer shell (dialog + showModal) so both screens share one drawer.
function ResetPasswordDrawer({
  user, pending, messages, passwordMessages, confirmMessages, password, confirm,
  onPasswordChange, onConfirmChange, onBlurField, onSubmit, onCancel, passwordRef, confirmRef,
}: ResetDrawerProps) {
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = drawer.current;
    element?.showModal();
    passwordRef.current?.focus();
    return () => element?.close();
    // The drawer lives exactly one open, so its mount effect runs once per open.
  }, [passwordRef]);

  return <ModalDialog ref={drawer} className="edit-user-drawer users-reset-drawer" aria-labelledby="users-reset-title"
    onCancel={event => {
      event.preventDefault();
      if (!pending) onCancel();
    }}>
    <header className="edit-user-header">
      <div>
        <h2 id="users-reset-title">Reset local password</h2>
        <p>Administration / Set password</p>
      </div>
      <Button aria-label="Close" aria-disabled={pending} onClick={onCancel}>×</Button>
    </header>
    <form className="edit-user-form" onSubmit={event => {
      event.preventDefault();
      onSubmit();
    }}>
      <div className="edit-user-body users-reset-body">
        <div className="users-reset-account">
          <span>Account</span>
          <span>{resetAccountSummary(user)}</span>
        </div>
        {messages && messages.length
          ? <Alert tone="error" className="users-dialog-alert">{messages.map(message => <p key={message}>{message}</p>)}</Alert>
          : null}
        <FormField id="users-reset-password" label="New password" messages={passwordMessages}>
          {control => <Input {...control} ref={passwordRef} type="password" value={password}
            autoComplete="new-password" readOnly={pending}
            onChange={event => onPasswordChange(event.target.value)}
            onBlur={() => onBlurField("password")} />}
        </FormField>
        <FormField id="users-reset-confirm" label="Confirm password" messages={confirmMessages}>
          {control => <Input {...control} ref={confirmRef} type="password" value={confirm}
            autoComplete="new-password" readOnly={pending}
            onChange={event => onConfirmChange(event.target.value)}
            onBlur={() => onBlurField("confirm")} />}
        </FormField>
        <p className="users-reset-guidance">{resetPasswordGuidance(!!user.sign_in?.has_sso)}</p>
      </div>
      <footer className="edit-user-footer">
        <Button aria-disabled={pending} onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" pending={pending} pendingLabel="Setting…">Set password</Button>
      </footer>
    </form>
  </ModalDialog>;
}

export function UsersView({
  page, navigation, isAdmin, loading, failure, pending = null, mutationFailure = null,
  onCreate, onEdit, onResetPassword, onSetDisabled, onDelete,
  onFilter, onKindChange, onSortChange, onPageSize, onRefresh, onPreviousPage, onNextPage,
}: UsersViewProps) {
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [createDraft, setCreateDraft] = useState<UserCreateDraft>(emptyCreate);
  const [editDraft, setEditDraft] = useState<UserEditDraft>(emptyCreate);
  const [resetPassword, setResetPassword] = useState("");
  const [resetConfirm, setResetConfirm] = useState("");
  const [resetTouched, setResetTouched] = useState<ReadonlySet<"password" | "confirm">>(new Set());
  const [resetErrors, setResetErrors] = useState<ResetDraftErrors>({});
  const [touched, setTouched] = useState<ReadonlySet<UserDraftField>>(new Set());
  const [localErrors, setLocalErrors] = useState<DraftErrors>({});
  const createRefs = useRef<Partial<Record<UserDraftField, HTMLInputElement | null>>>({});
  const resetRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const restoreFocus = useRef<(() => void) | null>(null);
  const confirmSettled = useRef<Record<string, () => void>>({});
  const [submit] = useState(() => createSubmitGuard(() => {}));
  const settle = useRef<UsersPending>(null);
  const dialogRef = useRef<OpenDialog>(null);
  const pendingRef = useRef(pending);
  const failureRef = useRef(mutationFailure);
  pendingRef.current = pending;
  failureRef.current = mutationFailure;
  const now = new Date();

  useEffect(() => { dialogRef.current = dialog; }, [dialog]);

  // Radix hands focus back when the modal unmounts; restore after that commit lands.
  // A focus() issued mid-unmount can be dropped by the browser, so retry once per frame.
  function scheduleRestore() {
    const restore = restoreFocus.current;
    restoreFocus.current = null;
    if (restore) setTimeout(restore, 0);
  }

  // The modal unmount can blur our target for a frame or two after close; retry until it sticks.
  function focusElement(element: HTMLElement | null, attempts = 0) {
    if (!element) return;
    element.focus();
    if (document.activeElement === element || attempts > 20) return;
    requestAnimationFrame(() => focusElement(element, attempts + 1));
  }

  // The owner normally clears pending through a render the effect below observes. React can also
  // coalesce pending -> null before any render shows pending, so close after a short grace period
  // when nothing is pending and no failure for this action has arrived.
  function watchSettled(action: string, userId?: string) {
    window.setTimeout(() => {
      if (pendingRef.current) return;
      const failure = failureRef.current;
      if (failure?.action === action && (userId === undefined || failure.userId === userId)) return;
      if (dialogRef.current?.kind === action) {
        setDialog(null);
        scheduleRestore();
      }
    }, 1000);
  }

  // The owner clears pending when a mutation settles: close the dialog on success, keep it on failure.
  useEffect(() => {
    const previous = settle.current;
    settle.current = pending;
    if (!previous || pending) return;
    const failed = mutationFailure?.action === previous.action && mutationFailure.userId === previous.userId;
    const key = previous.action + ":" + (previous.userId ?? "");
    confirmSettled.current[key]?.();
    delete confirmSettled.current[key];
    if (failed) return;
    if (dialogRef.current?.kind === previous.action) {
      setDialog(null);
      scheduleRestore();
    }
  }, [pending, mutationFailure]);

  function openDialog(next: OpenDialog, opener: HTMLButtonElement | null = null) {
    if (next === null) {
      scheduleRestore();
    } else {
      restoreFocus.current = next.kind === "create"
        ? () => focusElement(createButton.current)
        : () => focusElement(opener?.isConnected ? opener : heading.current);
    }
    setDialog(next);
    setTouched(new Set());
    setLocalErrors({});
    if (next?.kind === "create") setCreateDraft(emptyCreate);
    if (next?.kind === "edit") setEditDraft(editDraftOf(next.user));
    if (next?.kind === "reset") {
      setResetPassword("");
      setResetConfirm("");
      setResetTouched(new Set());
      setResetErrors({});
    }
  }

  function fieldMessages(field: UserDraftField): readonly string[] {
    const server = mutationFailure?.fields?.[field] ?? [];
    const local = touched.has(field) ? (localErrors[field] ?? []) : [];
    return [...server, ...local];
  }

  function blurField(field: UserDraftField, draft: UserCreateDraft) {
    setTouched(previous => new Set([...previous, field]));
    setLocalErrors(previous => ({ ...previous, [field]: validateField(field, draft) }));
  }

  function submitCreate() {
    const errors = validateDraft(createFields, createDraft);
    setTouched(new Set(createFields));
    setLocalErrors(errors);
    const invalid = createFields.find(field => errors[field]?.length);
    if (invalid) {
      createRefs.current[invalid]?.focus();
      return;
    }
    watchSettled("create");
    void submit(() => Promise.resolve(onCreate({
      ...createDraft,
      username: createDraft.username.trim(),
      displayName: createDraft.displayName.trim(),
      email: createDraft.email.trim(),
      maxProjects: createDraft.maxProjects.trim(),
    })));
  }

  function submitEdit(user: AdminUser) {
    const errors = validateDraft(editFields, createDraftOfEdit(editDraft));
    setTouched(new Set(editFields));
    setLocalErrors(errors);
    const invalid = editFields.find(field => errors[field]?.length);
    if (invalid) {
      createRefs.current[invalid]?.focus();
      return;
    }
    watchSettled("edit", user.id);
    void submit(() => Promise.resolve(onEdit(user, {
      displayName: editDraft.displayName.trim(),
      email: editDraft.email.trim(),
      maxProjects: editDraft.maxProjects.trim(),
    })));
  }

  function blurResetField(field: "password" | "confirm") {
    setResetTouched(previous => new Set([...previous, field]));
    setResetErrors(validateReset(resetPassword, resetConfirm));
  }

  function submitReset(user: AdminUser) {
    const errors = validateReset(resetPassword, resetConfirm);
    setResetTouched(new Set(["password", "confirm"]));
    setResetErrors(errors);
    if (errors.password?.length) {
      resetRef.current?.focus();
      return;
    }
    if (errors.confirm?.length) {
      confirmRef.current?.focus();
      return;
    }
    watchSettled("reset", user.id);
    void submit(() => Promise.resolve(onResetPassword(user, resetPassword)));
  }

  const items = page?.items ?? [];
  const first = (navigation.number - 1) * navigation.pageSize + 1;
  const last = page ? Math.min(navigation.number * navigation.pageSize, page.total_size) : first - 1;
  const createPending = pending?.action === "create";
  const editPending = pending?.action === "edit";
  const resetPending = pending?.action === "reset";
  const disableTarget = isAdmin && dialog?.kind === "disable" && !dialog.user.disabled
    ? items.find(item => item.id === dialog.user.id) ?? dialog.user : undefined;
  const disableFailure = mutationFailure?.action === "disable" && mutationFailure.userId === disableTarget?.id
    ? mutationFailure : null;

  const deleteTarget = isAdmin && dialog?.kind === "delete"
    ? items.find(item => item.id === dialog.user.id) ?? dialog.user : undefined;
  const deleteFailure = mutationFailure?.action === "delete" && mutationFailure.userId === deleteTarget?.id
    ? mutationFailure : null;

  return <RouteShell scope="public" className="users-main">
    <header className="users-header">
      <h1 ref={heading} tabIndex={-1}>Users</h1>
      {isAdmin && <Button ref={createButton} variant="primary" pending={createPending} pendingLabel="Creating…"
        aria-disabled={createPending} onClick={() => openDialog({ kind: "create" })}>
        <span aria-hidden="true">+ </span>Create local user
      </Button>}
    </header>
    <p>People who can sign in. The default limit is 5 projects each.</p>
    {!isAdmin && <Alert tone="error">
      <p><strong>Only administrators can manage users.</strong></p>
      <p>Ask an administrator to grant you access, then retry.</p>
    </Alert>}
    {/* A failed read is feedback, not a privileged collection: it stays visible behind the gate. */}
    {failure && <ErrorState {...failure} action={<Button onClick={onRefresh}>Retry</Button>} />}
    {isAdmin && <section aria-label="Users">
      <div className="panel-heading">
        <h2>Users{page && <span> ({page.total_size})</span>}</h2>
      </div>
      <div className="tools">
        <div className="filter">
          <FormField id="users-filter" label="Filter users">
            {control => <Input {...control} type="search" placeholder="Filter by name or account"
              maxLength={128} value={navigation.filter} onChange={event => onFilter(event.target.value)} />}
          </FormField>
        </div>
        <div className="kind">
          <FormField id="users-kind" label="Account type">
            {control => <Select {...control} value={navigation.kind} disabled={!page || loading}
              onValueChange={next => onKindChange(next as UsersKindFilter)}>
              {kindFilters.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
            </Select>}
          </FormField>
        </div>
      </div>
      <div className="visually-hidden" role="status">
        {loading ? "Loading users…" : failure ? "The user directory failed to load."
          : items.length + " of " + (page?.total_size ?? 0) + " users shown."}
      </div>
      {!failure && loading && <Skeleton label="Loading users…" />}
      {!failure && !loading && page && (items.length ? <>
        <div className="columns">
          <span>
            <Button className="users-sort" onClick={() => onSortChange(navigation.sort === "name-asc" ? "name-desc" : "name-asc")}
              aria-label={navigation.sort === "name-asc" ? "Sort by name, ascending" : "Sort by name, descending"}>
              Name<span aria-hidden="true">{navigation.sort === "name-asc" ? "↑" : "↓"}</span>
            </Button>
          </span>
          <span>Account</span><span>Admin</span><span>Projects created</span>
          <span>Last sign-in</span><span>Status</span><span />
        </div>
        <ul role="list" aria-label="Users">
          {items.map(user => <UserRow key={user.id} user={user} now={now} pending={pending}
            onOpenDialog={openDialog} />)}
        </ul>
      </> : <EmptyState
        message={navigation.filter || navigation.kind !== "all" ? "No users match this filter." : "No users yet."}
        action={navigation.filter || navigation.kind !== "all" ? <Button onClick={() => {
          onFilter("");
          onKindChange("all");
        }}>Clear filters</Button> : undefined} />)}
      <footer>
        <FormField id="users-page-size" label="Rows per page">
          {control => <Select {...control} value={navigation.pageSize} disabled={!page || loading}
            onValueChange={next => onPageSize(Number(next))}>
            {pageSizes.map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
          </Select>}
        </FormField>
        <span role="status">
          {page ? first + "–" + last + " of " + page.total_size + " · Page " + navigation.number : ""}
        </span>
        <Button aria-disabled={!page || loading || navigation.number === 1} onClick={onPreviousPage}>Previous</Button>
        <Button aria-disabled={loading || !page?.next_page_token} onClick={onNextPage}>Next</Button>
      </footer>
    </section>}

    <FormDialog open={dialog?.kind === "create"} onOpenChange={open => { if (!open) openDialog(null); }}
      title="Create local user" subtitle="Local accounts always work, even while SSO is down."
      messages={mutationFailure?.action === "create" ? mutationFailure.messages : undefined}
      pending={createPending} pendingLabel="Creating…" submitLabel="Create user" onSubmit={submitCreate}>
      <FormField id="users-create-username" label="Username" hint="Lowercase letters, digits and dashes."
        messages={fieldMessages("username")}>
        {control => <Input {...control} ref={node => { createRefs.current.username = node; }}
          value={createDraft.username} autoComplete="off"
          onChange={event => setCreateDraft({ ...createDraft, username: event.target.value })}
          onBlur={() => blurField("username", createDraft)} />}
      </FormField>
      <FormField id="users-create-display-name" label="Display name" messages={fieldMessages("displayName")}>
        {control => <Input {...control} ref={node => { createRefs.current.displayName = node; }}
          value={createDraft.displayName} autoComplete="off"
          onChange={event => setCreateDraft({ ...createDraft, displayName: event.target.value })}
          onBlur={() => blurField("displayName", createDraft)} />}
      </FormField>
      <FormField id="users-create-email" label="Email" hint="Optional. Used for account notices."
        messages={fieldMessages("email")}>
        {control => <Input {...control} ref={node => { createRefs.current.email = node; }} type="email"
          value={createDraft.email} autoComplete="off"
          onChange={event => setCreateDraft({ ...createDraft, email: event.target.value })}
          onBlur={() => blurField("email", createDraft)} />}
      </FormField>
      <FormField id="users-create-password" label="Password" hint={createPasswordHint}
        messages={fieldMessages("password")}>
        {control => <Input {...control} ref={node => { createRefs.current.password = node; }} type="password"
          value={createDraft.password} autoComplete="new-password"
          onChange={event => setCreateDraft({ ...createDraft, password: event.target.value })}
          onBlur={() => blurField("password", createDraft)} />}
      </FormField>
      <FormField id="users-create-max-projects" label="Project limit" hint="Empty: use the default, 5."
        messages={fieldMessages("maxProjects")}>
        {control => <Input {...control} ref={node => { createRefs.current.maxProjects = node; }} inputMode="numeric"
          value={createDraft.maxProjects} autoComplete="off"
          onChange={event => setCreateDraft({ ...createDraft, maxProjects: event.target.value })}
          onBlur={() => blurField("maxProjects", createDraft)} />}
      </FormField>
      <Label className="users-check" htmlFor="users-create-admin">
        <Checkbox id="users-create-admin" checked={createDraft.isAdmin}
          onCheckedChange={next => setCreateDraft({ ...createDraft, isAdmin: next === true })} />
        Administrator
      </Label>
      <p className="users-dialog-helper">{createUserHelper(createDraft.username)}</p>
    </FormDialog>

    {isAdmin && dialog?.kind === "edit-account" && <EditUserPage
      key={dialog.user.id} userId={dialog.user.id} name={dialog.user.display_name}
      onClose={() => openDialog(null)} onSaved={() => {
        restoreFocus.current = () => focusElement(heading.current);
        openDialog(null);
        onRefresh();
      }}
    />}

    {dialog?.kind === "edit" && <FormDialog open onOpenChange={open => { if (!open) openDialog(null); }}
      title={"Edit " + dialog.user.display_name}
      subtitle={kindLabels[dialog.user.kind] + " account · " + dialog.user.username}
      messages={mutationFailure?.action === "edit" && mutationFailure.userId === dialog.user.id
        ? mutationFailure.messages : undefined}
      pending={editPending} pendingLabel="Saving…" submitLabel="Save"
      onSubmit={() => submitEdit(dialog.user)}>
      <FormField id="users-edit-display-name" label="Display name"
        messages={fieldMessages("displayName")}>
        {control => <Input {...control} ref={node => { createRefs.current.displayName = node; }}
          value={editDraft.displayName} autoComplete="off"
          onChange={event => setEditDraft({ ...editDraft, displayName: event.target.value })}
          onBlur={() => blurField("displayName", createDraftOfEdit(editDraft))} />}
      </FormField>
      <FormField id="users-edit-email" label="Email" hint="Empty: remove the stored address."
        messages={fieldMessages("email")}>
        {control => <Input {...control} ref={node => { createRefs.current.email = node; }} type="email"
          value={editDraft.email} autoComplete="off"
          onChange={event => setEditDraft({ ...editDraft, email: event.target.value })}
          onBlur={() => blurField("email", createDraftOfEdit(editDraft))} />}
      </FormField>
      <FormField id="users-edit-max-projects" label="Project limit"
        hint={"Empty: use the default, 5. " + dialog.user.display_name + " has created " + (dialog.user.projects_created ?? 0) + (dialog.user.max_projects == null ? "." : " of " + dialog.user.max_projects + ".")}
        messages={fieldMessages("maxProjects")}>
        {control => <Input {...control} ref={node => { createRefs.current.maxProjects = node; }} inputMode="numeric"
          value={editDraft.maxProjects} autoComplete="off"
          onChange={event => setEditDraft({ ...editDraft, maxProjects: event.target.value })}
          onBlur={() => blurField("maxProjects", createDraftOfEdit(editDraft))} />}
      </FormField>
    </FormDialog>}

    {dialog?.kind === "reset" && <ResetPasswordDrawer user={dialog.user} pending={resetPending}
      messages={mutationFailure?.action === "reset" && mutationFailure.userId === dialog.user.id
        ? mutationFailure.messages : undefined}
      passwordMessages={[
        ...(mutationFailure?.action === "reset" && mutationFailure.userId === dialog.user.id
          ? mutationFailure.fields?.password ?? [] : []),
        ...(resetTouched.has("password") ? resetErrors.password ?? [] : []),
      ]}
      confirmMessages={resetTouched.has("confirm") ? resetErrors.confirm ?? [] : []}
      password={resetPassword} confirm={resetConfirm}
      onPasswordChange={setResetPassword} onConfirmChange={setResetConfirm}
      onBlurField={blurResetField}
      onSubmit={() => submitReset(dialog.user)} onCancel={() => openDialog(null)}
      passwordRef={resetRef} confirmRef={confirmRef} />}


    {disableTarget && <DisableAccount user={disableTarget} kindLabel={kindLabels[disableTarget.kind]}
      pending={pending?.action === "disable" && pending.userId === disableTarget.id} messages={disableFailure?.messages}
      recovery={disableFailure?.disableRecovery}
      onCancel={() => openDialog(null)} onSubmit={() => {
        void submit(async () => {
          if (await onSetDisabled(disableTarget, true)) openDialog(null);
        });
      }} />}

    {dialog?.kind === "disable" && dialog.user.disabled && <ConfirmDialog trigger={<ConfirmAnchor
      label={"Disable confirmation for " + dialog.user.display_name} />} open
      onOpenChange={open => { if (!open) openDialog(null); }}
      title={"Enable " + dialog.user.display_name + "?"}
      description={dialog.user.display_name + " can sign in again with their existing account."}
      confirmLabel="Enable"
      pendingLabel="Enabling…"
      messages={mutationFailure?.action === "disable" && mutationFailure.userId === dialog.user.id
        ? mutationFailure.messages ?? [] : []}
      onConfirm={() => new Promise<void>(resolve => {
        watchSettled("disable", dialog.user.id);
        confirmSettled.current["disable:" + dialog.user.id] = resolve;
        onSetDisabled(dialog.user, false);
      })}
      onConfirmError={() => openDialog(null)} />}

    {deleteTarget && <DeleteAccount user={deleteTarget} kindLabel={kindLabels[deleteTarget.kind]}
      pending={pending?.action === "delete" && pending.userId === deleteTarget.id} messages={deleteFailure?.messages}
      recovery={deleteFailure?.deleteRecovery}
      onCancel={() => openDialog(null)} onSubmit={() => {
        watchSettled("delete", deleteTarget.id);
        void submit(async () => {
          if (await onDelete(deleteTarget)) openDialog(null);
        });
      }} />}

  </RouteShell>;
}

