import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { useEffect, useRef, useState } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import type { IpPoolUpdate } from "../../../data/contract";
import { writeBlock, type useNetworkSettings } from "./use-network-settings";

type Owner = ReturnType<typeof useNetworkSettings>;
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

export function NetworkEditor({ editor, busy, close, submit, retryDetail }: Pick<Owner, "busy" | "close" | "submit" | "retryDetail">
  & { editor: NonNullable<Owner["editor"]> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const reviewNotice = useRef<HTMLParagraphElement>(null);
  const firstField = useRef<HTMLInputElement>(null);
  const [poolDraft, setPoolDraft] = useState<IpPoolUpdate>({});
  const { target: { kind }, detail, review, problem } = editor;
  const pool = detail && "pool" in detail ? detail.pool : undefined;
  const block = detail && writeBlock(detail);
  const destructive = kind === "delete-pool";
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
    if (review) (reviewNotice.current ?? heading.current)?.focus();
    else if (kind === "edit-pool") firstField.current?.focus();
  }, [busy, kind, review]);

  if (kind !== "edit-pool" && kind !== "default-pool" && kind !== "delete-pool") return null;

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
