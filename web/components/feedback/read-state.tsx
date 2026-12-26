// Shared loading, empty and failed-read feedback for dashboard collections.
import type { ReactNode } from "react";
import { Alert } from "./alert.tsx";

export function Skeleton({ label }: { label: string }) {
  return <div className="read-skeleton">
    <p role="status">{label}</p>
    <div aria-hidden="true"><span /><span /><span /></div>
  </div>;
}

export function EmptyState({ message, action }: { message: string; action?: ReactNode }) {
  return <div className="read-state"><p role="status">{message}</p>{action}</div>;
}

export function ErrorState({ title, instruction, requestId, action }: {
  title: string;
  instruction: string;
  requestId?: string;
  action?: ReactNode;
}) {
  return <Alert tone="error" className="read-state read-error" action={action}>
    <p><strong>{title}</strong></p>
    <p>{instruction}</p>
    {requestId && <p>Request ID <code>{requestId}</code></p>}
  </Alert>;
}
