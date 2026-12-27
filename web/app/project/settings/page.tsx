// Mounts O15 for the project selected by the static route’s query string.
"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { validId } from "../../../data/client";
import { SettingsView } from "./settings-view";
import { useProjectSettings } from "./use-project-settings";

function ProjectSettings({ projectId }: { projectId?: string }) {
  const router = useRouter();
  const settings = useProjectSettings(projectId, () => router.replace("/projects/"));
  return <SettingsView projectId={projectId} settings={settings} />;
}

function SettingsRoute() {
  const project = useSearchParams().get("project");
  const projectId = validId(project) ? project.toLowerCase() : undefined;
  return <ProjectSettings key={projectId} projectId={projectId} />;
}

export default function SettingsPage() {
  return <Suspense fallback={null}><SettingsRoute /></Suspense>;
}
