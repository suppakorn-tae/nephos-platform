// Flow 10 page state. The owner supplies a validated request ID and the failed read's retry.
import { Button } from "../ui/button.tsx";
import { ErrorState } from "./read-state.tsx";
import "./load-error.css";

type Props = {
  title: string;
  instruction: string;
  requestId?: string;
  /** Supply only while permitted to repeat the failed read. */
  onRetryRead?: () => void;
};

function RefreshIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 4v5h-5M4 20v-5h5M4 9a8 8 0 0 1 13-4l3 4M4 15l3 4a8 8 0 0 0 13-4" />
  </svg>;
}

export function LoadError({ onRetryRead, ...failure }: Props) {
  return <div className="load-error-panel">
    {onRetryRead && <Button className="load-error-refresh" aria-label="Refresh" onClick={onRetryRead}>
      <RefreshIcon />
    </Button>}
    <ErrorState {...failure} layout="page" action={onRetryRead && <Button onClick={onRetryRead}>
      <RefreshIcon /> Try again
    </Button>} />
  </div>;
}
