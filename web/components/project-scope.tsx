// Resets route content and notifications when the browser's project scope changes.
"use client";

import { useSearchParams } from "next/navigation";
import { Fragment, useLayoutEffect } from "react";
import type { ReactNode } from "react";
import { useToasts } from "./feedback/toast.tsx";

export function ProjectScope({ children }: { children?: ReactNode }) {
  const project = useSearchParams().get("project") ?? "";
  const { clear } = useToasts();

  useLayoutEffect(() => clear, [clear, project]);

  return <Fragment key={project}>{children}</Fragment>;
}
