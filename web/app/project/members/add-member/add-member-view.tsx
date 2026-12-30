// Renders the O11 drawer and emits typed search, selection and submission callbacks.
import { ModalDialog } from "../../../../components/ui/dialog.tsx";
import { RadioGroup, RadioGroupItem } from "../../../../components/ui/radio-group.tsx";
import { Input } from "../../../../components/ui/input.tsx";
import { Label } from "../../../../components/ui/label.tsx";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../../components/feedback/alert.tsx";
import { EmptyState, ErrorState } from "../../../../components/feedback/read-state.tsx";
import { FormField } from "../../../../components/forms/form-field.tsx";
import { ValidationMessage } from "../../../../components/forms/validation-message.tsx";
import { Button } from "../../../../components/ui/button.tsx";
import type { AccountSummary, Role } from "../../../../data/contract.ts";
import type { useAddMember } from "./use-add-member";
import "./add-member.css";

const origins: Record<AccountSummary["kind"], string> = { local: "Local", sso: "SSO", iam: "IAM" };
const roles: readonly { value: Role; label: string; hint: string }[] = [
  { value: "owner", label: "Owner", hint: "Can also manage people and quotas." },
  { value: "member", label: "Member", hint: "Creates and uses resources." },
  { value: "viewer", label: "Viewer", hint: "Read only." },
];

export function AddMemberView({
  projectName, query, account, role, search, pending, failure, canSubmit, canEdit,
  changeQuery, selectAccount, changeRole, submit, loadMore, onCancel,
}: ReturnType<typeof useAddMember> & {
  projectName: string;
  canEdit: boolean;
  onCancel: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const person = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    const drawer = dialog.current!;
    drawer.showModal();
    person.current?.focus();
    return () => drawer.close();
  }, []);

  return <ModalDialog className="add-member-drawer" ref={dialog}
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
    onCancel={event => { event.preventDefault(); if (!pending) onCancel(); }}>
    <form onSubmit={event => {
      event.preventDefault();
      if (!pending && canSubmit) submit();
    }}>
      <header className="add-member-header">
        <div>
          <h2 id={`${id}-title`}>Add member to {projectName}</h2>
          <p id={`${id}-description`}>They see {projectName} the next time they open Nephos.</p>
        </div>
        <Button className="add-member-close" aria-label="Close" aria-disabled={pending} onClick={onCancel}>
          <span aria-hidden="true">×</span>
        </Button>
      </header>
      <div className="add-member-body">
        <div className="add-member-person">
          <FormField id={`${id}-person`} label="Person" messages={failure?.person}>
            {control => <div className="add-member-search">
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
                <circle cx="6.5" cy="6.5" r="4.5" stroke="currentColor" />
                <path d="m10 10 4 4" stroke="currentColor" strokeLinecap="round" />
              </svg>
              <Input {...control} ref={person} type="search" placeholder="Search by name or username"
                maxLength={128} value={query} disabled={!canEdit}
                onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}
                onChange={event => changeQuery(event.target.value)} />
            </div>}
          </FormField>
          {!!search.page?.items.length && <ol className="add-member-results" aria-label="Matching accounts">
            {search.page.items.map(result => <li key={result.id}>
              <Button className="add-member-result" aria-pressed={account?.id === result.id}
                aria-disabled={!canEdit} onClick={() => selectAccount(result)}>
                {result.display_name}
                <small>{result.username} · {origins[result.kind]}</small>
              </Button>
            </li>)}
          </ol>}
          {search.loading && <p role="status">Searching accounts…</p>}
          {search.error && <ErrorState title="Couldn’t search accounts." instruction="Retry the search."
            requestId={search.error.requestId} action={<Button aria-disabled={!canEdit} onClick={loadMore}>Retry search</Button>} />}
          {!search.loading && !search.error && search.page?.items.length === 0
            && <EmptyState message="No accounts match this search." />}
          {!search.loading && !search.error && search.page?.next_page_token
            && <Button aria-disabled={!canEdit} onClick={loadMore}>More results</Button>}
        </div>
        <RadioGroup asChild name="role" aria-label="Role" value={role} disabled={!canEdit}
          onValueChange={value => {
            const choice = roles.find(item => item.value === value);
            if (choice) changeRole(choice.value);
          }}>
        <fieldset className="add-member-role" disabled={!canEdit}
          aria-describedby={failure?.role?.length ? `${id}-role-error` : undefined}>
          <legend>Role</legend>
          {roles.map(choice => <Label key={choice.value}>
            <RadioGroupItem value={choice.value}
              aria-labelledby={`${id}-${choice.value}-label`} aria-describedby={`${id}-${choice.value}-hint`} />
            <span><span id={`${id}-${choice.value}-label`}>{choice.label}</span><small id={`${id}-${choice.value}-hint`}>{choice.hint}</small></span>
          </Label>)}
          <ValidationMessage id={`${id}-role-error`} messages={failure?.role ?? []} />
        </fieldset>
        </RadioGroup>
        <Alert className="feedback-alert add-member-guidance">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
            <circle cx="8" cy="8" r="6" stroke="currentColor" />
            <path d="M8 7.5v3.5M8 5v.5" stroke="currentColor" strokeLinecap="round" />
          </svg>
          <div><strong>Not listed?</strong> An admin adds local users. SSO users appear after their first sign-in.</div>
        </Alert>
        {failure && <div role="alert" className="add-member-failure">
          <ValidationMessage messages={failure.form ?? []} />
          {failure.person?.length || failure.role?.length
            ? <span className="visually-hidden">{[...(failure.person ?? []), ...(failure.role ?? [])].join(" ")}</span>
            : null}
          {failure.requestId && <p>Request ID <code>{failure.requestId}</code></p>}
        </div>}
      </div>
      <div className="add-member-actions">
        <Button aria-disabled={pending} onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" aria-disabled={!canSubmit} pending={pending}
          pendingLabel="Adding…">Add member</Button>
      </div>
    </form>
  </ModalDialog>;
}
