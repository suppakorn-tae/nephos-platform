// Shared controls keep their label width and keyboard focus while a request is pending.
import type { ButtonHTMLAttributes, Ref } from "react";
import { cn } from "../../lib/utils.ts";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  pending?: boolean;
  pendingLabel?: string;
  variant?: "default" | "primary" | "destructive";
  ref?: Ref<HTMLButtonElement>;
};

export function Button({ children, pendingLabel, pending = !!pendingLabel, variant = "default",
  className, type = "button", onClick, ...props }: Props) {
  const unavailable = pending || props["aria-disabled"] === true || props["aria-disabled"] === "true";
  return (
    <button {...props} type={type} className={cn("dashboard-button", className)} data-variant={variant}
      aria-busy={pending || undefined} aria-disabled={unavailable || undefined}
      onClick={event => {
        if (unavailable) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}>
      <span className="button-label" aria-hidden={pending && !!pendingLabel || undefined}>{children}</span>
      {pendingLabel && <span className="button-pending" aria-hidden={!pending || undefined}>{pendingLabel}</span>}
    </button>
  );
}
