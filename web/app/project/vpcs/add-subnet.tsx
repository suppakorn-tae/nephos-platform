// Renders the N14 draft and the N15 range conflict reported by its owner.
"use client";

import { TriangleAlert } from "lucide-react";
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { Button } from "../../../components/ui/button";
import { ipv4CidrBounds } from "../../../lib/ipv4-cidr";
import "../../admin/users/_edit-user/edit-user.css";
import "./add-subnet.css";

export type AddSubnetDraft = {
  /** Name for SubnetCreate. Empty lets the owner generate subnet-YYYYMMDD-HHmm. */
  name: string;
  /** Range for SubnetCreate. The owner checks it inside the VPC before writing. */
  cidr: string;
};

type Props = {
  /** Name and CIDR from the owner's authorized getVpc read. */
  vpc: { name: string; cidr: string };
  /** The owner's current draft. The form renders it and emits changes, never edits it itself. */
  draft: AddSubnetDraft;
  /** Owner-supplied rejection messages. The draft stays editable so input is kept safe. */
  failure?: readonly string[];
  /** A range rejection for the retained draft, with subnet details from the authorized read. */
  conflict?: {
    subnet: { name: string; cidr: string };
    /** Returns to the retained draft. Omit when the owner disallows edits. */
    onEditRange?: () => void;
  };
  onNameChange: (name: string) => void;
  onCidrChange: (cidr: string) => void;
  /** Emits the current draft on explicit submit only. The owner calls createSubnet. */
  onSubmit: (draft: AddSubnetDraft) => void;
  onCancel: () => void;
};

function ipv4Address(value: number) {
  return [24, 16, 8, 0].map(shift => (value >>> shift) & 255).join(".");
}

const addressCount = new Intl.NumberFormat("en-US");

function RangeComparison({ requestedCidr, subnet }: {
  requestedCidr: string;
  subnet: NonNullable<Props["conflict"]>["subnet"];
}) {
  const requested = ipv4CidrBounds(requestedCidr);
  const existing = ipv4CidrBounds(subnet.cidr);
  if (!requested || !existing) return <p>Address comparison unavailable.</p>;

  const first = Math.min(requested.first, existing.first);
  const last = Math.max(requested.last, existing.last);
  const size = last - first + 1;
  const requestedCount = requested.last - requested.first + 1;
  const overlapCount = Math.min(requested.last, existing.last) - Math.max(requested.first, existing.first) + 1;
  if (overlapCount <= 0) return <p>Address comparison unavailable.</p>;

  const count = addressCount.format(overlapCount);
  return <div className="add-subnet-comparison">
    <h3>{overlapCount === requestedCount
      ? `All ${count} requested ${overlapCount === 1 ? "address overlaps" : "addresses overlap"}`
      : `${count} of ${addressCount.format(requestedCount)} requested ${overlapCount === 1 ? "address overlaps" : "addresses overlap"}`}</h3>
    {[{ ...existing, label: subnet.name, kind: "existing" }, { ...requested, label: "Requested", kind: "requested" }].map(range => {
      const length = range.last - range.first + 1;
      return <div className="add-subnet-range" key={range.kind} data-range={range.kind}>
        <div className="add-subnet-range-label">
          <strong>{range.label}</strong><span>{addressCount.format(length)} {length === 1 ? "address" : "addresses"}</span>
        </div>
        <div className="add-subnet-range-track" aria-hidden="true">
          <span style={{ insetInlineStart: `${(range.first - first) / size * 100}%`, inlineSize: `${length / size * 100}%` }} />
        </div>
      </div>;
    })}
    <div className="add-subnet-range-axis" aria-hidden="true">
      <code>{ipv4Address(first)}</code>
      {size > 2 && <code>{ipv4Address(first + Math.floor(size / 2))}</code>}
      {size > 1 && <code>{ipv4Address(last)}</code>}
    </div>
  </div>;
}

export function AddSubnet({ vpc, draft, failure, conflict, onNameChange, onCidrChange, onSubmit, onCancel }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const range = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const showingConflict = !!conflict;
  const wasShowingConflict = useRef(false);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useLayoutEffect(() => {
    if (showingConflict) heading.current?.focus();
    else if (wasShowingConflict.current) range.current?.focus();
    else name.current?.focus();
    wasShowingConflict.current = showingConflict;
  }, [showingConflict]);

  const header = <header className="edit-user-header">
    <div>
      <h2 ref={heading} tabIndex={conflict ? -1 : undefined} id={`${id}-title`}>{conflict ? "Subnet range conflict" : "Add subnet"}</h2>
      <p>{conflict ? "Create subnet" : "Networking / Add subnet"}</p>
    </div>
    <Button aria-label={conflict ? "Close subnet range conflict" : "Close add subnet"} title="Close" onClick={onCancel}>×</Button>
  </header>;

  return <ModalDialog ref={dialog} className="edit-user-drawer add-subnet-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={conflict ? `${id}-reason` : `${id}-range-hint`}
    onCancel={event => { event.preventDefault(); onCancel(); }}>
    {conflict ? <div className="add-subnet-conflict">
      {header}
      <div className="add-subnet-body add-subnet-conflict-body">
        <dl className="add-subnet-conflict-fields">
          <dt>Requested</dt><dd><code>{draft.cidr}</code></dd>
          <dt>Overlaps</dt><dd>{conflict.subnet.name} · <code>{conflict.subnet.cidr}</code></dd>
          <dt>VPC</dt><dd>{vpc.name}</dd>
        </dl>
        <Alert className="feedback-alert add-subnet-conflict-alert" tone="error">
          <h3><TriangleAlert aria-hidden="true" /> Overlapping addresses</h3>
          <p id={`${id}-reason`}>Choose an unused range in {vpc.name}. Verify availability before submitting.
            {!conflict.onEditRange && " You do not have permission to edit this subnet range."}</p>
        </Alert>
        <RangeComparison requestedCidr={draft.cidr} subnet={conflict.subnet} />
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onCancel}>Close</Button>
        <Button variant="primary" aria-disabled={!conflict.onEditRange} onClick={conflict.onEditRange}>Edit subnet range</Button>
      </footer>
    </div> : <form onSubmit={event => { event.preventDefault(); onSubmit(draft); }}>
      {header}
      <div className="add-subnet-body">
        <dl className="add-subnet-vpc">
          <dt>VPC</dt>
          <dd>{vpc.name} · <code>{vpc.cidr}</code></dd>
        </dl>
        <FormField id={`${id}-name`} label="Name">
          {control => <Input {...control} type="text" ref={name} value={draft.name} maxLength={63}
            onChange={event => onNameChange(event.target.value)} />}
        </FormField>
        <FormField id={`${id}-range`} label="Range"
          hint={`Use a range inside ${vpc.name} that does not overlap another subnet.`}>
          {control => <Input {...control} ref={range} type="text" className="form-field-control add-subnet-cidr"
            value={draft.cidr} spellCheck={false} autoComplete="off"
            onChange={event => onCidrChange(event.target.value)} />}
        </FormField>
        <ValidationMessage scope="form" messages={failure ?? []} />
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary">Add subnet</Button>
      </footer>
    </form>}
  </ModalDialog>;
}
