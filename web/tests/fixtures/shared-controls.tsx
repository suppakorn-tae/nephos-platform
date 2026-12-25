// Mounts shared dashboard controls with a synthetic mutation supplied by the browser test.
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ToastProvider, useToasts } from "../../components/feedback/toast";
import { FormField } from "../../components/forms/form-field";
import { createSubmitGuard } from "../../components/forms/submit-guard";
import { Button } from "../../components/ui/button";
import { ConfirmDialog } from "../../components/ui/confirm-dialog";

declare global {
  interface Window {
    saveInterface: (name: string) => Promise<boolean>;
  }
}

function Controls() {
  const { show } = useToasts();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [pending, setPending] = useState(false);
  const [submit] = useState(() => createSubmitGuard(setPending));
  const input = useRef<HTMLInputElement>(null);

  return <main className="route-shell">
    <h1>Shared controls fixture</h1>
    <ConfirmDialog trigger={<Button>Remove interface</Button>}
      open={open} onOpenChange={setOpen}
      title="Remove tenant uplink?" description="Traffic through this interface will stop."
      confirmLabel="Remove" pendingLabel="Removing…" destructive
      onConfirm={async () => {
        if (await window.saveInterface("remove-tenant-uplink")) setOpen(false);
      }}
      onConfirmError={() => show({ tone: "error", message: "Couldn’t remove the interface." })} />
    <form onSubmit={event => {
      event.preventDefault();
      void submit(async () => {
        if (!name.trim()) {
          setInvalid(true);
          input.current?.focus();
          return;
        }
        const saved = await window.saveInterface(name);
        show(saved
          ? { tone: "success", message: "Interface saved." }
          : { tone: "error", message: "Couldn’t save the interface.", reason: "Try again.", requestId: "fixture-01" });
      });
    }}>
      <FormField id="interface-name" label="Interface name" hint="Use the inventory name."
        messages={invalid ? ["Enter an interface name."] : []}>
        {control => <input {...control} ref={input} value={name} onChange={event => {
          setName(event.target.value);
          if (event.target.value.trim()) setInvalid(false);
        }} />}
      </FormField>
      <Button type="submit" variant="primary" pending={pending} pendingLabel="Saving…">Save interface</Button>
    </form>
  </main>;
}

createRoot(document.getElementById("fixture")!).render(<ToastProvider><Controls /></ToastProvider>);
