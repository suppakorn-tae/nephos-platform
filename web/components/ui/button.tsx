// Shared controls keep their label width and keyboard focus while a request is pending.
import type { ButtonHTMLAttributes, Ref } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { pendingLabel?: string; ref?: Ref<HTMLButtonElement> };

export function Button({ children, pendingLabel, className, type = "button", onClick, ...props }: Props) {
  const unavailable = !!pendingLabel || props["aria-disabled"] === true || props["aria-disabled"] === "true";
  return (
    <button {...props} type={type} className={["dashboard-button", className].filter(Boolean).join(" ")}
      aria-busy={pendingLabel ? true : undefined} aria-disabled={unavailable || undefined}
      onClick={event => {
        if (unavailable) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}>
      <span className="button-label" aria-hidden={pendingLabel ? true : undefined}>{children}</span>
      {pendingLabel && <span className="button-pending">{pendingLabel}</span>}
    </button>
  );
}
