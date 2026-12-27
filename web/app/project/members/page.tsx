// Mounts the members owner for the selected project inside the static route.
"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { MembersView } from "./members-view";
import { useMembers } from "./use-members";

function Members({ projectId }: { projectId: string }) {
  const members = useMembers(projectId);
  return <MembersView {...members} />;
}

function ProjectScope() {
  const projectId = useSearchParams().get("project") ?? "";
  return <Members key={projectId} projectId={projectId} />;
}

export default function ProjectMembers() {
  return <Suspense fallback={null}><ProjectScope /></Suspense>;
}
