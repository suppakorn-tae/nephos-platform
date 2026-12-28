// A45 keeps each permitted command next to the pool it affects.
import { useState, type MouseEvent } from "react";
import { Button } from "../../../components/ui/button.tsx";
import type { StoragePool } from "../../../data/contract";

const commands = {
  edit: { label: "Edit pool limits", icon: "m14 6 4 4M4 20l4.5-1L20 7.5 16.5 4 5 15.5 4 20Z" },
  refresh: { label: "Refresh pool", icon: "M20 7v5h-5M4 17v-5h5M4 8a8 8 0 0 1 13-3l3 4M4 15l3 4a8 8 0 0 0 13-3" },
  nodes: { label: "View nodes", icon: "M4 4h16v6H4zM4 14h16v6H4zM7 7h1m-1 10h1m4-10h5m-5 10h5" },
} as const;

type Command = keyof typeof commands;
export type PoolCommands = Partial<Record<Command, (pool: StoragePool, trigger: HTMLButtonElement) => void>>;

function PoolCommand({ command, pool, onClick }: {
  command: Command;
  pool: StoragePool;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const { label, icon } = commands[command];

  return <span className="pool-command"
    onPointerEnter={event => {
      if (event.pointerType === "touch") return;
      setHovered(true);
      setDismissed(false);
    }}
    onPointerLeave={() => setHovered(false)}>
    <Button className="pool-icon-button" aria-label={`${label} for ${pool.name} on ${pool.node.name}`}
      aria-haspopup={command === "edit" ? "dialog" : undefined}
      onFocus={() => { setFocused(true); setDismissed(false); }}
      onBlur={() => setFocused(false)}
      onKeyDown={event => {
        if (event.key !== "Escape" || dismissed || !(focused || hovered)) return;
        event.stopPropagation();
        setDismissed(true);
      }}
      onClick={event => { setDismissed(true); onClick(event); }}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d={icon} />
      </svg>
    </Button>
    {/* The same label is already in the button's accessible name. */}
    <span aria-hidden="true" className="pool-tooltip" hidden={dismissed || !(focused || hovered)}>{label}</span>
  </span>;
}

export function PoolActions({ pool, permitted }: { pool: StoragePool; permitted: PoolCommands }) {
  return <div className="pool-actions">
    {(Object.keys(commands) as Command[]).map(command => {
      const run = permitted[command];
      return run && <PoolCommand key={command} command={command} pool={pool}
        onClick={event => run(pool, event.currentTarget)} />;
    })}
  </div>;
}
