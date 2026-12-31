// Renders N12 for the DNS owner. The owner handles authorization and createDnsRecord.
"use client";

import { Minus, Plus, TriangleAlert, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { ErrorState } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import { Select, SelectItem } from "../../../components/ui/select";
import type { DnsRecordsQuery } from "./dns-records-view";
import "../../admin/users/_edit-user/edit-user.css";
import "./add-dns-record.css";

const recordTypes = ["A", "AAAA", "CNAME", "TXT", "SRV"] as const;
const minTtl = 1;
const maxTtl = 86400;
const defaultTtl = 300;

export type DnsRecordCreate = {
  name: string;
  type: typeof recordTypes[number];
  value: string;
  ttl?: number;
};

type Scope = Pick<DnsRecordsQuery, "projectId" | "vpcId">;

// The owner supplies the optional Idempotency-Key header when it sends the request.
export type CreateDnsRecordRequest = Scope & { body: DnsRecordCreate };
export type AddDnsRecordDraft = Omit<DnsRecordCreate, "type" | "ttl"> & {
  type: DnsRecordCreate["type"] | "" | "MX" | "NS";
  ttl: string;
};

export type AddDnsRecordFailure = {
  instruction: string;
  requestId?: string;
  /** Available only when the owner can safely retry the same scoped attempt. */
  onRetry?: () => void;
};

type Props = {
  scope: Scope;
  zoneName: string;
  canAdd: boolean;
  draft: AddDnsRecordDraft;
  pending?: boolean;
  failure?: AddDnsRecordFailure;
  returnFocusTo?: HTMLElement;
  onDraftChange: (draft: AddDnsRecordDraft) => void;
  onCreate: (request: CreateDnsRecordRequest) => void;
  onCancel: () => void;
};

export function AddDnsRecord({
  scope, zoneName, canAdd, draft, pending = false, failure, returnFocusTo,
  onDraftChange, onCreate, onCancel,
}: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const allowedOnOpen = useRef(canAdd && !pending);
  const readOnly = !canAdd || pending;
  const type = recordTypes.find(option => option === draft.type);
  const unsupported = draft.type === "MX" || draft.type === "NS";
  const ttl = draft.ttl === "" ? undefined : Number(draft.ttl);
  const invalidTtl = ttl !== undefined && (!Number.isInteger(ttl) || ttl < minTtl || ttl > maxTtl);
  const stepFrom = ttl ?? defaultTtl;
  const canSubmit = !readOnly && !!type && !invalidTtl && draft.name.length > 0 && draft.value.length > 0;

  useLayoutEffect(() => {
    const element = dialog.current;
    const trigger = returnFocusTo ?? document.activeElement;
    element?.showModal();
    (allowedOnOpen.current ? name.current : close.current)?.focus();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement) trigger.focus();
    };
  }, [returnFocusTo]);

  return <ModalDialog ref={dialog} className="edit-user-drawer add-dns-record-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
    onCancel={event => { event.preventDefault(); onCancel(); }}>
    <form className="edit-user-form" autoComplete="off" onSubmit={event => {
      event.preventDefault();
      if (canSubmit && type) {
        onCreate({ ...scope, body: { name: draft.name, type, value: draft.value, ...(ttl === undefined ? {} : { ttl }) } });
      }
    }}>
      <header className="edit-user-header">
        <div>
          <h2 id={`${id}-title`}>Add DNS record</h2>
          <p id={`${id}-description`}>In {zoneName}. Supported: {recordTypes.join(", ")}.</p>
        </div>
        <Button ref={close} aria-label="Close add DNS record" title="Close" onClick={onCancel}><X size={14} aria-hidden="true" /></Button>
      </header>
      <div className="edit-user-body add-dns-record-body">
        <FormField id={`${id}-name`} label="Name">
          {control => <div className="add-dns-record-name">
            <Input {...control} ref={name} type="text" value={draft.name} maxLength={253} required
              aria-describedby={`${id}-zone`} readOnly={readOnly} spellCheck={false}
              onChange={event => onDraftChange({ ...draft, name: event.target.value })} />
            <span id={`${id}-zone`}>.{zoneName}</span>
          </div>}
        </FormField>
        <FormField id={`${id}-type`} label="Type">
          {control => <Select {...control} value={draft.type} required disabled={readOnly}
            aria-invalid={unsupported || undefined} aria-describedby={unsupported ? `${id}-type-error` : undefined}
            onValueChange={next => {
              const selected = recordTypes.find(option => option === next);
              if (selected) onDraftChange({ ...draft, type: selected });
            }}>
            {draft.type === "" && <SelectItem value="" disabled>Select a type</SelectItem>}
            {unsupported && <SelectItem value={draft.type} disabled>{draft.type}</SelectItem>}
            {recordTypes.map(option => <SelectItem key={option} value={option}>{option}</SelectItem>)}
          </Select>}
        </FormField>
        {unsupported && <p id={`${id}-type-error`} className="validation-message add-dns-record-type-error">
          <TriangleAlert size={12} aria-hidden="true" /> MX and NS aren’t supported.
        </p>}
        <FormField id={`${id}-value`} label="Value">
          {control => <Input {...control} className="form-field-control add-dns-record-value" type="text"
            value={draft.value} required readOnly={readOnly} spellCheck={false}
            onChange={event => onDraftChange({ ...draft, value: event.target.value })} />}
        </FormField>
        <FormField id={`${id}-ttl`} label="TTL"
          messages={invalidTtl ? ["Enter a whole number from 1 to 86400 seconds."] : undefined}>
          {control => <div className="add-dns-record-ttl">
            <Input {...control} type="number" min={minTtl} max={maxTtl} step={1}
              value={draft.ttl} placeholder={String(defaultTtl)} readOnly={readOnly}
              aria-label="TTL in seconds" onChange={event => onDraftChange({ ...draft, ttl: event.target.value })} />
            <span aria-hidden="true">s</span>
            <Button aria-label="Decrease TTL" title="Decrease TTL" disabled={readOnly || invalidTtl || stepFrom <= minTtl}
              onClick={() => onDraftChange({ ...draft, ttl: String(stepFrom - 1) })}><Minus size={14} aria-hidden="true" /></Button>
            <Button aria-label="Increase TTL" title="Increase TTL" disabled={readOnly || invalidTtl || stepFrom >= maxTtl}
              onClick={() => onDraftChange({ ...draft, ttl: String(stepFrom + 1) })}><Plus size={14} aria-hidden="true" /></Button>
          </div>}
        </FormField>
        {!canAdd && <p role="status">You don’t have permission to add DNS records in this VPC.</p>}
        {failure && <ErrorState title="Couldn’t add DNS record" instruction={failure.instruction}
          requestId={failure.requestId} action={failure.onRetry && canAdd &&
            <Button aria-disabled={pending} onClick={failure.onRetry}>Retry</Button>} />}
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" aria-disabled={!canSubmit}
          pending={pending} pendingLabel="Adding…">Add record</Button>
      </footer>
    </form>
  </ModalDialog>;
}
