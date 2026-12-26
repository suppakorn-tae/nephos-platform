// Mounts O10 with the members owner; the view renders inside the route shell.
"use client";

import { Suspense } from "react";
import { MembersView } from "./members-view";
import { useMembers } from "./use-members";

function Members() {
  const members = useMembers();
  return <MembersView {...members} />;
}

export default function ProjectMembers() {
  // The owner reads the project scope from the query; Suspense keeps the static export honest.
  return <Suspense fallback={null}><Members /></Suspense>;
}
