// Mounts G17 with the dashboard owner; the view renders inside the route shell.
"use client";

import { Suspense } from "react";
import { DashboardView } from "./dashboard-view";
import { useProjectDashboard } from "./use-project-dashboard";

function Dashboard() {
  const dashboard = useProjectDashboard();
  return <DashboardView {...dashboard} />;
}

export default function ProjectOverview() {
  // The owner reads the project scope from the query; Suspense keeps the static export honest.
  return <Suspense fallback={null}><Dashboard /></Suspense>;
}
