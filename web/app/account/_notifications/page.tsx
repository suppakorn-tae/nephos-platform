// Mounts the G11 panel and owner from the project header's bell.
"use client";

import { useSearchParams } from "next/navigation";
import { useId, useRef, useState } from "react";
import { Button } from "../../../components/ui/button";
import { NotificationsView } from "./notifications-view";
import { useNotifications } from "./use-notifications";

function Notifications({ titleId }: { titleId: string }) {
  const projectId = useSearchParams().get("project") ?? undefined;
  return <NotificationsView {...useNotifications()} projectId={projectId} titleId={titleId} now={new Date()} />;
}

export function NotificationsBell() {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);

  return <>
    <Button ref={trigger} className="notifications-trigger" aria-label="Notifications" title="Notifications"
      aria-expanded={open} aria-controls={id} popoverTarget={id}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
      </svg>
    </Button>
    <section id={id} ref={panel} className="notifications-panel notifications-popover" popover="auto"
      aria-labelledby={open ? id + "-title" : undefined} tabIndex={-1}
      onToggle={event => {
        const opened = event.newState === "open";
        setOpen(opened);
        if (opened) panel.current?.focus();
        else trigger.current?.focus();
      }}>
      {open && <Notifications titleId={id + "-title"} />}
    </section>
  </>;
}
