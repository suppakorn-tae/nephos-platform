// Renders the N10 VPC tab and create drawer from the owner's scoped data.
"use client";

import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Checkbox } from "../../../components/ui/checkbox.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { useId, useLayoutEffect, useRef, type RefObject } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import "../../admin/users/_edit-user/edit-user.css";
import "./virtual-ips.css";

type NamedResource = { id: string; name: string };

export type VirtualIpRow = {
  id: string;
  address: string;
  subnet: NamedResource;
  allowed: readonly NamedResource[];
  holder?: NamedResource | null;
  state: "held" | "unheld";
  canUpdate: boolean;
  canDelete: boolean;
};

export type VirtualIpDraft = {
  subnetId: string;
  address: string;
  allowedOrbIds: readonly string[];
};

type CreateEditor = {
  draft: VirtualIpDraft;
  subnets: readonly (NamedResource & { cidr: string })[];
  /** Eligible Orbs for the selected subnet, supplied by the owner. */
  orbs: readonly NamedResource[];
  pending?: boolean;
  failure?: readonly string[];
};

export type VirtualIpsViewProps = {
  virtualIps: readonly VirtualIpRow[];
  canCreate: boolean;
  editor: CreateEditor | null;
  onOpenCreate: () => void;
  onSubnetChange: (subnetId: string) => void;
  onDraftChange: (draft: VirtualIpDraft) => void;
  onCreate: (draft: VirtualIpDraft) => void;
  /** Ask the owner to open N30 or N31 with fresh data for this ID. */
  onUpdate: (id: string) => void;
  onDelete: (id: string) => void;
  onCancel: () => void;
};

const addressOrder = new Intl.Collator("en", { numeric: true });

export function VirtualIpsView(props: VirtualIpsViewProps) {
  const { virtualIps, canCreate, editor, onOpenCreate, onUpdate, onDelete } = props;
  const titleId = useId();
  const createButton = useRef<HTMLButtonElement>(null);
  const hasActions = virtualIps.some(row => row.canUpdate || row.canDelete);
  const rows = virtualIps.toSorted((left, right) => addressOrder.compare(right.address, left.address));

  return <section className="virtual-ips" aria-labelledby={titleId}>
    <header className="virtual-ips-header">
      <h2 id={titleId}>Virtual IPs <span>({rows.length})</span></h2>
      {canCreate && <Button ref={createButton} variant="primary" aria-haspopup="dialog" onClick={onOpenCreate}>
        Create virtual IP
      </Button>}
    </header>
    {rows.length === 0 ? <p className="virtual-ips-empty">No virtual IPs.</p> :
      <div className="virtual-ips-table-scroll" role="group" aria-label="Virtual IP table" tabIndex={0}>
        <table>
          <thead><tr>
            <th scope="col" aria-sort="descending">Address <span aria-hidden="true">↓</span></th>
            <th scope="col">Subnet</th>
            <th scope="col">Allowed Orbs</th>
            <th scope="col">Held by</th>
            <th scope="col">Status</th>
            {hasActions && <th scope="col"><span className="visually-hidden">Actions</span></th>}
          </tr></thead>
          <tbody>{rows.map(row => <tr key={row.id}>
            <th scope="row"><code>{row.address}</code></th>
            <td>{row.subnet.name}</td>
            <td>{row.allowed.map(orb => orb.name).join(", ") || "None"}</td>
            <td>{row.holder ? <strong>{row.holder.name}</strong> : row.state === "unheld" ? "nobody" : "Unavailable"}</td>
            <td><StatusBadge variant={row.state === "held" ? "success" : "neutral"}>
              {row.state === "held" ? "Held" : "Unheld"}
            </StatusBadge></td>
            {hasActions && <td><div className="virtual-ips-actions">
              {row.canUpdate && <Button aria-label={`Edit ${row.address}`} onClick={() => onUpdate(row.id)}>Edit</Button>}
              {row.canDelete && <Button aria-label={`Delete ${row.address}`} onClick={() => onDelete(row.id)}>Delete</Button>}
            </div></td>}
          </tr>)}</tbody>
        </table>
      </div>}
    {canCreate && editor && <CreateVirtualIp editor={editor} opener={createButton} onSubnetChange={props.onSubnetChange}
      onDraftChange={props.onDraftChange} onCreate={props.onCreate} onCancel={props.onCancel} />}
  </section>;
}

function CreateVirtualIp({ editor, opener, onSubnetChange, onDraftChange, onCreate, onCancel }: Pick<
  VirtualIpsViewProps, "onSubnetChange" | "onDraftChange" | "onCreate" | "onCancel"
> & { editor: CreateEditor; opener: RefObject<HTMLButtonElement | null> }) {
  const { draft, subnets, orbs, pending, failure } = editor;
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const subnet = useRef<HTMLButtonElement>(null);
  const canSubmit = subnets.some(option => option.id === draft.subnetId);

  useLayoutEffect(() => {
    const element = dialog.current;
    const trigger = opener.current;
    element?.showModal();
    subnet.current?.focus();
    return () => {
      element?.close();
      trigger?.focus();
    };
  }, [opener]);

  return <ModalDialog className="edit-user-drawer virtual-ip-drawer" ref={dialog}
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
    onCancel={event => { event.preventDefault(); onCancel(); }}>
    <form onSubmit={event => {
      event.preventDefault();
      if (!pending && canSubmit) onCreate(draft);
    }}>
      <header className="edit-user-header">
        <div>
          <h2 id={`${id}-title`}>Create virtual IP</h2>
          <p id={`${id}-description`}>An extra address that keepalived or a similar tool moves between Orbs.</p>
        </div>
        <Button aria-label="Close create virtual IP" onClick={onCancel}>×</Button>
      </header>
      <div className="virtual-ip-body">
        <FormField id={`${id}-subnet`} label="Subnet">
          {control => <Select {...control} ref={subnet} value={canSubmit ? draft.subnetId : ""} required
            disabled={pending} onValueChange={next => onSubnetChange(next)}>
            {!canSubmit && <SelectItem value="" disabled>{subnets.length ? "Select a subnet" : "No subnets available"}</SelectItem>}
            {subnets.map(option => <SelectItem key={option.id} value={option.id}>{option.name} · {option.cidr}</SelectItem>)}
          </Select>}
        </FormField>
        <FormField id={`${id}-address`} label="Address" hint="A free address in the subnet.">
          {control => <Input {...control} className="form-field-control virtual-ip-address" value={draft.address}
            disabled={pending} autoComplete="off" spellCheck={false}
            onChange={event => onDraftChange({ ...draft, address: event.target.value })} />}
        </FormField>
        <fieldset disabled={pending}>
          <legend>Orbs allowed to hold it</legend>
          {orbs.length === 0 && <p>No eligible Orbs.</p>}
          {orbs.map(orb => <Label key={orb.id}>
            <Checkbox checked={draft.allowedOrbIds.includes(orb.id)} onCheckedChange={next => {
              const allowedOrbIds = next === true ? [...draft.allowedOrbIds, orb.id]
                : draft.allowedOrbIds.filter(orbId => orbId !== orb.id);
              onDraftChange({ ...draft, allowedOrbIds });
            }} />
            {orb.name}
          </Label>)}
        </fieldset>
        <Alert className="feedback-alert virtual-ip-notice">
          <span aria-hidden="true">ⓘ</span>
          <p><strong>Moves work while Nephos is down.</strong>{" "}
            Nephos only records the holder. A move takes about 1 s.</p>
        </Alert>
        <ValidationMessage scope="form" messages={failure ?? []} />
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" pending={pending} disabled={!canSubmit}>Create</Button>
      </footer>
    </form>
  </ModalDialog>;
}
