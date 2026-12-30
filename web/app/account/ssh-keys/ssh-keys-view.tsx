// Renders G15: the self SSH key directory with filter, sort, paging, the G27 row actions,
// the G16 add-key drawer, the G20 detail drawer and the G21 remove confirmation.
// Typed props and callbacks only; the owner supplies every read and mutation.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { useId, useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent } from "react";
import { Alert } from "../../../components/feedback/alert.tsx";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state.tsx";
import { FormField } from "../../../components/forms/form-field.tsx";
import { RouteShell } from "../../../components/route-shell.tsx";
import { Button } from "../../../components/ui/button.tsx";
import type { SshKey, SshKeyList } from "../../../data/contract.ts";
import { RemoveSshKeyView } from "./remove-ssh-key-view.tsx";
import { AddSshKeyView, type SshKeyAddDraft, type SshKeyAddFailure } from "./add-ssh-key-view.tsx";
import { SshKeyActions } from "./ssh-key-actions.tsx";
import "./ssh-keys.css";

export type SshKeysSort = "name-asc" | "name-desc";
export type SshKeysNavigation = { filter: string; number: number; pageSize: number; sort: SshKeysSort };
export type SshKeysReadFailure = { title: string; instruction: string; requestId?: string };
/** Set by the owner while the conditional delete is in flight so the row shows its pending state. */
export type SshKeysPending = { action: "delete"; keyId: string } | null;
/** Owner-mapped messages for the remove confirmation whose key matches; keeps the dialog on failure. */
export type SshKeysMutationFailure = { action: "delete"; keyId: string; messages: readonly string[]; forbidden: boolean } | null;
export type SshKeyDetailState =
  | { kind: "closed" }
  | { kind: "loading" }
  | { kind: "ready"; key: SshKey }
  | { kind: "denied"; failure: SshKeysReadFailure }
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
  canView: (key: SshKey) => boolean;
  canCopy: (key: SshKey) => boolean;
  onViewKey: (key: SshKey) => void;
  onCloseDetail: () => void;
  onCopyKey: (key: SshKey) => void;
  canRemove: (key: SshKey) => boolean;
  /** Resolves true when the owner leaves confirmation for success, review or refusal of access. */
  onRemove: (key: SshKey) => Promise<boolean>;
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

function SshKeyRow({ entry, now, actions }: {
  entry: SshKey;
  now: Date;
  actions: Omit<ComponentProps<typeof SshKeyActions>, "name">;
}) {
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
    <SshKeyActions name={entry.name} {...actions} />
  </li>;
}

// G20: the right-hand detail drawer. It takes focus on open and hands it back on exit.
function SshKeyDetailDrawer({ detail, onClose, onRetry }: {
  detail: Exclude<SshKeyDetailState, { kind: "closed" }>;
  onClose: () => void;
  onRetry: (key: SshKey) => void;
}) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const footerCloseRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  // Wrap between the two Close controls, with Retry in normal tab order when it is present.
  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Tab") return;
    const [from, to] = event.shiftKey ? [closeRef, footerCloseRef] : [footerCloseRef, closeRef];
    if (event.target !== from.current) return;
    event.preventDefault();
    to.current?.focus();
  }

  return <ModalDialog ref={dialogRef} aria-labelledby={`${id}-title`}
      className="ssh-keys-drawer ssh-keys-detail" onKeyDown={onKeyDown}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <header className="ssh-keys-drawer-header">
        <div>
          <h2 id={`${id}-title`}>SSH key details</h2>
          <p className="ssh-keys-drawer-subtitle">Personal SSH keys</p>
        </div>
        <Button ref={closeRef} className="ssh-keys-drawer-close" aria-label="Close details" onClick={onClose}>
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M2.5 2.5l9 9M11.5 2.5l-9 9" stroke="currentColor" strokeWidth="1.5"
              strokeLinecap="round" />
          </svg>
        </Button>
      </header>
      <div className="ssh-keys-drawer-body">
        {detail.kind === "loading" && <Skeleton label="Loading SSH key…" />}
        {detail.kind === "denied" && <ErrorState {...detail.failure} />}
        {detail.kind === "error" && <ErrorState {...detail.failure}
          action={<Button onClick={() => {
            closeRef.current?.focus();
            onRetry(detail.key);
          }}>Retry</Button>} />}
        {detail.kind === "ready" && <>
          <dl className="ssh-keys-rows">
            <dt>Name</dt><dd data-strong="true">{detail.key.name}</dd>
            <dt>Key type</dt><dd>{detail.key.type ?? "Unknown"}</dd>
            <dt>Fingerprint</dt><dd className="ssh-keys-fingerprint">{detail.key.fingerprint}</dd>
            <dt>Added</dt><dd>{addedLabel(detail.key.created_at)}</dd>
            <dt>Last used</dt><dd>{detail.key.last_used_at
              ? <time dateTime={detail.key.last_used_at}>{lastUsedLabel(detail.key.last_used_at, new Date())}</time>
              : "Never"}</dd>
          </dl>
          <div className="ssh-keys-next">
            <h3>Next step</h3>
            <p>This key is available when you create an Orb. Nephos keeps only the public key.</p>
          </div>
        </>}
      </div>
      <footer className="ssh-keys-drawer-footer">
        <Button ref={footerCloseRef} onClick={onClose}>Close</Button>
      </footer>
  </ModalDialog>;
}

export function SshKeysView({
  page, navigation, loading, failure = null, reviewNotice, pending = null, mutationFailure = null,
  detail, addOpen, addPending = false, addFailure = null, onOpenAdd, onCloseAdd, onCreateKey,
  canView, canCopy, onViewKey, onCloseDetail, onCopyKey, canRemove, onRemove, onFilter, onSortChange, onPageSize,
  onRefresh, onPreviousPage, onNextPage, onDismissReview,
}: SshKeysViewProps) {
  const [removeTarget, setRemoveTarget] = useState<SshKey | null>(null);
  const removeTrigger = useRef<HTMLButtonElement>(null);
  const addTrigger = useRef<HTMLButtonElement>(null);
  const reviewTrigger = useRef<HTMLButtonElement>(null);
  const now = new Date();

  function openRemove(key: SshKey, trigger: HTMLButtonElement) {
    if (!canRemove(key)) return;
    removeTrigger.current = trigger;
    setRemoveTarget(key);
  }

  function closeRemove() {
    const trigger = removeTrigger.current;
    const rowActions = trigger?.closest(".ssh-keys-row-actions");
    removeTrigger.current = null;
    setRemoveTarget(null);
    // Restore after Radix removes its focus trap. Refusal or a refresh can remove the trigger.
    setTimeout(() => {
      const next = trigger?.isConnected ? trigger
        : (rowActions?.isConnected ? rowActions.querySelector<HTMLButtonElement>("button") : null)
          ?? reviewTrigger.current ?? addTrigger.current;
      next?.focus();
    }, 0);
  }

  const items = page?.items ?? [];
  const first = (navigation.number - 1) * navigation.pageSize + 1;
  const last = page ? Math.min(navigation.number * navigation.pageSize, page.total_size) : first - 1;

  return <RouteShell scope="public" className="ssh-keys-main">
    <header className="ssh-keys-header">
      <h1>SSH keys</h1>
    </header>
    <p>Public keys you can put on new Orbs. Nephos never stores a private key.</p>
    {reviewNotice && <Alert tone="warning"
      action={<Button ref={reviewTrigger} onClick={onDismissReview}>Dismiss</Button>}>
      <strong>Your SSH keys changed since you loaded this page.</strong> Review the refreshed list,
      then remove a key again to continue.
    </Alert>}
    {mutationFailure?.forbidden && <Alert tone="error">
      {mutationFailure.messages.join(" ")}
    </Alert>}
    {failure && <ErrorState {...failure} action={<Button onClick={onRefresh}>Retry</Button>} />}
    <section aria-label="SSH keys">
      <div className="panel-heading">
        <h2>SSH keys{page && <span> ({page.total_size})</span>}</h2>
        <Button ref={addTrigger} variant="primary" onClick={onOpenAdd}>+ Add SSH key</Button>
      </div>
      <div className="tools">
        <div className="filter">
          <FormField id="ssh-keys-filter" label="Filter keys">
            {control => <Input {...control} type="search" placeholder="Filter keys"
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
          {items.map(key => <SshKeyRow key={key.id} entry={key} now={now} actions={{
            onView: canView(key) ? () => onViewKey(key) : undefined,
            onCopy: canCopy(key) ? () => onCopyKey(key) : undefined,
            onRemove: canRemove(key) ? trigger => openRemove(key, trigger) : undefined,
          }} />)}
        </ul>
      </> : <EmptyState
        message={navigation.filter ? "No keys match this filter." : "No SSH keys yet."}
        action={navigation.filter ? <Button onClick={() => onFilter("")}>Clear filters</Button> : undefined} />)}
      <footer>
        <FormField id="ssh-keys-page-size" label="Rows per page">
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
    </section>

    {detail.kind !== "closed" && <SshKeyDetailDrawer detail={detail} onClose={onCloseDetail} onRetry={onViewKey} />}

    {addOpen && <AddSshKeyView pending={addPending} failure={addFailure}
      onClose={onCloseAdd} onSubmit={onCreateKey} />}

    {removeTarget && <RemoveSshKeyView target={removeTarget}
      impact="New Orbs will no longer offer this key. Remove it from existing guests separately if you want to revoke access there."
      pending={pending?.keyId === removeTarget.id}
      messages={mutationFailure?.keyId === removeTarget.id ? mutationFailure.messages : undefined}
      onClose={closeRemove}
      onConfirm={async () => {
        if (!canRemove(removeTarget) || await onRemove(removeTarget)) closeRemove();
      }} />}
  </RouteShell>;
}
