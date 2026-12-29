import { useState } from "react";
import { Button } from "../../../components/ui/button.tsx";

type Action = (trigger: HTMLButtonElement) => void;

type Props = {
  name: string;
  onView?: Action;
  onCopy?: Action;
  onRemove?: Action;
};

const commands = [
  { id: "view", label: "View", hint: "View key",
    icon: "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" },
  { id: "copy", label: "Copy", hint: "Copy public key",
    icon: "M8 16H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v3M9 8h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" },
  { id: "remove", label: "Remove", hint: "Remove key",
    icon: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13m-8 3v7m4-7v7" },
] as const;

// G27 reserves a slot for each command. The feature owner supplies permitted callbacks.
export function SshKeyActions({ name, onView, onCopy, onRemove }: Props) {
  const actions = { view: onView, copy: onCopy, remove: onRemove };
  const [dismissed, setDismissed] = useState<keyof typeof actions>();

  return <div className="ssh-keys-row-actions">
    {commands.map(({ id, label, hint, icon }) => {
      const invoke = actions[id];
      return <span className="ssh-key-action" key={id} onPointerEnter={() => setDismissed(undefined)}>
        {invoke && <>
          <Button className="ssh-key-action-button" data-action={id} aria-label={`${label} ${name}`}
            onFocus={() => setDismissed(undefined)}
            onKeyDown={event => {
              if (event.key === "Escape") setDismissed(id);
            }}
            onClick={event => {
              event.currentTarget.focus();
              setDismissed(id);
              invoke(event.currentTarget);
            }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={icon} />
            </svg>
            <span className="ssh-key-action-label">{label}</span>
          </Button>
          {dismissed !== id && <span className="ssh-key-action-tooltip" role="tooltip">{hint}</span>}
        </>}
      </span>;
    })}
  </div>;
}
