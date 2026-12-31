// Flow 7 entry form and A4 presentation. The owner supplies the one-time command verbatim.
import { ModalDialog } from "../../../components/ui/dialog.tsx";
import { Checkbox } from "../../../components/ui/checkbox.tsx";
import { Input } from "../../../components/ui/input.tsx";
import { Label } from "../../../components/ui/label.tsx";
import { Textarea } from "../../../components/ui/textarea.tsx";
import { useLayoutEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Alert } from "../../../components/feedback/alert";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import type { JoinTokenCreate } from "../../../data/contract";
import "../users/_edit-user/edit-user.css";
import { JoinTokenExpired } from "./join-token-expired";
import type { Enrollment } from "./use-node-enrollment";
import { SelectNodeDisks } from "./select-node-disks";
import type { NodeDiskSelection } from "./select-node-disks";
import "./add-node.css";

type Props = {
  state: Enrollment & { diskSelection?: NodeDiskSelection };
  denied: boolean;
  onGenerate: (draft: JoinTokenCreate & { node_name: string }) => void;
  onCopy: () => void;
  onBack: () => void;
  onClose: () => void;
};

const expiryTime = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "shortOffset",
});

export function AddNode({ state, denied, onGenerate, onCopy, onBack, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const disksInput = useRef<HTMLTextAreaElement>(null);
  const [name, setName] = useState("");
  const [paths, setPaths] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [disksTouched, setDisksTouched] = useState(false);
  const [clearedName, setClearedName] = useState<readonly string[]>();
  const [clearedDisks, setClearedDisks] = useState<readonly string[]>();
  const [automation, setAutomation] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const editing = state.kind === "edit";
  const diskSelection = editing ? state.diskSelection : undefined;
  const choosingDevices = pickerOpen && diskSelection?.inventory && diskSelection.picker?.onToggleDevice;
  const pending = editing && (state.pending || diskSelection?.importPending);
  const validation = editing && !diskSelection ? state.validation : undefined;
  const serverNameMessages = validation?.name;
  const serverDisksMessages = validation?.disks;
  const node_name = name.trim();
  const disks = paths.split("\n").map(path => path.trim()).filter(Boolean);
  const invalidName = !/^[a-z][a-z0-9-]{0,62}$/.test(node_name);
  const invalidDisks = automation && (!disks.length || new Set(disks).size !== disks.length
    || disks.some(path => !path.startsWith("/dev/") || path === "/dev/"));
  const nameError = nameTouched && invalidName && "Use up to 63 lowercase letters, digits and dashes. Start with a letter.";
  const disksError = disksTouched && invalidDisks && "Enter distinct device paths under /dev, one per line.";
  const nameMessages = nameError ? [nameError] : serverNameMessages === clearedName ? undefined : serverNameMessages;
  const disksMessages = disksError ? [disksError] : serverDisksMessages === clearedDisks ? undefined : serverDisksMessages;

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useLayoutEffect(() => {
    if (editing) nameInput.current?.focus();
    else heading.current?.focus();
  }, [editing, state.kind]);
  useLayoutEffect(() => {
    if (validation?.name.length) nameInput.current?.focus();
    else if (validation?.disks.length) disksInput.current?.focus();
  }, [validation]);

  const clearDisks = () => {
    setPaths("");
    setDisksTouched(false);
    setClearedDisks(validation?.disks);
  };

  const dismiss = () => {
    if (pending) return;
    dialog.current?.close();
    onClose();
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending || denied) return;
    setNameTouched(true);
    setDisksTouched(automation);
    if (invalidName || invalidDisks) {
      (invalidName ? nameInput.current : disksInput.current)?.focus();
      return;
    }
    const [disk_device, ...additional] = disks;
    onGenerate({ node_name, disk_device, additional_disk_devices: additional.length ? additional : undefined });
  };

  return <ModalDialog ref={dialog} className="edit-user-drawer add-node-drawer" aria-labelledby="add-node-title"
    aria-describedby={state.kind === "ready" ? "add-node-destination" : diskSelection ? "add-node-intro" : undefined}
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id="add-node-title" tabIndex={-1} ref={heading}>{editing ? "Add node"
          : state.kind === "ready" ? "Join command ready" : "Join token expired"}</h2>
        {diskSelection && <p id="add-node-intro">{choosingDevices ? "Optional storage selection for unattended joins."
          : "Generate a one-time command to run on the new compute node."}</p>}
        {state.kind === "ready" && <p id="add-node-destination">
          Run on {state.target.host} to join {state.token.cluster_name} ({state.token.vip_address}).
        </p>}
        {state.kind === "expired" && <p>Add node</p>}
      </div>
      <Button disabled={pending} aria-label="Close" onClick={dismiss}><span aria-hidden="true">×</span></Button>
    </header>
    {editing ? diskSelection ? <SelectNodeDisks selection={diskSelection} state={state} denied={denied} nameInput={nameInput}
      pickerOpen={pickerOpen} onPickerOpenChange={setPickerOpen} onGenerate={onGenerate} onClose={dismiss} />
      : <form className="edit-user-form" onSubmit={submit} noValidate>
      <div className="edit-user-body add-node-body">
        {state.error && <Alert tone="error">{state.error}{state.requestId && ` Request ID ${state.requestId}.`}</Alert>}
        <FormField id="add-node-host" label="Name" messages={nameMessages}>
          {control => <Input {...control} ref={nameInput} autoComplete="off" required readOnly={pending}
            value={name} onBlur={() => setNameTouched(true)}
            onChange={event => { setName(event.target.value); setClearedName(validation?.name); }} />}
        </FormField>
        <p id="add-node-disk-status" role="status">{automation
          ? "Strata initializes the selected disks without further confirmation when you run the join command."
          : "Strata discovers storage on the new node and asks you to confirm before initialization."}</p>
        <Label className="add-node-automation"><Checkbox checked={automation} disabled={pending}
          onCheckedChange={next => { setAutomation(next === true); clearDisks(); }} /> Select disks for automation</Label>
        {automation && <FormField id="add-node-disks" label="Device paths" hint="Enter one disk or partition path per line, in pool order."
          messages={disksMessages}>
          {control => <Textarea {...control} ref={disksInput} rows={3} required readOnly={pending} spellCheck={false}
            aria-describedby={["add-node-disk-status", control["aria-describedby"]].filter(Boolean).join(" ")}
            value={paths} onBlur={() => setDisksTouched(true)}
            onChange={event => { setPaths(event.target.value); setClearedDisks(validation?.disks); }} />}
        </FormField>}
        {!state.error && state.requestId && <p>Request ID {state.requestId}.</p>}
      </div>
      <footer className="edit-user-footer">
        <Button disabled={pending} onClick={dismiss}>Cancel</Button>
        <Button type="submit" variant="primary" pending={pending ?? false} pendingLabel="Generating…"
          aria-disabled={denied}>Generate join command</Button>
      </footer>
    </form> : state.kind === "ready" ? <>
      <div className="edit-user-body add-node-body">
        <div className="add-node-command-heading">
          <h3 id="add-node-command-title">One-time command</h3>
          <time dateTime={state.token.expires_at} title={new Date(state.token.expires_at).toLocaleString()}>
            Expires at {expiryTime.format(new Date(state.token.expires_at))}
          </time>
        </div>
        <div className="add-node-command" role="group" aria-labelledby="add-node-command-title">
          <pre><code>{state.token.command}</code></pre>
          <Button aria-label="Copy join command" title="Copy join command" onClick={onCopy}
            aria-describedby={state.target.devices.length ? "add-node-command-guidance" : undefined}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>
            </svg>
          </Button>
        </div>
        <p id="add-node-command-guidance" className="add-node-guidance">{state.target.devices.length
          ? "Strata verifies the selected devices and initializes one storage pool per device without further confirmation."
          : "Strata discovers storage on the new node. Choose and confirm it in the terminal before initialization."}</p>
        <p role="status" className="add-node-copy-status">{state.copyStatus}</p>
      </div>
      <footer className="edit-user-footer"><Button variant="primary" onClick={dismiss}>Done</Button></footer>
    </> : <JoinTokenExpired target={state.target} canReturn={!denied} onBack={onBack} onClose={dismiss} />}
  </ModalDialog>;
}
