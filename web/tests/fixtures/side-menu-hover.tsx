// Mounts the service flyout over a synthetic resource list in the shared shell.
import { Bell, ChevronDown, CircleHelp, Cpu, Layers, LayoutGrid, Plus, RefreshCw, Server, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { AppShell } from "../../components/app-shell.tsx";
import { NavRail, type NavRailItem } from "../../components/nav-rail.tsx";
import { Button } from "../../components/ui/button.tsx";
import { Input } from "../../components/ui/input.tsx";
import { StatusBadge } from "../../components/ui/status-badge.tsx";
import "../../app/account/services-menu.css";

const icons = { resources: Server, images: Layers, devices: Cpu, admin: ShieldCheck };
const variants = { Running: "success", Unknown: "warning", Stopped: "neutral", Failed: "error" } as const;

export type SideMenuData = {
  service: { label: string; icon: string; plural: string };
  project: string;
  initials: string;
  canPin: boolean;
  items: readonly (Omit<NavRailItem, "icon"> & { icon: keyof typeof icons })[];
  resources: readonly {
    name: string;
    status: keyof typeof variants;
    image: string;
    size: string;
    privateIp: string;
    publicIp: string;
    node: string;
    created: string;
  }[];
};

export function SideMenuFixture({ data, pinHint = false, initialPinned, onOpenChange, onPin, onPinnedChange, onActivate }: {
  data: SideMenuData;
  pinHint?: boolean;
  initialPinned?: boolean;
  onOpenChange: (open: boolean) => void;
  onPin: () => void;
  onPinnedChange?: (pinned: boolean) => void;
  onActivate: (id: string, href: string) => void;
}) {
  const { service, project, initials, canPin, items, resources } = data;
  const [pinned, setPinned] = useState(initialPinned);
  const [active, setActive] = useState<string>();
  const entries = items.map(({ icon, ...item }) => {
    const Icon = icons[icon];
    return { ...item, icon: <Icon size={16} />, current: active ? (active === item.id ? "page" as const : undefined) : item.current };
  });
  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Service navigation" items={entries}
      flyout={{
        service: { label: service.label, icon: <span className="services-menu-icon" data-service={service.icon} /> },
        footerGroup: "Administration",
        onOpenChange,
        ...(pinHint ? { canPin, onPin } : { onPin: canPin ? onPin : undefined }),
        ...(pinned !== undefined && {
          pinned,
          onPinnedChange(next: boolean) {
            setPinned(next);
            onPinnedChange?.(next);
          },
        }),
      }}
      onActivate={(item, event) => {
        event.preventDefault();
        if (pinned !== undefined) setActive(item.id);
        onActivate(item.id, item.href);
      }} />}
    services={<span className="t2-fixture-services"><LayoutGrid size={16} aria-hidden="true" /> Services</span>}
    project={<span className="t2-fixture-project">{project}</span>}
    search={<Input className="t2-fixture-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" />}
    cluster={<StatusBadge variant="warning">1 node down</StatusBadge>}
    notifications={<Bell size={16} aria-label="Notifications" />}
    help={<CircleHelp size={16} aria-label="Help" />}
    account={<span className="t2-fixture-account" aria-label="Account">{initials}</span>}>
    <main className="route-shell t2-fixture">
      <h1>{service.plural} ({resources.length})</h1>
      <p>Virtual machines in this project. Each Orb runs on one node.</p>
      <section className="t2-fixture-panel" aria-label={service.plural}>
        <div className="t2-fixture-actions">
          <Button aria-label="Refresh"><RefreshCw size={14} /></Button>
          <Button>Actions <ChevronDown size={14} /></Button>
          <Button variant="primary"><Plus size={14} /> Create {service.label}</Button>
        </div>
        <div className="t2-fixture-filters">
          <Input aria-label="Filter by name, IP or label" placeholder="Filter by name, IP or label" />
          <Button>Status <ChevronDown size={14} /></Button>
          <Button>Node <ChevronDown size={14} /></Button>
        </div>
        <div className="t2-fixture-table" role="region" aria-label="Resource rows" tabIndex={0}>
          <table>
            <thead><tr>{["Name", "Status", "Image", "Size", "Private IP", "Pseudo public IP", "Node", "Created"].map(
              column => <th key={column} scope="col">{column}</th>,
            )}</tr></thead>
            <tbody>{resources.map(row => <tr key={row.name}>
              <td>{row.name}</td>
              <td><StatusBadge variant={variants[row.status]}>{row.status}</StatusBadge></td>
              <td>{row.image}</td><td>{row.size}</td>
              <td><code>{row.privateIp}</code></td><td><code>{row.publicIp}</code></td>
              <td>{row.node}</td><td>{row.created}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <footer>1–{resources.length} of {resources.length}</footer>
      </section>
    </main>
  </AppShell>;
}
