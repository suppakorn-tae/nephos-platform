// Loads the signed-in project chrome and handles navigation, theme and sign-out.
"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { AppShell } from "../../../components/app-shell";
import { createSubmitGuard } from "../../../components/forms/submit-guard";
import { NavRail, type NavRailItem } from "../../../components/nav-rail";
import { ApiError, createClient } from "../../../data/client";
import type { Account, Project } from "../../../data/contract";
import { AccountMenu, type AccountMenuDestination, type AccountMenuTheme } from "../../account/account-menu";
import { ProjectServicesMenu, serviceCatalogue } from "../../account/services-menu";
import { ProjectClusterMenu } from "../../admin/cluster-menu";
import { ProjectSwitcher } from "../../projects/project-switcher";

const api = createClient();
const accountPaths: Record<AccountMenuDestination, string> = {
  profile: "/account/profile/",
  "ssh-keys": "/account/ssh-keys/",
  administration: "/admin/overview/",
};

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

function useTheme() {
  const [theme, setTheme] = useState<AccountMenuTheme>("auto");

  useEffect(() => {
    // The document bootstrap has already applied any persisted light or dark override.
    const preference = document.documentElement.dataset.theme;
    if (preference === "light" || preference === "dark") setTheme(preference);
  }, []);

  function changeTheme(preference: AccountMenuTheme) {
    const root = document.documentElement;
    if (preference === "auto") delete root.dataset.theme;
    else root.dataset.theme = preference;
    setTheme(preference);
    try {
      localStorage.setItem("nephos.theme", preference);
    } catch {
      // The current document can still use the preference with storage blocked.
    }
  }

  return { theme, changeTheme };
}

export function ProjectChrome({ children, notifications }: { children: ReactNode; notifications: ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const { theme, changeTheme } = useTheme();
  const [chrome, setChrome] = useState<{ account: Account; projects?: Project[] }>();
  const [signOutPending, setSignOutPending] = useState(false);
  const [signOutError, setSignOutError] = useState<string>();
  const [submitSignOut] = useState(() => createSubmitGuard(setSignOutPending));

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

  function signOut() {
    void submitSignOut(async () => {
      setSignOutError(undefined);
      try {
        // The session read seeds the client's CSRF token before the unsafe logout.
        await api.getSession();
        await api.logout();
        window.location.assign("/sign-in/");
      } catch {
        setSignOutError("Couldn't sign out. Try again.");
      }
    });
  }

  return <AppShell
    logoHref="/projects/"
    menuPlacement="rail"
    menu={<NavRail label="Project navigation" items={railItems(pathname, params.get("project"), account?.is_admin === true)}
      onActivate={(item, event) => {
        event.preventDefault();
        router.push(item.href);
      }} />}
    services={<ProjectServicesMenu projectId={params.get("project")} isAdmin={account?.is_admin === true} />}
    project={projects && <ProjectSwitcher projects={projects} accountId={account?.id ?? ""} active={active} select={select} />}
    cluster={<ProjectClusterMenu isAdmin={account?.is_admin === true} />}
    notifications={notifications}
    account={account && <AccountMenu account={account} theme={theme} onThemeChange={changeTheme}
      signOutPending={signOutPending} signOutError={signOutError} onSignOut={signOut}
      onNavigate={destination => {
        if (destination !== "administration" || account.is_admin) router.push(accountPaths[destination]);
      }} />}
  >
    {children}
  </AppShell>;
}
