// Loads the signed-in project chrome and handles navigation, theme and sign-out.
"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { NavRail, type NavRailItem } from "../../../components/nav-rail";
import { ApiError, createClient } from "../../../data/client";
import type { Account, Project } from "../../../data/contract";
import { serviceCatalogue } from "../../account/services-menu";
import { SharedChrome } from "../../_chrome/app-frame";
import { ProjectSwitcher } from "../../projects/project-switcher";

const api = createClient();
// I1 defines the twelve service marks used by the rail.
const railServiceIds = new Set([
  "orbs", "sparks", "cubes", "volumes", "backups", "vpc", "dns", "monitoring", "audit-log", "project", "identity", "cluster",
]);
const railServices = serviceCatalogue.filter(({ id }) => railServiceIds.has(id)).map(({ id, label, href, group }) => ({
  id, label, href, group, icon: <span className="services-menu-icon" data-service={id} />,
}));
const projectPages = [
  { id: "overview", label: "Overview", glyph: "M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z" },
  { id: "operations", label: "Operations", glyph: "M4 12h4l3-7 3 14 3-7h3" },
  { id: "settings", label: "Settings", glyph: "M4 6h16M4 12h16M4 18h16M9 3v6m6 0v6m-6 0v6" },
].map(({ id, label, glyph }) => ({
  id, label, href: `/project/${id}/`, group: "Project pages",
  icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={glyph} /></svg>,
}));

const serviceForPage: Record<string, string> = {
  images: "orbs", devices: "orbs", snapshots: "volumes",
  "security-groups": "vpc", "public-ips": "vpc", "virtual-ips": "vpc",
  dashboards: "monitoring", alerts: "monitoring",
};

function railItems(pathname: string, projectId: string | null, isAdmin: boolean): NavRailItem[] {
  const path = pathname.endsWith("/") ? pathname : `${pathname}/`;
  const projectQuery = projectId ? `?${new URLSearchParams({ project: projectId })}` : "";
  const currentService = serviceForPage[path.split("/")[2]];

  return [...projectPages, ...railServices].map(item => {
    const href = item.id === "cluster" && !isAdmin ? null : item.href;
    return {
      ...item,
      href: href?.startsWith("/project/") ? `${href}${projectQuery}` : href,
      current: href === path ? "page" : item.id === currentService ? "location" : undefined,
    };
  });
}

function optionalReadFailure(error: unknown) {
  // A refused read hides the signed-in chrome. Other failures only affect their own slot.
  if (error instanceof ApiError && (error.status === 401 || error.status === 403)) throw error;
  return undefined;
}

export function ProjectChrome({ children, notifications }: { children: ReactNode; notifications: ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const [chrome, setChrome] = useState<{ account: Account; projects?: Project[] }>();

  useEffect(() => {
    const controller = new AbortController();
    // The page owns its read states, so a refused identity read leaves only the bare frame.
    async function readChrome() {
      const me = await api.getMe(controller.signal);
      const page = await api.listProjects({ page_size: 50, order_by: "name" }, controller.signal)
        .catch(optionalReadFailure);
      if (!controller.signal.aborted) setChrome({ account: me.account, projects: page?.items });
    }
    void readChrome().catch(() => controller.abort());
    return () => controller.abort();
  }, []);

  // The bell is independent of identity: G11 seeds its own CSRF token when it writes.
  const { account, projects } = chrome ?? { account: undefined, projects: undefined };
  const active = projects?.find(project => project.id === params.get("project"));

  function select(project: Project) {
    if (project.id === params.get("project")) return;
    const next = new URLSearchParams(params);
    next.set("project", project.id);
    // A resource, tab or editor from the previous project cannot carry over.
    next.delete("id");
    next.delete("tab");
    next.delete("view");
    router.push(`${pathname || "/project/overview/"}?${next}`);
  }

  return <SharedChrome
    account={account}
    projectId={params.get("project")}
    menu={<NavRail label="Project navigation" items={railItems(pathname, params.get("project"), account?.is_admin === true)}
      onActivate={(item, event) => {
        event.preventDefault();
        router.push(item.href);
      }} />}
    project={projects && <ProjectSwitcher projects={projects} accountId={account?.id ?? ""} active={active} select={select} />}
    notifications={notifications}
  >
    {children}
  </SharedChrome>;
}
