// Renders the member directory, role management menus and confirmation dialogs.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Input } from "../../../components/ui/input.tsx";
import * as AlertDialog from "../../../components/ui/alert-dialog.tsx";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state.tsx";
import { Alert } from "../../../components/feedback/alert.tsx";
import { FormField } from "../../../components/forms/form-field.tsx";
import { ValidationMessage } from "../../../components/forms/validation-message.tsx";
import { RouteShell } from "../../../components/route-shell.tsx";
import { Button } from "../../../components/ui/button.tsx";
import { StatusBadge } from "../../../components/ui/status-badge.tsx";
import type { Member, MemberList, Role } from "../../../data/contract.ts";
import { AddMemberEntry } from "./add-member/add-member.tsx";
import "./members.css";

export type MembersRoleFilter = "all" | Role;
export type MembersSort = "name-asc" | "name-desc";
export type MembersNavigation = {
  filter: string;
  role: MembersRoleFilter;
  number: number;
  pageSize: number;
  sort: MembersSort;
};
export type MembersReadFailure = { title: string; instruction: string; requestId?: string };
/** The route resolves the project scope from the query; a missing scope stays an empty state. */
export type MembersSelection = { kind: "selected"; projectId: string } | { kind: "missing" };
export type MemberAction = "role" | "remove";
export type MemberDraft = { kind: MemberAction; member: Member; role: Role };
export type MembersActions = {
  canManage: boolean;
  draft?: MemberDraft;
  pending: boolean;
  canSubmit: boolean;
  messages: readonly string[];
  lastOwner?: { owner?: Member; role: Role };
  onCloseLastOwner: () => void;
  onOpenRemove: (member: Member) => void;
  onClose: () => void;
  onChangeRole: (member: Member, role: Role) => void;
  onConfirm: () => Promise<void>;
};

export type MembersViewProps = {
  selection: MembersSelection;
  /** Project name for the copy; undefined while the identity read runs or failed. */
  projectName?: string;
  /** The owner's current listMembers page; undefined while the first read runs or failed. */
  page?: MemberList;
  navigation: MembersNavigation;
  loading: boolean;
  failure?: MembersReadFailure | null;
  actions?: MembersActions;
  onFilter: (value: string) => void;
  onRoleChange: (role: MembersRoleFilter) => void;
  onSortChange: (sort: MembersSort) => void;
  onPageSize: (size: number) => void;
  onRefresh: () => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
};

const roleFilters: readonly { value: MembersRoleFilter; label: string }[] = [
  { value: "all", label: "All roles" },
  { value: "owner", label: "Owner" },
  { value: "member", label: "Member" },
  { value: "viewer", label: "Viewer" },
];
const kindLabels: Record<MemberList["items"][number]["account"]["kind"], string> = {
  local: "Local", sso: "SSO", iam: "IAM",
};
const kindVariants: Record<MemberList["items"][number]["account"]["kind"], "neutral" | "info" | "shared"> = {
  local: "neutral", sso: "info", iam: "shared",
};
const roleLabels: Record<Role, string> = { owner: "Owner", member: "Member", viewer: "Viewer" };
const roleOptions: readonly { role: Role; description: string }[] = [
  { role: "owner", description: "People, roles, quotas" },
  { role: "member", description: "Creates and uses resources" },
  { role: "viewer", description: "Read only" },
];
const pageSizes: readonly number[] = [10, 25, 50, 100];
// The design's "Now" label covers a member active within the last few minutes; the frozen
// test clock makes that boundary deterministic.
const nowMinutes = 5;

function sameLocalDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// Mirrors the design copy: "2 Oct 2026" for the Added column.
function addedLabel(value: string) {
  const date = new Date(value);
  const day = new Intl.DateTimeFormat(undefined, { day: "numeric" }).format(date);
  const month = new Intl.DateTimeFormat(undefined, { month: "short" }).format(date);
  return day + " " + month + " " + date.getFullYear();
}

// Mirrors the design copy: "Now", "Today", "Yesterday", "3 days ago", then the plain date.
// "Never" replaces a missing reading.
function lastActiveLabel(value: string | null | undefined, now: Date) {
  if (!value) return "Never";
  const date = new Date(value);
  const minutes = (now.getTime() - date.getTime()) / 60_000;
  if (minutes >= 0 && minutes < nowMinutes) return "Now";
  if (sameLocalDay(date, now)) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameLocalDay(date, yesterday)) return "Yesterday";
  const startOf = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(date)) / 86_400_000);
  return days > 0 && days <= 6 ? days + " days ago" : addedLabel(value);
}

// The spec's role cards explain what each role may do inside the project.
function legendEntries(name: string) {
  return [
    { role: "Owner", text: "Everything a member can do, plus people, roles, quotas and deleting " + name + "." },
    { role: "Member", text: "Creates, uses and deletes Orbs, disks and networks in " + name + "." },
    { role: "Viewer", text: "Sees everything in " + name + " and changes nothing." },
  ];
}

function placeRoleMenu(anchor: HTMLButtonElement, menu: HTMLDivElement) {
  const rect = anchor.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  const below = rect.bottom + 4;
  const menuHeight = menu.scrollHeight + menu.offsetHeight - menu.clientHeight;
  const spaceBelow = clientHeight - below - 8;
  const spaceAbove = rect.top - 12;
  const above = menuHeight > spaceBelow && spaceAbove > spaceBelow;
  menu.style.maxHeight = Math.max(0, above ? spaceAbove : spaceBelow) + "px";
  menu.style.top = Math.max(8, above ? rect.top - menu.offsetHeight - 4 : below) + "px";
  menu.style.left = Math.max(8, Math.min(rect.left, clientWidth - menu.offsetWidth - 8)) + "px";
}

function MemberRow({ member, now, projectName, actions, onAction, feedback }: {
  member: Member;
  now: Date;
  projectName: string;
  actions?: MembersActions;
  onAction: (trigger: HTMLButtonElement) => void;
  feedback?: ReactNode;
}) {
  const control = useRef<HTMLButtonElement>(null);
  const invoker = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const canManage = actions?.canManage;
  const pending = actions?.pending && actions.draft?.kind === "role" &&
    actions.draft.member.account.id === member.account.id;
  const menuId = "member-menu-" + member.account.id;
  const name = member.account.display_name;
  const unavailable = "Refresh the member list to get the current role version.";

  useEffect(() => {
    if (!open) return;
    function placeMenu() {
      const menu = panel.current;
      const anchor = control.current;
      if (anchor && menu?.matches(":popover-open")) placeRoleMenu(anchor, menu);
    }
    window.addEventListener("resize", placeMenu);
    window.addEventListener("scroll", placeMenu, true);
    return () => {
      window.removeEventListener("resize", placeMenu);
      window.removeEventListener("scroll", placeMenu, true);
    };
  }, [open]);

  function closeMenu() {
    panel.current?.hidePopover();
    invoker.current?.focus();
  }

  function remove(trigger: HTMLButtonElement) {
    onAction(trigger);
    actions?.onOpenRemove(member);
  }

  const menuTrigger = {
    "aria-haspopup": "menu",
    "aria-expanded": open,
    "aria-controls": menuId,
    "aria-disabled": actions?.pending,
    popoverTarget: menuId,
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      if (!panel.current?.matches(":popover-open")) invoker.current = event.currentTarget;
    },
  } as const;

  return <li>
    <div><span className="members-label" aria-hidden="true">Name</span>
      <span className="members-name">{name}<small>{member.account.username}</small></span></div>
    <div><span className="members-label" aria-hidden="true">Account</span>
      <StatusBadge variant={kindVariants[member.account.kind]}>{kindLabels[member.account.kind]}</StatusBadge></div>
    <div><span className="members-label" aria-hidden="true">Role</span>
      {canManage ? <>
        <Button {...menuTrigger} ref={control} className="members-role-trigger"
          aria-label={pending ? `Changing role for ${name}` : `Role for ${name}: ${roleLabels[member.role]}`}
          pending={pending} pendingLabel="Changing…">
          {roleLabels[member.role]}
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="m4 6 4 4 4-4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Button>
        <div id={menuId} ref={panel} className="members-row-menu" popover="auto" role="menu"
          aria-label={`Change role for ${name}`} onToggle={event => {
            const opened = event.newState === "open";
            setOpen(opened);
            if (opened && control.current) {
              placeRoleMenu(control.current, event.currentTarget);
              event.currentTarget.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
            }
          }}
          onKeyDown={event => {
            if (event.key === "Escape" || event.key === "Tab") {
              if (event.key === "Escape") event.preventDefault();
              closeMenu();
            } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
              event.preventDefault();
              const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
              const index = items.findIndex(item => item === event.target);
              const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
                : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
              items[next]?.focus();
            }
          }}>
          {roleOptions.map(({ role, description }) => {
            const checked = role === member.role;
            const descriptionId = menuId + "-" + role;
            return <Button key={role} role="menuitemradio" tabIndex={-1}
              aria-label={roleLabels[role]} aria-describedby={descriptionId}
              aria-checked={checked} aria-disabled={actions.pending || (!checked && !member.etag)}
              title={!checked && !member.etag ? unavailable : undefined}
              onClick={() => {
                closeMenu();
                if (checked || !control.current) return;
                onAction(control.current);
                actions.onChangeRole(member, role);
              }}>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                {checked && <path d="m3.5 8 3 3 6-6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />}
              </svg>
              <span>{roleLabels[role]}<small id={descriptionId}>{description}</small></span>
            </Button>;
          })}
          <div className="members-menu-separator" role="separator" />
          <Button role="menuitem" tabIndex={-1} className="members-menu-remove" aria-disabled={actions.pending}
            onClick={() => {
              closeMenu();
              if (invoker.current) remove(invoker.current);
            }}>Remove from {projectName}</Button>
        </div>
      </> : <span>{roleLabels[member.role]}</span>}
    </div>
    <div><span className="members-label" aria-hidden="true">Added</span>
      <time dateTime={member.added_at}>{addedLabel(member.added_at)}</time></div>
    <div><span className="members-label" aria-hidden="true">Last active</span>
      <time dateTime={member.last_active_at ?? undefined}>{lastActiveLabel(member.last_active_at, now)}</time></div>
    {canManage && <div className="members-row-actions">
      <Button {...menuTrigger} className="members-inline-action" aria-label={`Change role for ${name}`}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m14 6 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z" />
        </svg>
        Change role
      </Button>
      <Button className="members-inline-action members-menu-remove" aria-label={`Remove ${name}`}
        aria-disabled={actions.pending} onClick={event => remove(event.currentTarget)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7" />
        </svg>
        Remove
      </Button>
    </div>}
    {feedback}
  </li>;
}

function RemoveMemberDialog({ member, actions, projectName, onRestoreFocus }: {
  member: Member;
  actions: MembersActions;
  projectName: string;
  onRestoreFocus: () => void;
}) {
  const { pending, canSubmit, messages, onClose, onConfirm } = actions;
  return <AlertDialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="confirm-overlay" />
      <AlertDialog.Content className="confirm-dialog members-dialog"
        onCloseAutoFocus={event => { event.preventDefault(); onRestoreFocus(); }}
        onEscapeKeyDown={event => { if (pending) event.preventDefault(); }}>
        <AlertDialog.Title className="confirm-dialog-title">Remove from {projectName}</AlertDialog.Title>
        <AlertDialog.Description className="confirm-dialog-description members-dialog-identification">
          <strong>{member.account.display_name}</strong>
          <span>{member.account.username}</span>
          <span>This membership grants access to {projectName}. Removing it revokes that access.</span>
        </AlertDialog.Description>
        <form className="confirm-dialog-form" onSubmit={event => { event.preventDefault(); void onConfirm(); }}>
          <ValidationMessage scope="form" messages={messages} />
          <div className="confirm-dialog-actions">
            <AlertDialog.Cancel asChild><Button aria-disabled={pending}>Cancel</Button></AlertDialog.Cancel>
            <Button type="submit" variant="destructive"
              aria-disabled={!canSubmit} pending={pending} pendingLabel="Removing…">Remove member</Button>
          </div>
        </form>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}

function LastOwnerDrawer({ refusal, projectName, onClose }: {
  refusal: NonNullable<MembersActions["lastOwner"]>;
  projectName: string;
  onClose: (viewMembers: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const drawer = dialog.current!;
    drawer.showModal();
    return () => drawer.close();
  }, []);
  return <ModalDialog ref={dialog} className="add-member-drawer last-owner-drawer"
    aria-labelledby="last-owner-title" aria-describedby="last-owner-subtitle"
    onCancel={event => { event.preventDefault(); onClose(false); }}>
    <form onSubmit={event => event.preventDefault()}>
      <header className="add-member-header">
        <div><h2 id="last-owner-title">Last owner</h2>
          <p id="last-owner-subtitle">Project {projectName}</p></div>
        <Button className="add-member-close" aria-label="Close" onClick={() => onClose(false)}>
          <span aria-hidden="true">×</span>
        </Button>
      </header>
      <div className="add-member-body">
        <dl className="last-owner-summary">
          <dt>Project</dt><dd><strong>{projectName}</strong></dd>
          <dt>Current owner</dt><dd>{refusal.owner?.account.display_name ?? "Unavailable"}</dd>
          <dt>Requested role</dt><dd>{roleLabels[refusal.role]}</dd>
        </dl>
        <Alert tone="error" className="feedback-alert last-owner-alert">
          <strong>An owner is required</strong>
          <p>Promote another member to owner before changing the role of the last owner.</p>
        </Alert>
      </div>
      <div className="add-member-actions">
        <Button onClick={() => onClose(false)}>Close</Button>
        <Button variant="primary" onClick={() => onClose(true)}>View project members</Button>
      </div>
    </form>
  </ModalDialog>;
}

export function MembersView({
  selection, projectName, page, navigation, loading, failure = null, actions,
  onFilter, onRoleChange, onSortChange, onPageSize, onRefresh, onPreviousPage, onNextPage,
}: MembersViewProps) {
  const actionTrigger = useRef<HTMLButtonElement>(null);
  const filter = useRef<HTMLInputElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  const now = new Date();
  const name = projectName ?? "this project";
  const items = page?.items ?? [];
  const first = (navigation.number - 1) * navigation.pageSize + 1;
  const last = page ? Math.min(navigation.number * navigation.pageSize, page.total_size) : first - 1;
  const filtered = navigation.filter !== "" || navigation.role !== "all";
  const draft = actions?.draft;
  const pending = actions?.pending;

  function restoreFocus() {
    if (actionTrigger.current?.isConnected) actionTrigger.current.focus();
    else filter.current?.focus();
  }

  useEffect(() => {
    // A refreshed or updated role can move the focused row out of the current filter.
    if (!pending && actionTrigger.current && !actionTrigger.current.isConnected &&
      document.activeElement === document.body) {
      (retry.current ?? filter.current)?.focus();
    }
  }, [draft, page, pending]);

  const roleFeedback = draft?.kind === "role" && actions && actions.messages.length > 0
    ? <div className="members-role-feedback">
      <p><strong>{draft.member.account.display_name}</strong> · Current role: {roleLabels[draft.member.role]}
        {" · Requested role: "}{roleLabels[draft.role]}</p>
      <ValidationMessage scope="form" messages={actions.messages} />
      {actions.canSubmit && <Button ref={retry} pending={actions.pending} pendingLabel="Changing role…"
        onClick={() => {
          if (actionTrigger.current?.isConnected) actionTrigger.current.focus();
          void actions.onConfirm();
        }}>Retry role change</Button>}
      <Button aria-disabled={actions.pending} onClick={() => { restoreFocus(); actions.onClose(); }}>Dismiss</Button>
    </div> : null;

  return <RouteShell className="members-main">
    <header className="members-header">
      <nav aria-label="Breadcrumb" className="members-crumbs">
        <a href="/projects/">{projectName ?? "Project"}</a>
        <span aria-hidden="true">›</span>
        <span>Identity</span>
        <span aria-hidden="true">›</span>
        <span>Members</span>
      </nav>
      <h1>Members</h1>
    </header>
    <p>People in {name} and their roles. Only owners add people or change roles.</p>
    {failure && <ErrorState {...failure} action={<Button onClick={onRefresh}>Retry</Button>} />}
    {selection.kind === "missing" ? (
      <EmptyState message="Select a project to open its members."
        action={<a className="members-link" href="/projects/">Projects</a>} />
    ) : <>
      <section aria-label="Members">
        <div className="panel-heading">
          <h2>Members{page && <span> ({page.total_size})</span>}</h2>
          <fieldset className="members-add-entry" disabled={pending}>
            <AddMemberEntry key={selection.projectId} project={selection.projectId}
              projectName={name} onRefresh={onRefresh} />
          </fieldset>
        </div>
        <div className="tools">
          <div className="filter">
            <FormField id="members-filter" label="Filter members">
              {control => <Input {...control} ref={filter} type="search" placeholder="Filter members"
                maxLength={128} value={navigation.filter} disabled={pending}
                onChange={event => onFilter(event.target.value)} />}
            </FormField>
          </div>
          <div className="role">
            <FormField id="members-role" label="Role">
              {control => <Select {...control} value={navigation.role} disabled={!page || loading || pending}
                onValueChange={next => onRoleChange(next as MembersRoleFilter)}>
                {roleFilters.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
              </Select>}
            </FormField>
          </div>
        </div>
        <div className="visually-hidden" role="status">
          {loading ? "Loading members…" : failure ? "The member list failed to load."
            : items.length + " of " + (page?.total_size ?? 0) + " members shown."}
        </div>
        {roleFeedback && !items.some(member => member.account.id === draft?.member.account.id) && roleFeedback}
        {!failure && loading && <Skeleton label="Loading members…" />}
        {!failure && !loading && page && (items.length ? <>
          <div className="columns">
            <span>
              <Button className="members-sort" aria-disabled={pending}
                onClick={() => onSortChange(navigation.sort === "name-asc" ? "name-desc" : "name-asc")}
                aria-label={navigation.sort === "name-asc" ? "Sort by name, ascending" : "Sort by name, descending"}>
                Name<span aria-hidden="true">{navigation.sort === "name-asc" ? "↑" : "↓"}</span>
              </Button>
            </span>
            <span>Account</span><span>Role</span><span>Added</span><span>Last active</span>
            {actions?.canManage && <span className="visually-hidden">Actions</span>}
          </div>
          <ul className="members-list" role="list" aria-label="Members">
            {items.map(member => <MemberRow key={member.account.id} member={member} now={now} projectName={name}
              actions={actions} onAction={trigger => { actionTrigger.current = trigger; }}
              feedback={member.account.id === draft?.member.account.id ? roleFeedback : null} />)}
          </ul>
        </> : <EmptyState
          message={filtered ? "No members match this filter." : "No members yet."}
          action={filtered ? <Button aria-disabled={pending}
            onClick={() => { onFilter(""); onRoleChange("all"); }}>Clear filters</Button> : undefined} />)}
        <footer>
          <FormField id="members-page-size" label="Rows per page">
            {control => <Select {...control} value={navigation.pageSize} disabled={!page || loading || pending}
              onValueChange={next => onPageSize(Number(next))}>
              {pageSizes.map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
            </Select>}
          </FormField>
          <span role="status">
            {page ? first + "–" + last + " of " + page.total_size + " · Page " + navigation.number : ""}
          </span>
          <Button aria-disabled={pending || !page || loading || navigation.number === 1} onClick={onPreviousPage}>Previous</Button>
          <Button aria-disabled={pending || loading || !page?.next_page_token} onClick={onNextPage}>Next</Button>
        </footer>
      </section>
      {draft?.kind === "remove" && actions && <RemoveMemberDialog member={draft.member} actions={actions}
        projectName={name} onRestoreFocus={restoreFocus} />}
      {actions?.lastOwner && <LastOwnerDrawer refusal={actions.lastOwner} projectName={name} onClose={viewMembers => {
        actions.onCloseLastOwner();
        requestAnimationFrame(() => { if (viewMembers) filter.current?.focus(); else restoreFocus(); });
      }} />}
      <section className="members-legend" aria-label="Roles">
        {legendEntries(name).map(entry => <div className="members-legend-card" key={entry.role}>
          <h2>{entry.role}</h2>
          <p>{entry.text}</p>
        </div>)}
        <p className="members-legend-note">SSO users get their role here too. Nephos never reads roles from SSO groups.</p>
      </section>
    </>}
  </RouteShell>;
}
