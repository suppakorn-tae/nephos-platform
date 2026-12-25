// Renders persistent notices near the affected content, with optional recovery.
import type { ReactNode } from "react";

type Props = {
  children: ReactNode;
  action?: ReactNode;
  tone?: "info" | "warning" | "error";
  className?: string;
};

export function Alert({ children, action, tone = "info", className }: Props) {
  return <div className={className ?? "feedback-alert"} data-tone={tone}>
    <div role={tone === "error" ? "alert" : "status"}>{children}</div>
    {action}
  </div>;
}
