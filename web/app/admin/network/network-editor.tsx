import { ArrowRight, TriangleAlert, X } from "lucide-react";
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { useEffect, useRef, useState } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import type { IpPoolUpdate } from "../../../data/contract";
import { writeBlock, type useNetworkSettings } from "./use-network-settings";
import "../../project/operations/operations.css";
import "./pool-in-use.css";

type Owner = ReturnType<typeof useNetworkSettings>;
export type PoolAllocation = { address: string; orbName: string };
export type NetworkEditorState = NonNullable<Owner["editor"]> & {
  poolInUse?: { allocation?: PoolAllocation };
};
const titles = {
  "edit-pool": "Edit IP pool",
  "default-pool": "Make default",
  "delete-pool": "Delete IP pool",
};
const submitLabels = {
  "edit-pool": "Save pool",
  "default-pool": "Make default",
  "delete-pool": "Delete pool",
};
const poolFields = [
  ["name", "Name"], ["range_start", "First address"], ["range_end", "Last address"],
] as const;

export function NetworkEditor({ editor, busy, close, submit, retryDetail, backToIpPools = close }:
  Pick<Owner, "busy" | "close" | "submit" | "retryDetail"> & { editor: NetworkEditorState; backToIpPools?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const reviewNotice = useRef<HTMLParagraphElement>(null);
  const firstField = useRef<HTMLInputElement>(null);
  const [poolDraft, setPoolDraft] = useState<IpPoolUpdate>({});
  const { target: { kind }, detail, review, problem } = editor;
  const pool = detail && "pool" in detail ? detail.pool : undefined;
  const block = detail && writeBlock(detail);
  const destructive = kind === "delete-pool";
  const inUse = destructive && !!pool && ((pool.in_use ?? 0) > 0 || !!editor.poolInUse);
  const patch: IpPoolUpdate = {};
  for (const [field] of poolFields) {
    const value = poolDraft[field]?.trim();
    if (value !== undefined && value !== pool?.[field]) patch[field] = value;
  }

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => element?.close();
  }, []);

  useEffect(() => {
    if (busy) return;
    if (inUse) heading.current?.focus();
    else if (review) (reviewNotice.current ?? heading.current)?.focus();
    else if (kind === "edit-pool") firstField.current?.focus();
  }, [busy, inUse, kind, review]);

  if (kind !== "edit-pool" && kind !== "default-pool" && kind !== "delete-pool") return null;

  if (inUse) {
    const allocation = editor.poolInUse?.allocation;
    return <ModalDialog ref={dialog} className="operations-drawer pool-in-use" aria-labelledby="network-editor-title"
      aria-describedby="pool-in-use-subtitle" onCancel={event => { event.preventDefault(); close(); }}>
      <div className="operations-layout">
        <header className="operations-header">
          <div>
            <h2 id="network-editor-title" ref={heading} tabIndex={-1}>Pool in use</h2>
            <p id="pool-in-use-subtitle">Delete IP pool</p>
          </div>
          <Button className="operations-close" aria-label="Close pool in use" onClick={close}>
            <X size={16} aria-hidden="true" />
          </Button>
        </header>
        <div className="operations-body">
          <dl className="operation-refusal-metadata">
            <div><dt>Pool</dt><dd><strong>{pool.name}</strong></dd></div>
            <div><dt>Address</dt><dd>{allocation ? <code>{allocation.address}</code> : "Unavailable"}</dd></div>
            <div><dt>Used by</dt><dd>{allocation?.orbName ?? "Unavailable"}</dd></div>
          </dl>
          <Alert tone="error" className="feedback-alert pool-in-use-notice">
            <strong><TriangleAlert size={16} aria-hidden="true" />Allocated addresses block deletion</strong>
            <p>{pool.is_default
              ? "Release all addresses in the pool and choose another default before deleting it."
              : "Release all addresses in the pool before deleting it."}</p>
          </Alert>
          {allocation && <section className="pool-allocation" aria-labelledby="pool-allocation-title">
            <h3 id="pool-allocation-title">Address allocation</h3>
            <div className="pool-allocation-path">
              <div><span>Pool · {pool.name}</span><strong><code>{allocation.address}</code></strong></div>
              <ArrowRight size={20} aria-hidden="true" />
              <div><span>Assigned to</span><strong>{allocation.orbName}</strong></div>
            </div>
          </section>}
        </div>
        <footer className="operations-footer">
          <Button onClick={close}>Close</Button>
          <Button variant="primary" onClick={backToIpPools}>Back to IP pools</Button>
        </footer>
      </div>
    </ModalDialog>;
  }

  return <ModalDialog ref={dialog} className="confirm-dialog network-editor"
    data-layout={kind === "edit-pool" ? "drawer" : undefined} aria-labelledby="network-editor-title"
    onCancel={event => { event.preventDefault(); close(); }}>
    <h2 ref={heading} tabIndex={-1} id="network-editor-title" className="confirm-dialog-title">{titles[kind]}</h2>
    {busy && <p role="status">{detail ? "Working…" : "Loading current settings…"}</p>}
    {review && detail && <Alert tone="warning">
      <p ref={reviewNotice} tabIndex={-1}>This resource changed. Review the current values below before submitting again.</p>
    </Alert>}
    {problem && <Alert tone="error">{problem}</Alert>}
    {block && <Alert tone="warning">{block}</Alert>}
    {pool && <div>
      <p><strong>{pool.name}</strong> · <code>{pool.subnet_cidr}</code></p>
      <p>Current range · <code>{pool.range_start} – {pool.range_end}</code></p>
      <p>{pool.in_use === undefined ? "Usage unavailable" : `${pool.in_use} addresses allocated`} · {pool.is_default ? "Default pool" : "Secondary pool"}</p>
      {kind === "edit-pool" && <p>Serving interfaces · {pool.bindings.map(binding =>
        [pool.nodes.find(node => node.id === binding.node_id)?.name ?? binding.node_id, binding.interface].join(" / ")).join(", ")}</p>}
      {kind === "default-pool" && <p>New Orbs will use this pool unless they select another.</p>}
    </div>}
    <form className="confirm-dialog-form" onSubmit={event => {
      event.preventDefault();
      if (busy || !detail || block) return;
      submit(patch);
    }}>
      {kind === "edit-pool" && pool && poolFields.map(([field, label], index) =>
        <FormField key={field} id={`network-${field}`} label={label}>
          {props => <Input {...props} ref={index === 0 ? firstField : undefined} required readOnly={busy}
            pattern={field === "name" ? "[a-z][a-z0-9\\-]{0,62}" : undefined}
            value={poolDraft[field] ?? pool[field]}
            onChange={event => setPoolDraft({ ...poolDraft, [field]: event.target.value })} />}
        </FormField>)}
      <div className="confirm-dialog-actions">
        <Button onClick={close} aria-disabled={busy}>{block ? "Close" : "Cancel"}</Button>
        {!busy && (!detail || block) &&
          <Button onClick={retryDetail}>Refresh resource</Button>}
        {detail && !block && <Button type="submit"
          variant={destructive ? "destructive" : "primary"} pending={busy} pendingLabel="Submitting…"
          aria-disabled={kind === "edit-pool" && !Object.keys(patch).length}>
          {submitLabels[kind]}
        </Button>}
      </div>
    </form>
  </ModalDialog>;
}
