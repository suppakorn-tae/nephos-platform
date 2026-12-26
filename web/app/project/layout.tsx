// Provides the notification bell above project routes without replacing their page landmarks.
import { Suspense, type ReactNode } from "react";
import { NotificationsBell } from "../account/_notifications/page";

export default function ProjectLayout({ children }: { children: ReactNode }) {
  return <>
    <header className="notifications-top-bar">
      <a href="/projects/" aria-label="Nephos home">
        <img src="/nephos.svg" width="88" height="20" alt="" />
      </a>
      <Suspense><NotificationsBell /></Suspense>
    </header>
    {children}
  </>;
}
