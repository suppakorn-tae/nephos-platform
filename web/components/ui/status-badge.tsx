// Displays status text with a visible indicator in the active theme.
import type { ReactNode } from "react";

export function StatusBadge({ children, variant = "info" }: { children: ReactNode; variant?: "info" | "shared" | "success" | "warning" | "error" | "neutral" }) {
  return <span className="status-badge" data-variant={variant}><span aria-hidden="true" />{children}</span>;
}
