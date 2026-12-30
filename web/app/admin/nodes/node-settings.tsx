// A40 displays the node owner's saved values, draft and action state.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Select, SelectItem } from "../../../components/ui/select.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { useLayoutEffect, useRef } from "react";
import type { FormEvent } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import type { Node } from "../../../data/contract";
import type { Draft, Field, SettingsGroup, SettingsNotice } from "./use-nodes";
import "../users/_edit-user/edit-user.css";
import "./node-settings.css";

type Props = {
  node: Node;
  draft: Draft;
  editable: boolean;
  changed: Record<SettingsGroup, boolean>;
  saving?: SettingsGroup;
  notice?: SettingsNotice;
  fields: Partial<Record<Field, string[]>>;
  onEdit: <K extends Field>(field: K, value: Draft[K]) => void;
  onSave: (group: SettingsGroup) => void;
  onClose: () => void;
};

export function NodeSettings({ node, draft, editable, changed, saving, notice, fields, onEdit, onSave, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => element?.close();
  }, []);

  useLayoutEffect(() => {
    if (saving) return;
    const invalid = dialog.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (invalid) invalid.focus();
    else if (notice && notice.kind !== "saved") feedback.current?.focus();
  }, [notice, saving]);

  const dismiss = () => {
    if (saving) return;
    dialog.current?.close();
    onClose();
  };

  const submit = (event: FormEvent<HTMLFormElement>, group: SettingsGroup) => {
    event.preventDefault();
    if (editable && !saving && changed[group]) onSave(group);
  };

  const effective = node.effective_cpu_overcommit;
  // The effective ratio is the cluster default only when the node inherits it.
  const inherited = node.cpu_overcommit === null;
  const clusterDefault = inherited && effective !== undefined ? ` of ${effective}×` : "";
  const source = inherited ? " (inherited)" : node.cpu_overcommit !== undefined ? " (node override)" : "";

  return <ModalDialog ref={dialog} className="edit-user-drawer node-settings-drawer"
    aria-labelledby="node-settings-title" aria-describedby="node-settings-subtitle"
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id="node-settings-title" tabIndex={-1} ref={heading}>Node settings</h2>
        <p id="node-settings-subtitle">Administration / Control preferences and CPU</p>
      </div>
      <Button aria-label="Close node settings" disabled={!!saving} onClick={dismiss}><span aria-hidden="true">×</span></Button>
    </header>
    <div className="edit-user-body node-settings-body">
      <dl className="node-settings-identity"><dt>Node</dt><dd>{node.name}</dd></dl>
      {notice && <div ref={feedback} tabIndex={-1}>
        <Alert tone={notice.kind === "review" ? "warning" : notice.kind === "saved" ? "info" : "error"}>
          <p>{notice.message}</p>
          {notice.kind === "review" && <dl className="node-settings-review">
            <div><dt>Saved preference</dt><dd>{node.preferred_control == null ? "Unknown" : node.preferred_control ? "Yes" : "No"}</dd></div>
            <div><dt>Saved rank</dt><dd>{node.leader_rank ?? "Unknown"}</dd></div>
            <div><dt>Saved CPU override</dt><dd>{inherited ? "Inherited" : node.cpu_overcommit === undefined ? "Unknown" : `${node.cpu_overcommit}×`}</dd></div>
          </dl>}
        </Alert>
      </div>}
      {!editable && !notice && <Alert tone="warning">Node settings are read-only. Reopen the node to check access and load its latest values.</Alert>}
      <form aria-label="Control preferences" onSubmit={event => submit(event, "control")}>
        <FormField id="node-preferred_control" label="Preferred control node" messages={fields.preferred_control}>
          {control => <Select {...control} disabled={!editable || !!saving}
            value={draft.preferred_control === undefined ? "" : String(draft.preferred_control)}
            onValueChange={next => onEdit("preferred_control", next === "true")}>
            {draft.preferred_control === undefined && <SelectItem value="" disabled>Unknown</SelectItem>}
            <SelectItem value="true">Yes</SelectItem><SelectItem value="false">No</SelectItem>
          </Select>}
        </FormField>
        <FormField id="node-leader_rank" label="Leader rank" messages={fields.leader_rank}
          hint="Lower ranks take priority. A preferred node must be online, caught up and able to serve every configured VIP. Changes remain subject to quorum.">
          {control => <Input {...control} type="number" min="0" step="1" readOnly={!editable || !!saving}
            value={draft.leader_rank} onChange={event => onEdit("leader_rank", event.target.value)} />}
        </FormField>
        <Button type="submit" pending={saving === "control"} pendingLabel="Saving…"
          aria-disabled={!editable || !!saving || !changed.control}>Save preferences</Button>
      </form>
      <form aria-label="CPU overcommit" onSubmit={event => submit(event, "cpu")}>
        <FormField id="node-cpu_overcommit" label="CPU overcommit (×)" messages={fields.cpu_overcommit}
          hint={`Minimum 1×. Clear to use the cluster default${clusterDefault}.`}>
          {control => <Input {...control} type="number" min="1" step="any" readOnly={!editable || !!saving}
            value={draft.cpu_overcommit} onChange={event => onEdit("cpu_overcommit", event.target.value)} />}
        </FormField>
        <p className="node-settings-ratio">Current ratio: {effective === undefined ? "Unknown" : `${effective}×${source}`}. Existing workloads keep running.</p>
        <Button type="submit" variant="primary" pending={saving === "cpu"} pendingLabel="Saving…"
          aria-disabled={!editable || !!saving || !changed.cpu}>Save CPU</Button>
      </form>
    </div>
    <footer className="edit-user-footer"><Button onClick={dismiss} disabled={!!saving}>Close</Button></footer>
  </ModalDialog>;
}
