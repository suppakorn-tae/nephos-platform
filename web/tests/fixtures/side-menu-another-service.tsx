// Mounts T5 through the real Services picker with a synthetic local navigation owner.
import { Bell, CircleHelp, ExternalLink, LayoutGrid, MoveHorizontal, Server, ShieldCheck } from "lucide-react";
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { SecurityGroupActions } from "../../app/project/security-groups/security-group-actions";
import { AppShell } from "../../components/app-shell";
import { NavRail, type NavRailService } from "../../components/nav-rail";
import { Input } from "../../components/ui/input";
import { StatusBadge } from "../../components/ui/status-badge";
import { alternate, reference } from "./security-group-actions";
import "./side-menu-another-service.css";

declare global {
  var t5Events: Array<{ service: string } | { route: string; href: string } | { pinned: boolean }>;
}

const serviceIcon = (id: string) => <span className="services-menu-icon" data-service={id} />;
const administration = (allowed: boolean) => ({
  id: "admin", label: "Administration", href: allowed ? "#admin" : null, group: "Administration", icon: <ShieldCheck size={16} />,
});

function Fixture({ viewer }: { viewer: boolean }) {
  const data = viewer ? alternate : reference;
  const catalogue = serviceCatalogue.filter(({ id }) => ["orbs", "vpc", "peering", "sparks"].includes(id));
  const services = {
    orbs: {
      id: "orbs", label: "Orb", icon: serviceIcon("orbs"),
      items: [{ id: "orbs", label: "Orbs", href: "#orbs", group: "Compute", icon: <Server size={16} /> }, administration(!viewer)],
    },
    vpc: {
      id: "vpc", label: "VPC", icon: serviceIcon("vpc"),
      items: [
        { id: "vpcs", label: "VPCs", href: "#vpcs", group: "Networking", icon: <LayoutGrid size={16} /> },
        { id: "groups", label: "Security groups", href: "#groups", group: "Networking", icon: <ShieldCheck size={16} /> },
        { id: "public-ips", label: "Pseudo public IPs", href: viewer ? null : "#public-ips", group: "Networking", icon: <ExternalLink size={16} /> },
        { id: "virtual-ips", label: "Virtual IPs", href: "#virtual-ips", group: "Networking", icon: <MoveHorizontal size={16} /> },
        ...(viewer ? [
          { id: "peering", label: "Peering", href: null, group: "Networking", icon: <MoveHorizontal size={16} /> },
          { id: "tokens", label: "API tokens", href: null, group: "Networking", icon: <ShieldCheck size={16} /> },
        ] : []),
        administration(!viewer),
      ],
    },
  } satisfies Record<string, NavRailService>;
  const [selection, setSelection] = useState<{ service: keyof typeof services; route: string }>({ service: "orbs", route: "orbs" });
  const [pinned, setPinned] = useState(false);
  const active = services[selection.service];
  const activeItem = active.items.find(item => item.id === selection.route);

  return <AppShell menuPlacement="rail"
    services={<ServicesMenu catalogue={catalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onToggleFavorite={() => {}}
      onActivate={(id, event) => {
        if (!event || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        if (id !== "orbs" && id !== "vpc") return;
        event.preventDefault();
        globalThis.t5Events.push({ service: id });
        setSelection({ service: id, route: id === "vpc" ? (viewer ? "vpcs" : "groups") : "orbs" });
      }} />}
    menu={<NavRail label="Service navigation" flyout={{
      service: {
        ...active,
        items: active.items.map(item => ({ ...item, current: item.id === selection.route ? "page" : undefined })),
      },
      footerGroup: "Administration",
      canPin: true,
      pinned,
      onPinnedChange: next => { setPinned(next); globalThis.t5Events.push({ pinned: next }); },
    }} onActivate={(item, event) => {
      event.preventDefault();
      globalThis.t5Events.push({ route: item.id, href: item.href });
      setSelection({ ...selection, route: item.id });
    }} />}
    project={<span className="t5-fixture-project">{data.project.name} · {viewer ? "Field operations" : "Model training"}</span>}
    search={<Input className="t5-fixture-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" />}
    cluster={<StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={<Bell size={16} aria-label="Notifications" />}
    help={<CircleHelp size={16} aria-label="Help" />}
    account={<span className="t5-fixture-account" aria-label="Account">{viewer ? "ML" : "TK"}</span>}>
    {selection.route === "groups" ? <SecurityGroupActions project={data.project} groups={data.groups}
      onCreate={viewer ? undefined : () => {}} />
      : <main className="route-shell"><h1>{activeItem?.label}</h1></main>}
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture viewer={new URLSearchParams(location.search).has("viewer")} />);
