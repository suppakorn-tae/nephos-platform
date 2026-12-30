// Renders the A68 drawer from the network settings owner's current pool and draft.
"use client";

import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { useEffect, useId, useRef, type FormEvent } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import type { AdminIpPool, IpPoolUpdate } from "../../../data/contract";
import "../users/_edit-user/edit-user.css";
import "./edit-ip-pool.css";

type Props = {
  pool: Pick<AdminIpPool, "name" | "range_start" | "range_end" | "nodes" | "bindings" | "is_default">;
  draft: IpPoolUpdate;
  interfaces?: Readonly<Record<string, readonly string[]>>;
  canSave: boolean;
  busy?: boolean;
  problem?: string;
  onChange: (draft: IpPoolUpdate) => void;
  onSubmit: (draft: IpPoolUpdate) => void;
  onClose: () => void;
};

const fields = [
  ["name", "Name"],
  ["range_start", "First address"],
  ["range_end", "Last address"],
] as const;

export function EditIpPool({ pool, draft, interfaces, canSave, busy, problem, onChange, onSubmit, onClose }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const bindings = draft.bindings ?? pool.bindings;
  const nodes = new Map(pool.nodes.map(node => [node.id, node.name]));
  for (const { node_id } of [...pool.bindings, ...bindings]) {
    if (!nodes.has(node_id)) nodes.set(node_id, node_id);
  }
  const readOnly = !canSave || busy;
  const submitDisabled = readOnly || bindings.length === 0;

  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    name.current?.focus();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  useEffect(() => {
    if (problem) feedback.current?.focus();
  }, [problem]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!submitDisabled) onSubmit(draft);
  }

  function changeInterface(nodeId: string, value: string) {
    const next = bindings.filter(binding => binding.node_id !== nodeId);
    if (value) next.push({ node_id: nodeId, interface: value });
    onChange({ ...draft, bindings: next });
  }

  return <ModalDialog ref={dialog} className="edit-user-drawer edit-ip-pool"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-subtitle`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`}>Edit IP pool</h2>
        <p id={`${id}-subtitle`}>Administration / Save pool</p>
      </div>
      <Button aria-label="Close" onClick={onClose}>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor">
          <path d="m3 3 10 10M13 3 3 13" />
        </svg>
      </Button>
    </header>
    <form className="edit-user-form" onSubmit={submit}>
      <div className="edit-user-body edit-ip-pool-body">
        {problem && <div ref={feedback} tabIndex={-1}><Alert tone="error">{problem}</Alert></div>}
        <div className="edit-ip-pool-fields">
          {fields.map(([key, label]) => <FormField key={key} id={`${id}-${key}`} label={label}>
            {control => <Input {...control} ref={key === "name" ? name : undefined}
              value={draft[key] ?? pool[key]} readOnly={readOnly} required autoComplete="off" spellCheck={false}
              pattern={key === "name" ? "[a-z][a-z0-9\\-]{0,62}" : undefined}
              data-address={key !== "name" || undefined}
              onChange={event => onChange({ ...draft, [key]: event.target.value })} />}
          </FormField>)}
        </div>
        <div className="edit-ip-pool-fields edit-ip-pool-serving">
          {[...nodes].map(([nodeId, label]) => {
            const current = pool.bindings.find(binding => binding.node_id === nodeId)?.interface;
            const selection = bindings.find(binding => binding.node_id === nodeId)?.interface ?? "";
            const choices = new Set(interfaces?.[nodeId]);
            if (current) choices.add(current);
            if (selection) choices.add(selection);

            return <FormField key={nodeId} id={`${id}-node-${nodeId}`} label={label}>
              {control => <Select {...control} value={selection} disabled={readOnly}
                onValueChange={next => changeInterface(nodeId, next)}>
                <SelectItem value="">Not selected</SelectItem>
                {[...choices].map(choice => <SelectItem key={choice} value={choice}>{choice}</SelectItem>)}
              </Select>}
            </FormField>;
          })}
          <FormField id={`${id}-default`} label="Default pool">
            {control => <Select {...control} value={(draft.is_default ?? pool.is_default) ? "yes" : "no"}
              disabled={readOnly} onValueChange={next => onChange({ ...draft, is_default: next === "yes" })}>
              <SelectItem value="yes">Yes</SelectItem>
              <SelectItem value="no">No</SelectItem>
            </Select>}
          </FormField>
        </div>
        <p className="edit-ip-pool-hint">Keep allocated addresses inside the range. A node must be able to reach this LAN to serve addresses.</p>
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" aria-disabled={submitDisabled} pending={busy}>Save pool</Button>
      </footer>
    </form>
  </ModalDialog>;
}
