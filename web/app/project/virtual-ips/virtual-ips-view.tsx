// Renders the N10 VPC tab and its create, edit and delete states.
"use client";

import { ChevronDown, X } from "lucide-react";
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Checkbox } from "../../../components/ui/checkbox.tsx";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../../../components/ui/collapsible";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { useId, useLayoutEffect, useRef, type RefObject } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { Button } from "../../../components/ui/button";
import { StatusBadge } from "../../../components/ui/status-badge";
import { DeleteVirtualIp, type VirtualIpDeleteConfirmation } from "./delete-virtual-ip";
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

// updateVirtualIp replaces allowed_workload_ids and accepts the reviewed representation's If-Match.
export type UpdateVirtualIpRequest = {
  projectId: string;
  vipId: string;
  ifMatch: string;
  body: { allowed_workload_ids: string[] };
};

export type AllowedOrbsEditor = Omit<UpdateVirtualIpRequest, "body"> & {
  allowedOrbIds: readonly string[];
  /** Eligible Orbs for this VIP's subnet, supplied by the owner. */
  orbs: readonly NamedResource[];
  pending?: boolean;
  failure?: readonly string[];
  onDraftChange: (allowedOrbIds: string[]) => void;
  onSave: (request: UpdateVirtualIpRequest) => void;
};

export type VirtualIpsViewProps = {
  virtualIps: readonly VirtualIpRow[];
  canCreate: boolean;
  editor: CreateEditor | null;
  allowedOrbsEditor?: AllowedOrbsEditor | null;
  deleteConfirmation?: VirtualIpDeleteConfirmation | null;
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
  const { virtualIps, canCreate, editor, allowedOrbsEditor, deleteConfirmation, onOpenCreate, onUpdate, onDelete } = props;
  const titleId = useId();
  const createButton = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const selectedIp = virtualIps.find(row => row.id === allowedOrbsEditor?.vipId);
  const deleteTarget = virtualIps.find(row => row.id === deleteConfirmation?.vipId);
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
              {row.canUpdate && <Button aria-label={`Edit ${row.address}`} aria-haspopup="dialog"
                onClick={event => { editButton.current = event.currentTarget; onUpdate(row.id); }}>Edit</Button>}
              {row.canDelete && <Button aria-label={`Delete ${row.address}`} onClick={() => onDelete(row.id)}>Delete</Button>}
            </div></td>}
          </tr>)}</tbody>
        </table>
      </div>}
    {canCreate && editor && <CreateVirtualIp editor={editor} opener={createButton} onSubnetChange={props.onSubnetChange}
      onDraftChange={props.onDraftChange} onCreate={props.onCreate} onCancel={props.onCancel} />}
    {allowedOrbsEditor && selectedIp && <AllowedOrbs key={selectedIp.id} editor={allowedOrbsEditor}
      row={selectedIp} opener={editButton} onCancel={props.onCancel} />}
    {deleteConfirmation && deleteTarget && <DeleteVirtualIp key={deleteTarget.id}
      confirmation={deleteConfirmation} row={deleteTarget} onCancel={props.onCancel} />}
  </section>;
}

function AllowedOrbs({ editor, row, opener, onCancel }: {
  editor: AllowedOrbsEditor;
  row: VirtualIpRow;
  opener: RefObject<HTMLButtonElement | null>;
  onCancel: () => void;
}) {
  const { allowedOrbIds, orbs, pending, failure, onDraftChange, onSave, projectId, vipId, ifMatch } = editor;
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const readOnly = !row.canUpdate || pending;
  const selected = allowedOrbIds.map(orbId =>
    orbs.find(orb => orb.id === orbId) ?? row.allowed.find(orb => orb.id === orbId) ?? { id: orbId, name: orbId });
  const otherOrbs = selected.filter(orb => orb.id !== row.holder?.id);

  useLayoutEffect(() => {
    const element = dialog.current;
    const trigger = opener.current;
    element?.showModal();
    (picker.current?.disabled ? close.current : picker.current)?.focus();
    return () => {
      element?.close();
      trigger?.focus();
    };
  }, [opener]);

  return <ModalDialog ref={dialog} className="edit-user-drawer virtual-ip-drawer allowed-orbs-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
    onCancel={event => { event.preventDefault(); onCancel(); }}>
    <form onSubmit={event => {
      event.preventDefault();
      if (!readOnly) onSave({ projectId, vipId, ifMatch, body: { allowed_workload_ids: [...allowedOrbIds] } });
    }}>
      <header className="edit-user-header">
        <h2 id={`${id}-title`}>Allowed Orbs</h2>
        <p id={`${id}-description`}>Networking / Save changes</p>
        <Button ref={close} aria-label="Close Allowed Orbs" onClick={onCancel}><X size={14} aria-hidden="true" /></Button>
      </header>
      <div className="virtual-ip-body allowed-orbs-body">
        <dl className="allowed-orbs-details">
          <dt>Virtual IP</dt><dd><code>{row.address}</code></dd>
          <dt>Subnet</dt><dd>{row.subnet.name}</dd>
        </dl>
        <Collapsible className="allowed-orbs-picker" disabled={readOnly}>
          <Label id={`${id}-picker-label`} htmlFor={`${id}-picker`}>Allowed Orbs</Label>
          <CollapsibleTrigger asChild>
            <Button ref={picker} id={`${id}-picker`} aria-labelledby={`${id}-picker-label`}
              aria-describedby={`${id}-selection ${id}-hint`}>
              <span id={`${id}-selection`}>{selected.map(orb => orb.name).join(", ") || "None"}</span>
              <ChevronDown size={14} aria-hidden="true" />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <fieldset disabled={readOnly}>
              <legend className="visually-hidden">Eligible Orbs</legend>
              {!orbs.length && <p>No eligible Orbs.</p>}
              {orbs.map(orb => <Label key={orb.id}>
                <Checkbox checked={allowedOrbIds.includes(orb.id)} onCheckedChange={checked => {
                  if (readOnly) return;
                  onDraftChange(checked === true ? [...allowedOrbIds, orb.id] :
                    allowedOrbIds.filter(orbId => orbId !== orb.id));
                }} />
                {orb.name}
              </Label>)}
            </fieldset>
          </CollapsibleContent>
        </Collapsible>
        <dl className="allowed-orbs-details">
          <dt>Current holder</dt><dd>{row.holder?.name ?? (row.state === "unheld" ? "nobody" : "Unavailable")}</dd>
        </dl>
        <p id={`${id}-hint`}>Only selected Orbs on this subnet may hold the virtual IP.</p>
        {!row.canUpdate && <p role="status">You don’t have permission to edit allowed Orbs.</p>}
        <ValidationMessage scope="form" messages={failure ?? []} />
        <div className="allowed-orbs-map" role="group" aria-label="Virtual IP and Orbs">
          <div className="allowed-orbs-card allowed-orbs-address">
            <span>Virtual IP</span><strong><code>{row.address}</code></strong>
          </div>
          {(row.holder || otherOrbs.length > 0) && <ul className="allowed-orbs-branches">
            {row.holder && <li className="allowed-orbs-card allowed-orbs-holder">
              <span>Current holder</span><strong>{row.holder.name}</strong>
            </li>}
            {otherOrbs.map(orb => <li key={orb.id} className="allowed-orbs-card">
              <span>Allowed</span><strong>{orb.name}</strong>
            </li>)}
          </ul>}
        </div>
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" pending={pending} disabled={!row.canUpdate}>Save changes</Button>
      </footer>
    </form>
  </ModalDialog>;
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
