// Provides the dashboard route landmark and resolves project scope where applicable.
import { Suspense } from "react";
import type { ReactNode } from "react";
import { Skeleton } from "./feedback/read-state.tsx";
import { ProjectScope } from "./project-scope.tsx";
import { cn } from "../lib/utils.ts";

export function RouteShell({ title, scope = "project", className, children }: {
  title?: string;
  scope?: "public" | "project";
  className?: string;
  children?: ReactNode;
}) {
  return <main className={cn("route-shell", className)}>
    {title && <h1>{title}</h1>}
    {scope === "public" ? children : (
      <Suspense fallback={<Skeleton label="Loading…" />}>
        <ProjectScope>{children}</ProjectScope>
      </Suspense>
    )}
  </main>;
}
