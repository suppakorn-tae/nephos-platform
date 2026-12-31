// Renders C36 over C22. The Orb owner supplies the draft and handles updateOrbInterface.
"use client";

import { ChevronDown, X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { DrawerContent } from "../../../components/ui/dialog";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import type { Ref } from "../../../data/contract";
import "./orb-edit-security-groups.css";

export type InterfaceScope = { projectId: string; orbId: string; interfaceId: string };

// The current web bindings do not export InterfaceUpdate.
export type UpdateOrbInterfaceIntent = {
  target: InterfaceScope;
  ifMatch: string;
  body: { security_group_ids: string[] };
};

export type EditSecurityGroupsState = {
  ifMatch: string;
  selectedGroupIds: readonly string[];
  pending?: boolean;
  failure?: string;
  onSelectionChange: (ids: string[]) => void;
  /** Supply while the current user and draft are authorized to save. */
  onSave?: (intent: UpdateOrbInterfaceIntent) => void;
  onCancel: (target: InterfaceScope) => void;
};

const trafficHint = "Check that the selected groups allow the traffic you need before applying the change.";

export function OrbEditSecurityGroups({ target, nic, availableGroups, edit }: {
  target: InterfaceScope;
  nic: { name: string; private_ip: string; vpc: Ref; subnet: Ref; security_groups?: readonly Ref[] };
  /** The current listSecurityGroups rows for this interface's VPC. */
  availableGroups: readonly Ref[] | undefined;
  edit: EditSecurityGroupsState;
}) {
  const id = useId();
  const picker = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const { ifMatch, selectedGroupIds, pending, failure, onSelectionChange, onSave, onCancel } = edit;

  const names = new Map(nic.security_groups?.map(group => [group.id, group.name]));
  for (const group of availableGroups ?? []) names.set(group.id, group.name);
  const selected = new Set(selectedGroupIds);
  const current = new Set(nic.security_groups?.map(group => group.id));
  const editable = !!onSave && !pending && !!availableGroups && !!nic.security_groups;
  const canPick = editable && names.size > 0;
  const changed = selected.size !== current.size || [...selected].some(groupId => !current.has(groupId));
  const canSave = editable && !!ifMatch && changed && [...selected].every(groupId => names.has(groupId));

  useEffect(() => {
    const opener = document.activeElement;
    const initial = picker.current?.disabled ? close.current : picker.current;
    initial?.focus();
    return () => {
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  function dismiss() {
    if (!pending) onCancel(target);
  }

  return <>
    <div className="orb-groups-overlay" aria-hidden="true" />
    <DrawerContent className="orb-groups-drawer" aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-intro`} onDismiss={dismiss}>
      <header className="orb-groups-header">
        <div>
          <h2 id={`${id}-title`}>Edit security groups</h2>
          <p id={`${id}-intro`}>These groups control traffic for this vNIC.</p>
        </div>
        <Button ref={close} className="orb-groups-close" aria-label="Close" aria-disabled={pending} onClick={dismiss}>
          <X size={16} aria-hidden="true" />
        </Button>
      </header>
      <form onSubmit={event => {
        event.preventDefault();
        if (canSave) onSave?.({ target, ifMatch, body: { security_group_ids: [...selected] } });
      }}>
        <div className="orb-groups-fields">
          {failure && <Alert tone="error">{failure}</Alert>}
          {(!availableGroups || !nic.security_groups) && <Alert tone="warning">Security groups are unavailable.</Alert>}
          <dl>
            <dt>Virtual network interface (vNIC)</dt>
            <dd><code>{nic.name} · {nic.private_ip}</code></dd>
          </dl>
          <FormField id={`${id}-groups`} label="Security groups">
            {control => <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button {...control} ref={picker} disabled={!canPick}
                  className="orb-groups-picker" aria-describedby={`${id}-selected ${id}-traffic`}>
                  <span id={`${id}-selected`}>
                    {[...selected].map(groupId => names.get(groupId) ?? groupId).join(", ") || "None selected"}
                  </span>
                  <ChevronDown size={16} aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="orb-groups-options" align="start">
                {[...names].map(([groupId, name]) => <DropdownMenuCheckboxItem key={groupId}
                  checked={selected.has(groupId)} disabled={!editable}
                  onSelect={event => event.preventDefault()}
                  onCheckedChange={checked => onSelectionChange(checked
                    ? [...selected, groupId] : [...selected].filter(id => id !== groupId))}>
                  {name}
                </DropdownMenuCheckboxItem>)}
              </DropdownMenuContent>
            </DropdownMenu>}
          </FormField>
          <dl>
            <dt>VPC / subnet</dt>
            <dd>{nic.vpc.name} / {nic.subnet.name}</dd>
          </dl>
          <p id={`${id}-traffic`}>{trafficHint}</p>
        </div>
        <footer className="orb-groups-footer">
          <Button aria-disabled={pending} onClick={dismiss}>Cancel</Button>
          <Button variant="primary" type="submit" aria-disabled={!canSave}
            pending={pending ?? false} pendingLabel="Saving…">Save groups</Button>
        </footer>
      </form>
    </DrawerContent>
  </>;
}
