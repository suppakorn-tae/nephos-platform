// Gives an input-controlled list of options its accessible name and role.
import type { ReactNode } from "react";

export function Listbox({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return <div id={id} role="listbox" aria-label={label}>{children}</div>;
}
