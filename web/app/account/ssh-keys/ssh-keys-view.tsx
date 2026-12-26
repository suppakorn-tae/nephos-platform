// Renders G15: the self SSH key directory with filter, sort, paging, the G27 row actions,
// the G16 add-key drawer, the G20 detail drawer and the G21 remove confirmation.
// Typed props and callbacks only; the owner supplies every read and mutation.
import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state.tsx";
import { FormField } from "../../../components/forms/form-field.tsx";
import { RouteShell } from "../../../components/route-shell.tsx";
import { Button } from "../../../components/ui/button.tsx";
import { ConfirmDialog } from "../../../components/ui/confirm-dialog.tsx";
import type { SshKey, SshKeyList } from "../../../data/contract.ts";
import { AddSshKeyView, type SshKeyAddDraft, type SshKeyAddFailure } from "./add-ssh-key-view.tsx";
import "./ssh-keys.css";

export type SshKeysSort = "name-asc" | "name-desc";
export type SshKeysNavigation = { filter: string; number: number; pageSize: number; sort: SshKeysSort };
export type SshKeysReadFailure = { title: string; instruction: string; requestId?: string };
/** Set by the owner while the conditional delete is in flight so the row shows its pending state. */
export type SshKeysPending = { action: "delete"; keyId: string } | null;
/** Owner-mapped messages for the remove confirmation whose key matches; keeps the dialog on failure. */
export type SshKeysMutationFailure = { action: "delete"; keyId: string; messages: readonly string[] } | null;
/** One key plus its concurrency tag; the drawer renders it and the delete sends the tag back. */
export type SshKeyDetail = SshKey & { etag?: string };
export type SshKeyDetailState =
  | { kind: "closed" }
  | { kind: "loading"; key: SshKey }
  | { kind: "ready"; key: SshKeyDetail }
  | { kind: "error"; key: SshKey; failure: SshKeysReadFailure };

export type SshKeysViewProps = {
  /** The owner's current listSshKeys page; undefined while the first read runs or failed. */
  page?: SshKeyList;
  navigation: SshKeysNavigation;
  loading: boolean;
  failure?: SshKeysReadFailure | null;
  /** True after a 412 refresh: the list moved on and the user reviews before removing again. */
  reviewNotice: boolean;
  pending?: SshKeysPending;
  mutationFailure?: SshKeysMutationFailure;
  detail: SshKeyDetailState;
  /** G16 drawer state owned by the owner; the drawer mounts only while open. */
  addOpen: boolean;
  addPending?: boolean;
  addFailure?: SshKeyAddFailure;
  onOpenAdd: () => void;
  onCloseAdd: () => void;
  /** Emitted with the validated G16 draft; the owner sends createSshKey. */
  onCreateKey: (draft: SshKeyAddDraft) => void;
  onViewKey: (key: SshKey) => void;
  onCloseDetail: () => void;
  onCopyKey: (key: SshKey) => void;
  /** Emitted once the remove confirmation settles; the owner sends deleteSshKey. */
  onRemove: (key: SshKey) => void;
  onFilter: (value: string) => void;
  onSortChange: (sort: SshKeysSort) => void;
  onPageSize: (size: number) => void;
  onRefresh: () => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
  onDismissReview: () => void;
};

const pageSizes: readonly number[] = [10, 25, 50, 100];

function sameLocalDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// Mirrors the design copy: "2 Oct 2026" for the added column.
function addedLabel(value: string) {
  const date = new Date(value);
  const day = new Intl.DateTimeFormat(undefined, { day: "numeric" }).format(date);
  const month = new Intl.DateTimeFormat(undefined, { month: "short" }).format(date);
  return day + " " + month + " " + date.getFullYear();
}

// The contract carries no host for the last use, so the label stays relative: "Today",
// "3 days ago" or a plain date. "Never" replaces a missing reading.
function lastUsedLabel(value: string | null | undefined, now: Date) {
  if (!value) return "Never";
  const date = new Date(value);
  if (sameLocalDay(date, now)) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameLocalDay(date, yesterday)) return "Yesterday";
  const startOf = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(date)) / 86_400_000);
  return days > 0 && days <= 6 ? days + " days ago" : addedLabel(value);
}

function kebabIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="12" cy="5" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="12" cy="19" r="1.6" />
  </svg>;
}

type MenuTarget = { key: SshKey; trigger: HTMLButtonElement; panel: HTMLDivElement } | null;

type RowProps = {
  entry: SshKey;
  now: Date;
  pending: SshKeysPending;
  rowTriggers: RefObject<Record<string, HTMLButtonElement | null>>;
  onOpenMenu: (menu: MenuTarget) => void;
  onViewKey: (key: SshKey) => void;
  onCopyKey: (key: SshKey) => void;
  onRemoveTarget: (key: SshKey) => void;
};

// One row of the directory: identity, readings and its G27 action menu.
function SshKeyRow({ entry, now, pending, rowTriggers, onOpenMenu, onViewKey, onCopyKey, onRemoveTarget }: RowProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = "ssh-keys-row-menu-" + entry.id;
  // hidePopover lands its toggle event late; the flag stops that close from stealing focus
  // back to the trigger after a dialog or drawer has already taken it.
  const actClose = useRef(false);

  // Opening a dialog or the drawer hands focus over to it; the row trigger stays the restore target.
  function act(run: () => void) {
    actClose.current = true;
    trigger.current?.focus();
    panel.current?.hidePopover();
    setMenuOpen(false);
    run();
  }

  return <li>
    <div><span className="ssh-keys-label" aria-hidden="true">Name</span><strong>{entry.name}</strong></div>
    <div><span className="ssh-keys-label" aria-hidden="true">Type</span>
      <span>{entry.type ?? "Unknown"}</span></div>
    <div><span className="ssh-keys-label" aria-hidden="true">Fingerprint</span>
      <span className="ssh-keys-fingerprint">{entry.fingerprint}</span></div>
    <div><span className="ssh-keys-label" aria-hidden="true">Added</span>
      <time dateTime={entry.created_at}>{addedLabel(entry.created_at)}</time></div>
    <div><span className="ssh-keys-label" aria-hidden="true">Last used</span>
      <time dateTime={entry.last_used_at ?? undefined}>{lastUsedLabel(entry.last_used_at, now)}</time></div>
    <div className="ssh-keys-row-actions">
      <Button ref={node => { trigger.current = node; rowTriggers.current[entry.id] = node; }}
        className="ssh-keys-row-menu-trigger" aria-label={"Actions for " + entry.name}
        aria-haspopup="menu" aria-expanded={menuOpen} aria-controls={menuId} popoverTarget={menuId}
        disabled={pending?.keyId === entry.id && !!pending}
        onClick={() => onOpenMenu({ key: entry, trigger: trigger.current!, panel: panel.current! })}>
        {kebabIcon()}
      </Button>
      <div id={menuId} ref={panel} className="ssh-keys-row-menu" popover="auto" role="menu"
        aria-label={"Actions for " + entry.name}
        onToggle={event => {
          const opened = event.newState === "open";
          setMenuOpen(opened);
          if (opened) {
            const rect = trigger.current?.getBoundingClientRect();
            if (rect) {
              panel.current?.style.setProperty("--menu-top", (rect.bottom + 4) + "px");
              panel.current?.style.setProperty("--menu-left", Math.max(8, rect.right - 200) + "px");
            }
            panel.current?.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus();
          } else if (actClose.current) {
            actClose.current = false;
          } else {
            trigger.current?.focus();
          }
        }}>
        <Button role="menuitem" onClick={() => act(() => onViewKey(entry))}>View key</Button>
        <Button role="menuitem" onClick={() => act(() => onCopyKey(entry))}>Copy public key</Button>
        <Button role="menuitem" className="ssh-keys-menu-danger"
          onClick={() => act(() => onRemoveTarget(entry))}>Remove key</Button>
      </div>
    </div>
  </li>;
}

// Off-flow anchor that keeps ConfirmDialog's focus-restore target inside its row.
function ConfirmAnchor({ label }: { label: string }) {
  return <button type="button" tabIndex={-1} className="visually-hidden" aria-label={label} />;
}

const focusableSelector = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

// G20: the right-hand detail drawer. It takes focus on open and hands it back on exit.
function SshKeyDetailDrawer({ detail, onClose, onRetry }: {
  detail: Exclude<SshKeyDetailState, { kind: "closed" }>;
  onClose: () => void;
  onRetry: (key: SshKey) => void;
}) {
  const id = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.focus();
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  // Only visible, enabled controls take part in the trap while the drawer is open.
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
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

  return <>
    <div className="ssh-keys-overlay" aria-hidden="true" onClick={onClose} />
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`}
      tabIndex={-1} className="ssh-keys-drawer" onKeyDown={onKeyDown}>
      <header className="ssh-keys-drawer-header">
        <div>
          <h2 id={`${id}-title`}>SSH key details</h2>
          <p className="ssh-keys-drawer-subtitle">Personal SSH keys</p>
        </div>
        <button type="button" className="ssh-keys-drawer-close" aria-label="Close" onClick={onClose}>
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M2.5 2.5l9 9M11.5 2.5l-9 9" stroke="currentColor" strokeWidth="1.5"
              strokeLinecap="round" />
          </svg>
        </button>
      </header>
      <div className="ssh-keys-drawer-body">
        {detail.kind === "loading" && <Skeleton label="Loading SSH key…" />}
        {detail.kind === "error" && <ErrorState {...detail.failure}
          action={<Button onClick={() => onRetry(detail.key)}>Retry</Button>} />}
        {detail.kind === "ready" && <>
          <dl className="ssh-keys-rows">
            <dt>Name</dt><dd data-strong="true">{detail.key.name}</dd>
            <dt>Key type</dt><dd>{detail.key.type ?? "Unknown"}</dd>
            <dt>Fingerprint</dt><dd className="ssh-keys-fingerprint">{detail.key.fingerprint}</dd>
            <dt>Added</dt><dd>{addedLabel(detail.key.created_at)}</dd>
            <dt>Last used</dt><dd>{lastUsedLabel(detail.key.last_used_at, new Date())}</dd>
          </dl>
          <section className="ssh-keys-next" aria-labelledby={`${id}-next`}>
            <h3 id={`${id}-next`}>Next step</h3>
            <p>This key is available when you create an Orb. Nephos keeps only the public key.</p>
          </section>
        </>}
      </div>
      <footer className="ssh-keys-drawer-footer">
        <Button onClick={onClose}>Close</Button>
      </footer>
    </div>
  </>;
}

export function SshKeysView({
  page, navigation, loading, failure = null, reviewNotice, pending = null, mutationFailure = null,
  detail, addOpen, addPending = false, addFailure = null, onOpenAdd, onCloseAdd, onCreateKey,
  onViewKey, onCloseDetail, onCopyKey, onRemove, onFilter, onSortChange, onPageSize,
  onRefresh, onPreviousPage, onNextPage, onDismissReview,
}: SshKeysViewProps) {
  const [removeTarget, setRemoveTarget] = useState<SshKey | null>(null);
  const [menu, setMenu] = useState<MenuTarget>(null);
  const rowTriggers = useRef<Record<string, HTMLButtonElement | null>>({});
  const restoreFocus = useRef<(() => void) | null>(null);
  const confirmSettled = useRef<Record<string, () => void>>({});
  const settle = useRef<SshKeysPending>(null);
  const targetRef = useRef<SshKey | null>(null);
  const now = new Date();

  useEffect(() => { targetRef.current = removeTarget; }, [removeTarget]);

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

  // The owner clears pending when the delete settles: close the confirmation on success,
  // keep it on failure so the mapped messages stay beside the controls.
  useEffect(() => {
    const previous = settle.current;
    settle.current = pending;
    if (!previous || pending) return;
    const failed = mutationFailure?.action === previous.action && mutationFailure.keyId === previous.keyId;
    const settleKey = previous.action + ":" + previous.keyId;
    confirmSettled.current[settleKey]?.();
    delete confirmSettled.current[settleKey];
    if (failed) return;
    if (targetRef.current?.id === previous.keyId) {
      setRemoveTarget(null);
      scheduleRestore();
    }
  }, [pending, mutationFailure]);

  // Outside pointerdown dismisses the row menu without stealing item clicks.
  useEffect(() => {
    if (!menu) return;
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menu.panel.contains(target) || menu.trigger.contains(target)) return;
      menu.panel.hidePopover();
      setMenu(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menu]);

  function openRemove(key: SshKey) {
    restoreFocus.current = () => focusElement(rowTriggers.current[key.id] ?? null);
    setRemoveTarget(key);
  }

  // Cancel and Escape close without a write: hand focus back to the row trigger, as the
  // menu pattern expects, instead of leaving it on the dialog's off-flow anchor.
  function closeRemove() {
    scheduleRestore();
    setRemoveTarget(null);
  }

  const items = page?.items ?? [];
  const first = (navigation.number - 1) * navigation.pageSize + 1;
  const last = page ? Math.min(navigation.number * navigation.pageSize, page.total_size) : first - 1;

  return <RouteShell scope="public" className="ssh-keys-main">
    <header className="ssh-keys-header">
      <h1>SSH keys</h1>
      {/* G16 opens from this entry; the owner owns the createSshKey mutation. */}
      <Button variant="primary" onClick={onOpenAdd}>+ Add SSH key</Button>
    </header>
    <p>Public keys you can put on new Orbs. Nephos never stores a private key.</p>
    {reviewNotice && <Alert tone="warning" className="ssh-keys-review"
      action={<Button onClick={onDismissReview}>Dismiss</Button>}>
      <strong>Your SSH keys changed since you loaded this page.</strong> Review the refreshed list,
      then remove a key again to continue.
    </Alert>}
    {failure && <ErrorState {...failure} action={<Button onClick={onRefresh}>Retry</Button>} />}
    <section aria-label="SSH keys">
      <div className="panel-heading">
        <h2>SSH keys{page && <span> ({page.total_size})</span>}</h2>
      </div>
      <div className="tools">
        <div className="filter">
          <FormField id="ssh-keys-filter" label="Filter keys">
            {control => <input {...control} type="search" placeholder="Filter keys"
              maxLength={128} value={navigation.filter} onChange={event => onFilter(event.target.value)} />}
          </FormField>
        </div>
      </div>
      <div className="visually-hidden" role="status">
        {loading ? "Loading SSH keys…" : failure ? "The SSH key list failed to load."
          : items.length + " of " + (page?.total_size ?? 0) + " keys shown."}
      </div>
      {!failure && loading && <Skeleton label="Loading SSH keys…" />}
      {!failure && !loading && page && (items.length ? <>
        <div className="columns">
          <span>
            <Button className="ssh-keys-sort"
              onClick={() => onSortChange(navigation.sort === "name-asc" ? "name-desc" : "name-asc")}
              aria-label={navigation.sort === "name-asc" ? "Sort by name, ascending" : "Sort by name, descending"}>
              Name<span aria-hidden="true">{navigation.sort === "name-asc" ? "↑" : "↓"}</span>
            </Button>
          </span>
          <span>Type</span><span>Fingerprint</span><span>Added</span><span>Last used</span><span />
        </div>
        <ul role="list" aria-label="SSH keys">
          {items.map(key => <SshKeyRow key={key.id} entry={key} now={now} pending={pending}
            rowTriggers={rowTriggers} onOpenMenu={setMenu} onViewKey={onViewKey} onCopyKey={onCopyKey}
            onRemoveTarget={openRemove} />)}
        </ul>
      </> : <EmptyState
        message={navigation.filter ? "No keys match this filter." : "No SSH keys yet."}
        action={navigation.filter ? <Button onClick={() => onFilter("")}>Clear filters</Button> : undefined} />)}
      <footer>
        <FormField id="ssh-keys-page-size" label="Rows per page">
          {control => <select {...control} value={navigation.pageSize} disabled={!page || loading}
            onChange={event => onPageSize(Number(event.target.value))}>
            {pageSizes.map(size => <option key={size}>{size}</option>)}
          </select>}
        </FormField>
        <span role="status">
          {page ? first + "–" + last + " of " + page.total_size + " · Page " + navigation.number : ""}
        </span>
        <Button aria-disabled={!page || loading || navigation.number === 1} onClick={onPreviousPage}>Previous</Button>
        <Button aria-disabled={loading || !page?.next_page_token} onClick={onNextPage}>Next</Button>
      </footer>
    </section>

    {detail.kind !== "closed" && <SshKeyDetailDrawer detail={detail} onClose={onCloseDetail} onRetry={onViewKey} />}

    {addOpen && <AddSshKeyView pending={addPending} failure={addFailure}
      onClose={onCloseAdd} onSubmit={onCreateKey} />}

    {removeTarget && <ConfirmDialog trigger={<ConfirmAnchor
      label={"Remove confirmation for " + removeTarget.name} />} open
      onOpenChange={open => { if (!open) closeRemove(); }}
      title={"Remove " + removeTarget.name + " from saved keys?"}
      description="New Orbs will no longer offer this key. Remove it from existing guests separately if you want to revoke access there."
      confirmLabel="Remove key" pendingLabel="Removing…" destructive
      messages={mutationFailure?.action === "delete" && mutationFailure.keyId === removeTarget.id
        ? mutationFailure.messages : []}
      onConfirm={() => new Promise<void>(resolve => {
        confirmSettled.current["delete:" + removeTarget.id] = resolve;
        onRemove(removeTarget);
      })}
      onConfirmError={() => setRemoveTarget(null)} />}
  </RouteShell>;
}
