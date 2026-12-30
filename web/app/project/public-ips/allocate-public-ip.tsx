// Renders the N26 drawer with owner-supplied choices, draft and submission state.
"use client";

import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { useId, useLayoutEffect, useRef } from "react";
import { FormField } from "../../../components/forms/form-field";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { Button } from "../../../components/ui/button";
import type { Ref } from "../../../data/contract";
import "../../admin/users/_edit-user/edit-user.css";
import "./allocate-public-ip.css";

/** The optional pool and attachment IDs accepted by PublicIpCreate. */
export type AllocatePublicIpDraft = {
  pool_id?: string;
  workload_id?: string;
};

export type AllocatePublicIpProps = {
  project: Pick<Ref, "name">;
  pools: readonly Ref[];
  orbs: readonly Ref[];
  draft: AllocatePublicIpDraft;
  canAllocate: boolean;
  pending?: boolean;
  failure?: readonly string[];
  onDraftChange: (draft: AllocatePublicIpDraft) => void;
  onSubmit: (draft: AllocatePublicIpDraft) => void;
  onCancel: () => void;
};

export function AllocatePublicIp({
  project, pools, orbs, draft, canAllocate, pending, failure, onDraftChange, onSubmit, onCancel,
}: AllocatePublicIpProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const pool = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    pool.current?.focus();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  return (
    <ModalDialog ref={dialog} className="edit-user-drawer allocate-public-ip-drawer"
      aria-labelledby={`${id}-title`} aria-describedby={`${id}-quota`}
      onCancel={event => { event.preventDefault(); onCancel(); }}>
      <form className="edit-user-form" onSubmit={event => {
        event.preventDefault();
        if (canAllocate && !pending) onSubmit(draft);
      }}>
        <header className="edit-user-header">
          <div>
            <h2 id={`${id}-title`}>Allocate pseudo public IP</h2>
            <p>Networking / Allocate</p>
          </div>
          <Button aria-label="Close allocation" title="Close" onClick={onCancel}>×</Button>
        </header>
        <div className="allocate-public-ip-body">
          <FormField id={`${id}-pool`} label="Pool">
            {control => (
              <Select {...control} ref={pool} value={draft.pool_id ?? ""} disabled={pending}
                onValueChange={next => {
                  const { pool_id: _poolId, ...rest } = draft;
                  const poolId = next;
                  onDraftChange(poolId ? { ...rest, pool_id: poolId } : rest);
                }}>
                <SelectItem value="">Default pool</SelectItem>
                {pools.map(({ id, name }) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
              </Select>
            )}
          </FormField>
          <FormField id={`${id}-orb`} label="Attach to">
            {control => (
              <Select {...control} value={draft.workload_id ?? ""} disabled={pending}
                onValueChange={next => {
                  const { workload_id: _workloadId, ...rest } = draft;
                  const workloadId = next;
                  onDraftChange(workloadId ? { ...rest, workload_id: workloadId } : rest);
                }}>
                <SelectItem value="">Leave unassigned</SelectItem>
                {orbs.map(({ id, name }) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
              </Select>
            )}
          </FormField>
          <div className="allocate-public-ip-summary">
            <dl>
              <dt>Project</dt>
              <dd>{project.name}</dd>
            </dl>
            <p id={`${id}-quota`}>The allocation counts against the project quota until you release it back to the pool.</p>
          </div>
          <ValidationMessage scope="form" messages={failure ?? []} />
        </div>
        <footer className="edit-user-footer">
          <Button onClick={onCancel}>Cancel</Button>
          <Button type="submit" variant="primary" aria-disabled={!canAllocate}
            pending={pending ?? false} pendingLabel="Allocating">Allocate</Button>
        </footer>
      </form>
    </ModalDialog>
  );
}
