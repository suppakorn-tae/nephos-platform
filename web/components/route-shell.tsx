// Keeps the route heading in the static export and resolves browser scope under Suspense.
import { Suspense } from "react";
import type { ReactNode } from "react";
import { Skeleton } from "./feedback/read-state";
import { ProjectScope } from "./project-scope";

export function RouteShell({ title, children }: { title: string; children?: ReactNode }) {
  return <main className="route-shell">
    <h1>{title}</h1>
    <Suspense fallback={<Skeleton label="Loading…" />}>
      <ProjectScope>{children}</ProjectScope>
    </Suspense>
  </main>;
}
