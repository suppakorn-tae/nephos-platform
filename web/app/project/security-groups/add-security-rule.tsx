// Renders N8 inside the selected security group and emits an addSecurityRule intent.
"use client";

import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { FormField } from "../../../components/forms/form-field";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import { Select, SelectItem } from "../../../components/ui/select";
import type { Ref as ResourceRef } from "../../../data/contract";
import { ipv4CidrBounds } from "../../../lib/ipv4-cidr";
import type { RemoveSecurityRuleIntent, SecurityRuleSummary } from "./remove-rule";
import "../../admin/users/_edit-user/edit-user.css";
import "./add-security-rule.css";

const protocols = { tcp: "TCP", udp: "UDP", icmp: "ICMP", any: "All" } as const;
type Protocol = SecurityRuleSummary["protocol"];
type Direction = SecurityRuleSummary["direction"];
type GroupScope = Omit<RemoveSecurityRuleIntent, "ruleId">;
type Peer = { kind: "cidr"; value: string } | { kind: "group"; id: string };

export type AddSecurityRuleDraft = {
  protocol: Protocol;
  ports: string;
  peer: Peer;
  description: string;
};

/** The feature owner supplies Idempotency-Key and dispatches the operation. */
export type AddSecurityRuleIntent = GroupScope & {
  body: {
    direction: Direction;
    protocol: Protocol;
    port_from?: number;
    port_to?: number;
    description?: string;
  } & ({ remote_cidr: string } | { remote_group_id: string });
};

export type AddSecurityRuleState = {
  draft: AddSecurityRuleDraft;
  /** Eligible peers from the selected group's VPC. */
  peerGroups?: readonly ResourceRef[];
  pending?: boolean;
  failure?: { kind: "form" | "ports"; message: string }
    | { kind: "stale"; message: string; onRefresh: () => void };
  returnFocusTo: HTMLButtonElement;
  onDraftChange: (draft: AddSecurityRuleDraft) => void;
  onSubmit: (intent: AddSecurityRuleIntent) => void;
  onCancel: () => void;
};

function parsePorts(value: string) {
  if (/^all$/i.test(value)) return {};
  const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(value);
  if (!match) return undefined;
  const first = Number(match[1]);
  const last = Number(match[2] ?? match[1]);
  if (first < 1 || last > 65535 || first > last) return undefined;
  return { port_from: first, port_to: last };
}

export function AddSecurityRule({ projectId, groupId, ifMatch, direction, groupName, state }: GroupScope & {
  direction: Direction;
  groupName: string;
  state: AddSecurityRuleState;
}) {
  const { draft, peerGroups = [], failure, pending, returnFocusTo, onCancel, onDraftChange, onSubmit } = state;
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const protocol = useRef<HTMLButtonElement>(null);
  const title = direction === "ingress" ? "Add inbound rule" : "Add outbound rule";
  const peerLabel = direction === "ingress" ? "Source" : "Destination";
  const hasPorts = draft.protocol === "tcp" || draft.protocol === "udp";
  const portText = draft.ports.trim();
  const ports = hasPorts ? parsePorts(portText) : {};
  const cidrValue = draft.peer.kind === "cidr" ? draft.peer.value : "";
  const cidr = cidrValue.trim();
  const peerId = draft.peer.kind === "group" ? draft.peer.id : "";
  const peer = draft.peer.kind === "cidr"
    ? ipv4CidrBounds(cidr) && { remote_cidr: cidr }
    : peerGroups.some(group => group.id === peerId) && { remote_group_id: peerId };
  const stale = failure?.kind === "stale";
  const portMessages = failure?.kind === "ports" ? [failure.message]
    : portText && !ports ? ["Enter All or a port or range from 1 to 65535."] : [];

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    protocol.current?.focus();
    return () => {
      element?.close();
      returnFocusTo.focus();
    };
  }, [returnFocusTo]);

  return <ModalDialog ref={dialog} className="edit-user-drawer add-rule-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-impact`}
    onCancel={event => { event.preventDefault(); onCancel(); }}>
    <form className="edit-user-form" autoComplete="off" onSubmit={event => {
      event.preventDefault();
      if (!ports || !peer || pending || stale) return;
      const description = draft.description.trim();
      onSubmit({ projectId, groupId, ifMatch, body: {
        direction, protocol: draft.protocol, ...ports, ...peer, ...(description && { description }),
      } });
    }}>
      <header className="edit-user-header">
        <div>
          <h2 id={`${id}-title`}>{title}</h2>
          <p id={`${id}-impact`}>Applies to every Orb in {groupName} at once.</p>
        </div>
        <Button aria-label="Close add rule" title="Close" onClick={onCancel}><X size={16} aria-hidden="true" /></Button>
      </header>
      <div className="add-rule-body">
        <div className="add-rule-protocol-ports">
          <FormField id={`${id}-protocol`} label="Protocol">
            {control => <Select {...control} ref={protocol} value={draft.protocol} disabled={pending}
              onValueChange={next => {
                const value = (Object.keys(protocols) as Protocol[]).find(key => key === next);
                if (value) onDraftChange({ ...draft, protocol: value });
              }}>
              {Object.entries(protocols).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
            </Select>}
          </FormField>
          <FormField id={`${id}-ports`} label="Ports" messages={hasPorts ? portMessages : undefined}
            hint={hasPorts ? "Enter one port, a range, or All." : undefined}>
            {control => <Input {...control} value={hasPorts ? draft.ports : "—"} disabled={!hasPorts}
              readOnly={pending} required={hasPorts} onChange={event => onDraftChange({ ...draft, ports: event.target.value })} />}
          </FormField>
        </div>
        {(peerGroups.length > 0 || draft.peer.kind === "group") &&
          <FormField id={`${id}-peer`} label={`${peerLabel} selection`}>
            {control => <Select {...control} value={peerId} disabled={pending}
              onValueChange={next => onDraftChange({ ...draft, peer: next
                ? { kind: "group", id: next } : { kind: "cidr", value: "" } })}>
              <SelectItem value="">IPv4 range</SelectItem>
              {draft.peer.kind === "group" && !peer && <SelectItem value={peerId} disabled>Group unavailable</SelectItem>}
              {peerGroups.map(group => <SelectItem key={group.id} value={group.id}>{group.name}</SelectItem>)}
            </Select>}
          </FormField>}
        {draft.peer.kind === "cidr" && <FormField id={`${id}-cidr`} label={peerLabel}
          hint="Enter an IPv4 range in CIDR notation."
          messages={cidr && !peer ? ["Enter a valid IPv4 range."] : undefined}>
          {control => <Input {...control} data-cidr value={cidrValue}
            spellCheck={false} readOnly={pending} required
            onChange={event => onDraftChange({ ...draft, peer: { kind: "cidr", value: event.target.value } })} />}
        </FormField>}
        <FormField id={`${id}-description`} label={<>Description <span>optional</span></>}>
          {control => <Input {...control} value={draft.description} readOnly={pending}
            onChange={event => onDraftChange({ ...draft, description: event.target.value })} />}
        </FormField>
        {failure && <>
          {(failure.kind !== "ports" || !hasPorts) && <ValidationMessage scope="form" messages={[failure.message]} />}
          {failure.kind === "ports" && hasPorts && <span className="visually-hidden" role="alert">{failure.message}</span>}
          {failure.kind === "stale" && <Button pending={pending} onClick={failure.onRefresh}>Reload group</Button>}
        </>}
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" pending={pending ?? false} pendingLabel="Adding…"
          disabled={!ports || !peer || stale}>Add rule</Button>
      </footer>
    </form>
  </ModalDialog>;
}
