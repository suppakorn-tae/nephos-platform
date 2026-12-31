import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Switch } from "../../../components/ui/switch.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { useEffect, useId, useRef, type FormEvent } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import type { HostInterface, IpPoolCreate, ListNodeInterfacesInput } from "../../../data/contract";
import { ChooseServingInterface, type ChooseServingInterfaceProps } from "./choose-serving-interface";

export type ServingNode = { id: string; name: string } & (
  { interfaces: HostInterface[]; unavailable?: never } | { interfaces?: never; unavailable: string }
);

type Props = {
  draft: IpPoolCreate;
  nodes?: ServingNode[];
  busy: boolean;
  problem?: string;
  onChange: (draft: IpPoolCreate) => void;
  onSubmit: (draft: IpPoolCreate) => void;
  onClose: () => void;
  onRefresh: () => void;
  servingInterface?: {
    onOpen?: (input: Pick<ListNodeInterfacesInput, "node">) => void;
    drawer?: ChooseServingInterfaceProps;
  };
};

export type ServingInterfaceEditor = Props["servingInterface"];

function addressValue(value: string) {
  const octets = value.trim().split(".");
  if (octets.length !== 4 || octets.some(octet => !/^(0|[1-9][0-9]{0,2})$/.test(octet) || Number(octet) > 255)) return;
  return octets.reduce((number, octet) => number * 256 + Number(octet), 0);
}

export function AddIpPool({ draft, nodes, busy, problem, onChange, onSubmit, onClose, onRefresh, servingInterface }: Props) {
  const id = useId();
  const modal = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const ready = nodes !== undefined;
  const showRefresh = problem || nodes?.some(node => node.unavailable !== undefined)
    || (ready && !nodes.some(node => node.interfaces?.length));
  const start = addressValue(draft.range_start);
  const end = addressValue(draft.range_end);
  const count = start !== undefined && end !== undefined && end >= start ? end - start + 1 : undefined;

  useEffect(() => {
    const dialog = modal.current;
    dialog?.showModal();
    title.current?.focus();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    if (problem) feedback.current?.focus();
    else if (ready && !started.current) {
      started.current = true;
      name.current?.focus();
    }
  }, [problem, ready]);

  function field(key: "name" | "subnet_cidr" | "range_start" | "range_end", label: string, hint?: string) {
    return <FormField id={`${id}-${key}`} label={label} hint={hint}>
      {control => <Input {...control} ref={key === "name" ? name : undefined} value={draft[key]} readOnly={busy}
        className={key === "name" ? control.className : `${control.className} add-ip-pool-address`}
        autoComplete="off" spellCheck={false} required
        pattern={key === "name" ? "[a-z][a-z0-9\\-]{0,62}" : undefined}
        onChange={event => onChange({ ...draft, [key]: event.target.value })} />}
    </FormField>;
  }

  function selectInterface(nodeId: string, value: string) {
    const bindings = draft.bindings.filter(binding => binding.node_id !== nodeId);
    if (value) bindings.push({ node_id: nodeId, interface: value });
    onChange({ ...draft, bindings });
  }

  const submitDisabled = busy || !ready || draft.bindings.length === 0;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitDisabled) return;
    onSubmit({
      ...draft,
      subnet_cidr: draft.subnet_cidr.trim(),
      range_start: draft.range_start.trim(),
      range_end: draft.range_end.trim(),
    });
  }

  return <><ModalDialog ref={modal} className="confirm-dialog network-editor add-ip-pool"
    data-interface-picker={servingInterface?.drawer ? "" : undefined}
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="add-ip-pool-header">
      <h2 ref={title} tabIndex={-1} id={`${id}-title`} className="confirm-dialog-title">Add IP pool</h2>
      <Button className="add-ip-pool-close" aria-label="Close" disabled={busy} onClick={onClose}>
        <span aria-hidden="true">×</span>
      </Button>
      <p id={`${id}-description`}>Addresses on the LAN that Orbs can use as pseudo public IPs.</p>
    </header>
    <form onSubmit={submit} className="add-ip-pool-form">
      <div className="add-ip-pool-body">
        {busy && <p role="status">{ready ? "Working…" : "Loading serving interfaces…"}</p>}
        {problem && <div ref={feedback} tabIndex={-1}><Alert tone="error">{problem}</Alert></div>}
        {field("name", "Name", "Lowercase letters, digits and dashes. Start with a letter.")}
        {field("subnet_cidr", "Subnet", "Any prefix length, such as /24 or /16.")}
        <div className="add-ip-pool-range">
          {field("range_start", "First address")}
          {field("range_end", "Last address", count === undefined ? undefined : `${count} ${count === 1 ? "address" : "addresses"}`)}
        </div>
        <p className="form-field-hint">Keep the range outside the router’s DHCP range.</p>
        <fieldset className="add-ip-pool-interfaces">
          <legend className="form-field-label">Serving interfaces</legend>
          <p className="form-field-hint">Choose an interface from Strata on each node that reaches this LAN.</p>
          {nodes?.length === 0 && <p>No serving nodes are available.</p>}
          {nodes?.map(node => {
            const selection = draft.bindings.find(binding => binding.node_id === node.id)?.interface ?? "";
            if (servingInterface) return <div key={node.id} className="add-ip-pool-node">
              <span>{node.name}</span>
              <div>
                {servingInterface.onOpen && <Button disabled={busy}
                  aria-label={`Choose serving interface for ${node.name}`}
                  onClick={() => servingInterface.onOpen?.({ node: node.id })}>Choose interface</Button>}
                <span className="form-field-hint">{selection || node.unavailable || "No interface selected"}</span>
              </div>
            </div>;
            return node.interfaces?.length
              ? <FormField key={node.id} id={`${id}-${node.id}`} label={node.name}>
                  {control => <Select {...control} value={selection} disabled={busy}
                    onValueChange={next => selectInterface(node.id, next)}>
                    <SelectItem value="">Not selected</SelectItem>
                    {node.interfaces.map(item => <SelectItem key={item.name} value={item.name}>
                      {item.name}{item.vlan_id !== undefined && ` · VLAN ${item.vlan_id}`}{!item.link_up && " · Link down"}
                    </SelectItem>)}
                  </Select>}
                </FormField>
              : <div key={node.id} className="add-ip-pool-node">
                  <span>{node.name}</span><span className="form-field-hint">{node.unavailable ?? "No interfaces reported"}</span>
                </div>;
          })}
          {ready && <p className="form-field-hint">Only selected nodes can host Orbs using this pool.</p>}
          {showRefresh && <Button onClick={onRefresh} disabled={busy}>Refresh interfaces</Button>}
        </fieldset>
        <Label className="add-ip-pool-default">
          <Switch checked={draft.is_default ?? false} disabled={busy}
            onCheckedChange={next => onChange({ ...draft, is_default: next })} />
          Make this the default pool
        </Label>
      </div>
      <div className="confirm-dialog-actions add-ip-pool-footer">
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={submitDisabled}>Add pool</Button>
      </div>
    </form>
  </ModalDialog>
  {servingInterface?.drawer && <ChooseServingInterface key={servingInterface.drawer.node} {...servingInterface.drawer} />}
  </>;
}
