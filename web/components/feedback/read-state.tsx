// Shared loading, empty and failed-read feedback for dashboard collections.
import type { ReactNode } from "react";
import { Alert } from "./alert.tsx";

type SkeletonProps =
  | { layout?: "block" | "status"; label: string }
  | { layout: "shape"; className: string };

export function Skeleton(props: SkeletonProps) {
  if (props.layout === "shape") return <span className={props.className} aria-hidden="true" />;
  if (props.layout === "status") return <p role="status">{props.label}</p>;

  return <div className="read-skeleton">
    <p role="status">{props.label}</p>
    <div aria-hidden="true"><span /><span /><span /></div>
  </div>;
}

export function EmptyState({ message, action, icon, title }: {
  message: string;
  action?: ReactNode;
  icon?: ReactNode;
  title?: string;
}) {
  return <div className="read-state">
    {icon && <div className="read-state-icon" aria-hidden="true">{icon}</div>}
    {title && <p className="read-state-title">{title}</p>}
    <p role="status">{message}</p>
    {action}
  </div>;
}

export function ErrorState({ title, instruction, requestId, action, layout = "inline" }: {
  title: string;
  instruction: string;
  requestId?: string;
  action?: ReactNode;
  layout?: "inline" | "page";
}) {
  const page = layout === "page";
  const reference = requestId && <p>Request ID <code>{requestId}</code>{page && " · copy it if you report this"}</p>;
  return <Alert tone="error" className={page ? "read-state read-error read-error-page" : "read-state read-error"}
    action={page ? <>{action}{reference}</> : action}>
    {page && <span className="read-error-icon" aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3 22 21H2L12 3Zm0 6v5m0 3v.5" />
      </svg>
    </span>}
    {page ? <h2>{title}</h2> : <p><strong>{title}</strong></p>}
    <p>{instruction}</p>
    {!page && reference}
  </Alert>;
}
