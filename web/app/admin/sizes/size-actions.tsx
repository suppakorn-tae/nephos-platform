import { useState } from "react";
import { Button } from "../../../components/ui/button";

export type SizeAction = "edit" | "delete";

const commands = [
  { action: "edit", label: "Edit", icon: "m13.5 6.5 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z" },
  { action: "delete", label: "Delete", icon: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13m-8 3v7m4-7v7" },
] as const;

export function SizeActions({ name, disabledReason, onAction }: {
  name: string;
  disabledReason?: string;
  onAction: (action: SizeAction, trigger: HTMLButtonElement) => void;
}) {
  const [suppressed, setSuppressed] = useState<SizeAction>();

  return <div className="sizes-actions">
    {commands.map(({ action, label, icon }) => <span className="sizes-action" key={action}
      onPointerEnter={() => setSuppressed(undefined)}>
      <Button className="sizes-action-button" data-action={action} aria-label={`${label} ${name}`}
        disabled={!!disabledReason} title={disabledReason}
        onFocus={() => setSuppressed(undefined)}
        onKeyDown={event => {
          if (event.key === "Escape") setSuppressed(action);
        }}
        onClick={event => {
          setSuppressed(action);
          onAction(action, event.currentTarget);
        }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={icon} />
        </svg>
        <span>{label}</span>
      </Button>
      {!disabledReason && suppressed !== action && <span className="sizes-action-tooltip" role="tooltip">
        {label} size
      </span>}
    </span>)}
  </div>;
}
