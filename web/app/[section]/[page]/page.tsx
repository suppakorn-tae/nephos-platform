// Expands the finite MVP 1 account, project and admin shells at build time.
import { notFound } from "next/navigation";
import { RouteShell } from "../../../components/route-shell";
import { AppFrame } from "../../_chrome/app-frame";

// Browser paths are defined in docs/design/handoff.md.
const sections: Record<string, Record<string, string>> = {
  account: {
    // account/profile has its own route (app/account/profile/page.tsx).
    // account/ssh-keys has its own route (app/account/ssh-keys/page.tsx).
  },
  project: {
    // project/overview has its own route (app/project/overview/page.tsx).
    // project/members has its own route (app/project/members/page.tsx).
    operations: "Operations",
    quotas: "Quotas",
    // project/settings has its own route (app/project/settings/page.tsx).
    orbs: "Orbs",
    images: "Images",
    devices: "Devices",
    volumes: "Volumes",
    snapshots: "Snapshots",
    backups: "Backups",
    vpcs: "VPCs",
    "security-groups": "Security groups",
    "public-ips": "Public IPs",
    "virtual-ips": "Virtual IPs",
    dns: "DNS",
    metrics: "Metrics",
    dashboards: "Dashboards",
    alerts: "Alerts",
    activity: "Activity",
  },
  admin: {
    // admin/overview has its own route (app/admin/overview/page.tsx).
    // admin/nodes has its own route (app/admin/nodes/page.tsx).
    pools: "Storage pools",
    // admin/settings has its own route (app/admin/settings/page.tsx).
    // admin/users has its own route (app/admin/users/page.tsx).
    // admin/projects has its own route (app/admin/projects/page.tsx).
    // admin/quota-defaults has its own route (app/admin/quota-defaults/page.tsx).
    // admin/sizes has its own route (app/admin/sizes/page.tsx).
    // admin/images has its own route (app/admin/images/page.tsx).
    // admin/recipes has its own route (app/admin/recipes/page.tsx).
    // admin/devices has its own route (app/admin/devices/page.tsx).
    network: "Network",
    backups: "Backups",
    audit: "Audit log",
  },
};

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.entries(sections).flatMap(([section, pages]) =>
    Object.keys(pages).map(page => ({ section, page })));
}

export default async function Page({ params }: { params: Promise<{ section: string; page: string }> }) {
  const { section, page } = await params;
  const pages = sections[section];
  if (!Object.hasOwn(sections, section) || !Object.hasOwn(pages, page)) notFound();
  const shell = <RouteShell title={pages[page]} />;
  // These placeholders live outside app/admin and app/account, so their group layouts
  // never wrap them; the F6 frame is mounted here for those two sections.
  if (section === "admin" || section === "account") {
    return <AppFrame group={section}>{shell}</AppFrame>;
  }
  return shell;
}
