// Mounts the shared chrome around each project page.
import { Suspense, type ReactNode } from "react";
import { AppShell } from "../../components/app-shell";
import { NotificationsBell } from "../account/_notifications/page";
import { ProjectChrome } from "./_chrome/project-chrome";

export default function ProjectLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<AppShell>{children}</AppShell>}>
    <ProjectChrome notifications={<Suspense><NotificationsBell /></Suspense>}>
      {children}
    </ProjectChrome>
  </Suspense>;
}
