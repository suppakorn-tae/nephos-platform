// Shared F6 chrome for signed-in routes and the admin/account frame.
"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { AppShell } from "../../components/app-shell";
import { SignedOut } from "../../components/feedback/signed-out";
import { createSubmitGuard } from "../../components/forms/submit-guard";
import { NavRail, type NavRailItem } from "../../components/nav-rail";
import { ApiError, createClient } from "../../data/client";
import type { Account } from "../../data/contract";
import { AccountMenu, type AccountMenuDestination, type AccountMenuTheme } from "../account/account-menu";
import { ProjectServicesMenu } from "../account/services-menu";
import { ProjectClusterMenu } from "../admin/cluster-menu";

const api = createClient();
const accountPaths: Record<AccountMenuDestination, string> = {
  profile: "/account/profile/", "ssh-keys": "/account/ssh-keys/", administration: "/admin/overview/",
};

function sessionEnded(error: unknown) {
  return error instanceof ApiError && error.status === 401;
}

function goToSignIn() {
  window.location.replace("/sign-in/");
}

function recoverSession() {
  const { pathname, search } = window.location;
  const params = new URLSearchParams({ return_to: pathname + search });
  window.location.replace(`/sign-in/?${params}`);
}

const SessionRecoveryContext = createContext<(error: unknown) => void>(() => {});

export function useSessionRecovery() {
  return useContext(SessionRecoveryContext);
}

export function SharedChrome({ account, projectId, menu, project, notifications, children }: {
  account?: Account; projectId: string | null; menu: ReactNode; project?: ReactNode;
  notifications?: ReactNode; children: ReactNode;
}) {
  const router = useRouter();
  const [theme, setTheme] = useState<AccountMenuTheme>("auto");
  const [signOutPending, setSignOutPending] = useState(false);
  const [signOutError, setSignOutError] = useState<string>();
  const [signedOut, setSignedOut] = useState(false);
  const [submitSignOut] = useState(() => createSubmitGuard(setSignOutPending));
  const reportReadFailure = useCallback((error: unknown) => {
    if (sessionEnded(error)) setSignedOut(true);
  }, []);
  const accountId = account?.id;
  useEffect(() => {
    const preference = document.documentElement.dataset.theme;
    if (preference === "light" || preference === "dark") setTheme(preference);
  }, []);
  useEffect(() => {
    if (!accountId || signedOut || signOutPending) return;
    const controller = new AbortController();
    let checking = false;

    // A tab can outlive its session. Returning to it only reads the current session.
    async function checkSession() {
      if (checking) return;
      checking = true;
      try {
        const session = await api.getSession(controller.signal);
        if (!controller.signal.aborted && session.account.id !== accountId) setSignedOut(true);
      } catch (error) {
        if (!controller.signal.aborted && sessionEnded(error)) setSignedOut(true);
      } finally {
        checking = false;
      }
    }
    function restorePage(event: PageTransitionEvent) {
      if (event.persisted) void checkSession();
    }
    window.addEventListener("focus", checkSession);
    window.addEventListener("pageshow", restorePage);
    return () => {
      controller.abort();
      window.removeEventListener("focus", checkSession);
      window.removeEventListener("pageshow", restorePage);
    };
  }, [accountId, signedOut, signOutPending]);
  function changeTheme(preference: AccountMenuTheme) {
    const root = document.documentElement;
    if (preference === "auto") delete root.dataset.theme;
    else root.dataset.theme = preference;
    setTheme(preference);
    try { localStorage.setItem("nephos.theme", preference); } catch { /* The current document still uses the preference. */ }
  }
  function signOut() {
    if (!accountId || signedOut) return;
    void submitSignOut(async () => {
      setSignOutError(undefined);
      try {
        const session = await api.getSession();
        if (session.account.id !== accountId) {
          setSignedOut(true);
          return;
        }
        await api.logout();
        goToSignIn();
      } catch (error) {
        if (sessionEnded(error)) setSignedOut(true);
        else setSignOutError("Couldn't sign out. Try again.");
      }
    });
  }
  return <><AppShell logoHref="/projects/" menuPlacement="rail" menu={menu}
    services={<ProjectServicesMenu projectId={projectId} isAdmin={account?.is_admin === true} />}
    project={project} cluster={<ProjectClusterMenu isAdmin={account?.is_admin === true} />}
    notifications={notifications}
    account={account && <AccountMenu account={account} theme={theme} onThemeChange={changeTheme}
      signOutPending={signOutPending} signOutError={signOutError} onSignOut={signOut}
      onNavigate={destination => {
        if (destination !== "administration" || account.is_admin) router.push(accountPaths[destination]);
      }} />}>
    <SessionRecoveryContext value={reportReadFailure}>{children}</SessionRecoveryContext>
  </AppShell>
    {signedOut && <SignedOut onSignIn={recoverSession} />}
  </>;
}

const adminPages = [
  ["Overview", "/admin/overview/", "M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z"],
  ["Nodes", "/admin/nodes/", "M4 4h16v6H4zm0 10h16v6H4z"],
  ["Pools", "/admin/pools/", "M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h6v6h-6z"],
  ["Placement", "/admin/placement/", "M4 6h16M4 12h16M4 18h16"],
  ["Projects", "/admin/projects/", "M3 5h7l2 2h9v12H3z"],
  ["Quota defaults", "/admin/quota-defaults/", "M4 20V10h4v10m4 0V4h4v16m4 0v-7h2v7"],
  ["Settings", "/admin/settings/", "M4 6h16M4 12h16M4 18h16M9 3v6m6 0v6m-6 0v6"],
  ["Sign-in", "/admin/sign-in/", "M10 4h9v16h-9M3 12h12m-4-4 4 4-4 4"],
  ["Sizes", "/admin/sizes/", "M4 18V6h16v12z"],
  ["Images", "/admin/images/", "M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4"],
  ["Recipes", "/admin/recipes/", "M5 4h14v16H5zM8 8h8M8 12h8"],
  ["Devices", "/admin/devices/", "M4 5h16v14H4zM8 9h8"],
  ["Network", "/admin/network/", "M12 3v7M5 20v-6h14v6M5 14l7-4 7 4"],
  ["Backups", "/admin/backups/", "M4 7h16v12H4zM8 4h8M8 11h8"],
  ["Audit", "/admin/audit/", "M5 4h14v16H5zM8 8h8M8 12h8M8 16h8"],
  ["Users", "/admin/users/", "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 20a8 8 0 0 1 16 0"],
] as const;
const accountPages = [
  ["Profile", "/account/profile/", "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 20a8 8 0 0 1 16 0"],
  ["SSH keys", "/account/ssh-keys/", "M14 7a4 4 0 1 1 3 4l-8 8H5v-4l8-8"],
  ["Projects", "/projects/", "M3 5h7l2 2h9v12H3z"],
] as const;

export function frameRailItems(pathname: string, group: "admin" | "account"): NavRailItem[] {
  const path = pathname.endsWith("/") ? pathname : `${pathname}/`;
  return (group === "admin" ? adminPages : accountPages).map(([label, href, glyph]) => ({
    id: href, label, href, group: group === "admin" ? "Administration" : "Account",
    current: path === href ? "page" : undefined,
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={glyph} /></svg>,
  }));
}

export function AppFrame({ children, group }: { children: ReactNode; group: "admin" | "account" }) {
  const pathname = usePathname();
  const router = useRouter();
  const [account, setAccount] = useState<Account>();
  useEffect(() => {
    const controller = new AbortController();
    void api.getMe(controller.signal).then(me => {
      if (!controller.signal.aborted) setAccount(me.account);
    }).catch(() => controller.abort());
    return () => controller.abort();
  }, []);
  return <SharedChrome account={account} projectId={null}
    menu={<NavRail label={group === "admin" ? "Administration navigation" : "Account navigation"}
      items={frameRailItems(pathname, group)} onActivate={(item, event) => {
        event.preventDefault(); router.push(item.href);
      }} />}>
    {children}
  </SharedChrome>;
}
