// S2 renders the owner's create-volume draft and emits a scoped createVolume intent.
"use client";

import { Minus, Plus, X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type FormEvent } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { RadioGroup, RadioGroupItem } from "../../../components/ui/radio-group";
import { Select, SelectItem } from "../../../components/ui/select";
import type { Ref, StoragePool } from "../../../data/contract";
import "../../admin/users/_edit-user/edit-user.css";
import "./create-volume.css";

// The generated web bindings do not yet include createVolume (POST
// /projects/{project}/volumes) or the joins the S2 form reads: storage pools
// with node liveness (listStoragePools) and the project's Orbs (listOrbs).
// These are local projections of VolumeCreate and those read shapes; the
// owner handles authorization, the Idempotency-Key header and retries.
export type CreateVolumeBody = {
  name: string;
  size_gib: number;
  pool_id: string;
  attach_to_workload_id?: string;
};

export type CreateVolumeIntent = {
  projectId: string;
  /** Client-made UUID forwarded as the Idempotency-Key header. Dry runs never consume it. */
  idempotencyKey: string;
  body: CreateVolumeBody;
};

export type PoolChoice = {
  pool: Pick<StoragePool, "id" | "name" | "usage" | "free_disk_gib" | "state">;
  node: Ref;
  nodeUp: boolean;
};

export type AttachChoice = { id: string; name: string; node: Ref };

export type CreateVolumeFailure = { instruction: string; requestId?: string };

export type CreateVolumeDraft = {
  name: string;
  size_gib: string;
  pool_id: string;
  attach_to: string;
};

type Props = {
  projectId: string;
  projectName: string;
  draft: CreateVolumeDraft;
  pools: readonly PoolChoice[];
  orbs: readonly AttachChoice[];
  /** Project disk use once this volume commits; a null cap means unlimited. */
  diskUseAfterGib: number;
  diskCapGib: number | null;
  canCreate: boolean;
  pending?: boolean;
  failure?: CreateVolumeFailure;
  onDraftChange: (draft: CreateVolumeDraft) => void;
  onSubmit: (intent: CreateVolumeIntent) => void;
  onClose: () => void;
};

export function formatGib(gib: number) {
  return gib >= 1024
    ? `${Math.round(gib / 102.4) / 10} TiB`
    : `${gib.toLocaleString("en-US")} GiB`;
}

export function formatGiB(gib: number) {
  return `${gib.toLocaleString("en-US")} GiB`;
}

export function CreateVolume({ projectId, projectName, draft, pools, orbs, diskUseAfterGib,
  diskCapGib, canCreate, pending = false, failure, onDraftChange, onSubmit, onClose }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const idempotencyKey = useRef(crypto.randomUUID()).current;
  const editable = canCreate && !pending;

  const selectable = pools.filter(choice => choice.nodeUp);
  const selected = selectable.find(choice => choice.pool.id === draft.pool_id) ?? selectable[0];
  const name = draft.name;
  const nameInvalid = !name.trim() || Array.from(name).length > 63;
  const size = Number(draft.size_gib);
  const sizeInvalid = !/^[0-9]+$/.test(draft.size_gib) || !Number.isSafeInteger(size) || size < 1;
  const nodeOrbs = orbs.filter(orb => orb.node.id === selected?.node.id);
  const attached = nodeOrbs.find(orb => orb.id === draft.attach_to);
  const overCap = diskCapGib !== null && diskUseAfterGib > diskCapGib;
  const canSubmit = editable && !nameInvalid && !sizeInvalid && Boolean(selected);

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    nameField.current?.focus();
    nameField.current?.select();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  function pickPool(poolId: string) {
    const choice = pools.find(pool => pool.pool.id === poolId);
    const keepAttach = choice && orbs.some(orb => orb.id === draft.attach_to && orb.node.id === choice.node.id);
    onDraftChange({ ...draft, pool_id: poolId, attach_to: keepAttach ? draft.attach_to : "" });
  }

  function step(delta: number) {
    const current = sizeInvalid ? 0 : size;
    onDraftChange({ ...draft, size_gib: String(Math.max(1, current + delta)) });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || !selected) return;
    onSubmit({
      projectId,
      idempotencyKey,
      body: {
        name: name.trim(),
        size_gib: size,
        pool_id: selected.pool.id,
        ...(attached ? { attach_to_workload_id: attached.id } : {}),
      },
    });
  }

  return <ModalDialog ref={dialog} className="edit-user-drawer create-volume-drawer"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-subtitle`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`}>Create volume</h2>
        <p id={`${id}-subtitle`}>An empty disk. Attach it to an Orb on the same node.</p>
      </div>
      <Button aria-label="Close create volume" title="Close" onClick={onClose}><X size={16} aria-hidden="true" /></Button>
    </header>
    <form className="edit-user-form" autoComplete="off" onSubmit={submit}>
      <div className="create-volume-body">
        {failure && <Alert tone="error"><strong>Couldn’t create volume. </strong>
          {failure.instruction}{failure.requestId && <> Request ID {failure.requestId}.</>}</Alert>}
        {overCap && <Alert tone="warning">
          This volume would take {projectName} past its disk cap of {formatGiB(diskCapGib)}. Creates over the cap are rejected.
        </Alert>}
        {!canCreate && <p className="form-field-hint">You need permission to create volumes.</p>}
        <FormField id={`${id}-name`} label="Name"
          messages={nameInvalid ? ["Enter a name with 1 to 63 characters."] : undefined}>
          {control => <Input {...control} ref={nameField} value={name} readOnly={!editable} maxLength={63}
            onChange={event => onDraftChange({ ...draft, name: event.target.value })} />}
        </FormField>
        <FormField id={`${id}-size`} label="Size" hint="Volumes grow later, never shrink."
          messages={sizeInvalid ? ["Enter a whole number of GiB, 1 or more."] : undefined}>
          {control => <div className="create-volume-size">
            <div className="create-volume-size-box">
              <Input {...control} inputMode="numeric" value={draft.size_gib}
                readOnly={!editable} onChange={event => onDraftChange({ ...draft, size_gib: event.target.value })} />
              <span className="create-volume-size-unit" aria-hidden="true">GiB</span>
            </div>
            <Button className="create-volume-step" aria-label="Decrease size by 1 GiB"
              aria-disabled={!editable || sizeInvalid || size <= 1} onClick={() => step(-1)}>
              <Minus size={14} aria-hidden="true" />
            </Button>
            <Button className="create-volume-step" aria-label="Increase size by 1 GiB"
              aria-disabled={!editable} onClick={() => step(1)}>
              <Plus size={14} aria-hidden="true" />
            </Button>
          </div>}
        </FormField>
        <div>
          <h3 id={`${id}-pools`} className="create-volume-section">Node and pool</h3>
          <RadioGroup className="create-volume-pool-list" aria-labelledby={`${id}-pools`}
            value={selected?.pool.id ?? ""} onValueChange={pickPool} disabled={!editable}>
            <div className="create-volume-pool-head" aria-hidden="true">
              <span /><span>Node</span><span>Pool</span><span>Free</span><span>Used</span>
            </div>
            {pools.map(choice => {
              const down = !choice.nodeUp;
              const percent = Math.round((choice.pool.usage ?? 0) * 100);
              const free = down || choice.pool.free_disk_gib === undefined ? "—" : formatGib(choice.pool.free_disk_gib);
              return <Label className="create-volume-pool-row" key={choice.pool.id} data-down={down || undefined}>
                <RadioGroupItem value={choice.pool.id} disabled={down}
                  aria-label={down ? `${choice.node.name}, ${choice.pool.name}, node down`
                    : `${choice.node.name}, ${choice.pool.name}, ${free} free, ${percent}% used`} />
                <span>{choice.node.name}</span>
                <span>{choice.pool.name}</span>
                <span>{free}</span>
                <span className="create-volume-pool-used">{down
                  ? <span className="create-volume-pool-down">Node down</span>
                  : <>
                    <span className="create-volume-usage-track" aria-hidden="true">
                      <span style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
                    </span>
                    {percent}%
                  </>}</span>
              </Label>;
            })}
          </RadioGroup>
        </div>
        <FormField id={`${id}-attach`}
          label={<span>Attach to <span className="create-volume-optional">optional</span></span>}
          hint={`Only Orbs on ${selected?.node.name ?? "the selected node"} are listed.`}>
          {control => <Select {...control} value={attached?.id ?? ""} disabled={!editable}
            onValueChange={value => onDraftChange({ ...draft, attach_to: value })}>
            <SelectItem value="">Do not attach</SelectItem>
            {nodeOrbs.map(orb => <SelectItem key={orb.id} value={orb.id}>{`${orb.name} (${orb.node.name})`}</SelectItem>)}
          </Select>}
        </FormField>
        <p className="create-volume-disk">
          <span>{projectName} disk use after this</span>
          <span>{formatGiB(diskUseAfterGib)} · {diskCapGib === null ? "no cap" : `${formatGiB(diskCapGib)} cap`}</span>
        </p>
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onClose} aria-disabled={pending}>Cancel</Button>
        <Button type="submit" variant="primary" pending={pending} pendingLabel="Creating…"
          aria-disabled={!canSubmit}>Create volume</Button>
      </footer>
    </form>
  </ModalDialog>;
}
