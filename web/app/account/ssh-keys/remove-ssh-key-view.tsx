// G21 renders the selected key and its impact. The directory owner performs the write.
import * as AlertDialog from "../../../components/ui/alert-dialog.tsx";
import { Button } from "../../../components/ui/button.tsx";
import { ConfirmDialog } from "../../../components/ui/confirm-dialog.tsx";
import type { SshKey } from "../../../data/contract.ts";

type Props = {
  target: Pick<SshKey, "name">;
  impact: string;
  pending: boolean;
  messages?: readonly string[];
  onClose: () => void;
  onConfirm: () => Promise<void>;
};

export function RemoveSshKeyView({ target, impact, pending, messages, onClose, onConfirm }: Props) {
  return <ConfirmDialog
    trigger={<Button type="button" tabIndex={-1} className="visually-hidden" aria-hidden="true" />}
    open
    onOpenChange={open => { if (!open && !pending) onClose(); }}
    title={`Remove ${target.name} from saved keys?`}
    description={<>
      <span className="ssh-key-remove-impact">{impact}</span>
      <AlertDialog.Cancel asChild>
        <Button className="ssh-key-remove-close" aria-label="Close confirmation" aria-disabled={pending}>
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M2.5 2.5l9 9M11.5 2.5l-9 9" stroke="currentColor" strokeLinecap="round" />
          </svg>
        </Button>
      </AlertDialog.Cancel>
    </>}
    confirmLabel="Remove key"
    pendingLabel="Removing…"
    destructive
    messages={messages}
    onConfirm={onConfirm}
    onConfirmError={onClose}
  />;
}
