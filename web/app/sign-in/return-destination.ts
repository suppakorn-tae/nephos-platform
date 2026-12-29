// Validates the dashboard destination carried through G1 after session expiry.
const projectsPath = "/projects/";

// Keep this list in sync with the protected pages in the static export.
export const dashboardReturnPaths: readonly string[] = [
  projectsPath,
  "/account/profile/", "/account/ssh-keys/",
  "/admin/audit/", "/admin/backups/", "/admin/devices/", "/admin/images/",
  "/admin/network/", "/admin/nodes/", "/admin/overview/", "/admin/placement/",
  "/admin/pools/", "/admin/projects/", "/admin/quota-defaults/", "/admin/recipes/",
  "/admin/settings/", "/admin/sign-in/", "/admin/sizes/", "/admin/users/",
  "/project/activity/", "/project/alerts/", "/project/backups/", "/project/dashboards/",
  "/project/devices/", "/project/dns/", "/project/images/", "/project/members/",
  "/project/metrics/", "/project/operations/", "/project/orbs/", "/project/overview/",
  "/project/public-ips/", "/project/quotas/", "/project/security-groups/", "/project/settings/",
  "/project/snapshots/", "/project/virtual-ips/", "/project/volumes/", "/project/vpcs/",
];

export function signInDestination({ origin, search }: Pick<Location, "origin" | "search">) {
  const destination = new URLSearchParams(search).get("return_to");
  if (!destination) return projectsPath;
  const [path] = destination.split(/[?#]/, 1);
  const exportPath = path.endsWith("/") ? path : `${path}/`;
  if (!dashboardReturnPaths.includes(exportPath)) return projectsPath;
  const url = new URL(destination, origin);
  if (url.origin !== origin || url.pathname !== path) return projectsPath;
  return exportPath + url.search;
}
