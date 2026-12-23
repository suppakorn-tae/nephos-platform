// Shared loading, empty and failed-read feedback for dashboard collections.
import type { ReactNode } from "react";

export function Skeleton({ label }: { label: string }) {
  return <div className="read-skeleton">
    <p role="status">{label}</p>
    <div aria-hidden="true"><span /><span /><span /></div>
  </div>;
}

export function EmptyState({ message, action }: { message: string; action?: ReactNode }) {
  return <div className="read-state"><p role="status">{message}</p>{action}</div>;
}

export function ErrorState({ title, instruction, requestId }: {
  title: string;
  instruction: string;
  requestId?: string;
}) {
  return <div className="read-state read-error" role="alert">
    <p><strong>{title}</strong></p>
    <p>{instruction}</p>
    {requestId && <p>Request ID <code>{requestId}</code></p>}
  </div>;
}
