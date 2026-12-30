// Renders the A67 commands supplied by the network settings owner.
import { useState } from "react";
import { Button } from "../../../components/ui/button";
import type { AdminIpPool } from "../../../data/contract";

const commands = [
  { kind: "edit-pool", label: "Edit pool", name: (pool: string) => `Edit pool ${pool}`,
    icon: "m14 6 4 4M4 20l4.5-1L20 7.5 16.5 4 5 15.5 4 20Z" },
  { kind: "default-pool", label: "Make default", name: (pool: string) => `Make ${pool} the default pool`,
    icon: "m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.6l6.2-.9L12 3Z" },
  { kind: "delete-pool", label: "Delete pool", name: (pool: string) => `Delete pool ${pool}`,
    icon: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7" },
] as const;

type Command = (typeof commands)[number];
type OpenCommand = (id: AdminIpPool["id"], trigger: HTMLButtonElement) => void;
type Props = {
  pool: Pick<AdminIpPool, "id" | "name">;
  permitted: Partial<Record<Command["kind"], OpenCommand>>;
  busy?: boolean;
};

function CommandButton({ command, pool, open, busy }: {
  command: Command; pool: Props["pool"]; open: OpenCommand; busy?: boolean;
}) {
  const [dismissed, setDismissed] = useState(false);
  return <span className="ip-pool-command" data-command={command.kind} data-dismissed={dismissed}
    onPointerEnter={() => setDismissed(false)}>
    <Button className="ip-pool-command-button" aria-label={command.name(pool.name)} aria-haspopup="dialog" aria-disabled={busy}
      onFocus={() => setDismissed(false)}
      onKeyDown={event => {
        if (event.key === "Escape") setDismissed(true);
      }}
      onClick={event => {
        setDismissed(true);
        open(pool.id, event.currentTarget);
      }}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d={command.icon} />
      </svg>
    </Button>
    <span className="ip-pool-command-label" aria-hidden="true">{command.label}</span>
  </span>;
}

export function IpPoolActions({ pool, permitted, busy }: Props) {
  return <div className="ip-pool-actions">
    {commands.map(command => {
      const open = permitted[command.kind];
      return open && <CommandButton key={command.kind} command={command} pool={pool} open={open} busy={busy} />;
    })}
  </div>;
}
