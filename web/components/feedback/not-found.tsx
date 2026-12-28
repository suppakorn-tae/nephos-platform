// Renders the Flow 10 missing-resource state with recovery supplied by the owner.
"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "../ui/button.tsx";
import "./not-found.css";

type Props = {
  /** A label already visible to the caller, such as the text of the opened link. */
  requestedLabel?: string;
  icon?: ReactNode;
  listLabel: string;
  onBackToList: () => void;
  /** Supply only when the caller can search their accessible projects. */
  onSearchProjects?: () => void;
};

export function NotFound({ requestedLabel, icon, listLabel, onBackToList, onSearchProjects }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const explanationId = useId();

  useEffect(() => {
    // Announce the new state and start keyboard navigation before either recovery action.
    heading.current?.focus();
  }, [requestedLabel]);

  return <div className="not-found-panel">
    <div className="not-found-content">
      {icon && <div className="not-found-icon" aria-hidden="true">{icon}</div>}
      <h2 ref={heading} tabIndex={-1} aria-describedby={explanationId}>
        We can’t find {requestedLabel || "this resource"}
      </h2>
      <p id={explanationId}>It was deleted, or it’s in a project you’re not a member of.</p>
      <div className="not-found-actions">
        {onSearchProjects && <Button onClick={onSearchProjects}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
            <circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" />
          </svg>
          Search all projects
        </Button>}
        <Button variant="primary" onClick={onBackToList}>Back to {listLabel}</Button>
      </div>
    </div>
  </div>;
}
