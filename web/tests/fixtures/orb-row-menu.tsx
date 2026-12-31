// Mounts C2 in the shared shell with an owner that records action intents.
import { Bell, CircleHelp, Layers, LayoutGrid, Network, Server } from "lucide-react";
import { createRoot } from "react-dom/client";
import { OrbsListFrame, type ListOrbsOutput, type OrbRowAction } from "../../app/project/orbs/orbs-list";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import "./orbs-loading.css";

type FixtureData = {
  project: string;
  projectName: string;
  page: ListOrbsOutput;
  allowedByOrb?: Readonly<Partial<Record<string, readonly OrbRowAction["operation"][]>>>;
};

declare global {
  var orbRowMenuData: FixtureData;
  var orbRowMenuActions: OrbRowAction[];
}

function Fixture({ project, projectName, page, allowedByOrb }: FixtureData) {
  const phone = matchMedia("(width < 48rem)").matches;
  return <AppShell menuPlacement="rail" menu={!phone && <NavRail label="Compute"
    onActivate={(_, event) => event.preventDefault()}
    items={[
      { id: "orbs", label: "Orbs", href: "#orbs", icon: <Server size={16} />, current: "page", group: "Compute" },
      { id: "images", label: "Images", href: "#images", icon: <Layers size={16} />, group: "Compute" },
      { id: "devices", label: "Devices", href: "#devices", icon: <Network size={16} />, group: "Compute" },
    ]} flyout={{ service: { label: "Compute", icon: <span className="services-menu-icon" data-service="orbs" /> } }} />}
    services={!phone && <Button className="t7-shell-control"><LayoutGrid size={14} /> Services</Button>}
    project={<Button className="t7-shell-control">{projectName}</Button>}
    search={!phone && <Input className="t7-shell-search" aria-label="Search resources, services and docs"
      placeholder="Search resources, services and docs" readOnly />}
    cluster={!phone && <span className="t7-shell-cluster">1 node down</span>}
    notifications={!phone && <Button className="t7-shell-control" aria-label="Notifications"><Bell size={16} /></Button>}
    help={!phone && <Button className="t7-shell-control" aria-label="Help"><CircleHelp size={16} /></Button>}
    account={<Button className="t7-shell-control t7-shell-account" aria-label="Account">TK</Button>}>
    <OrbsListFrame request={{ project }} projectName={projectName} rowSlots={page.items.length}
      onBackToProject={() => {}} onFilter={() => {}} onCreateOrb={() => {}}
      rowActions={allowedByOrb && {
        allowedByOrb,
        onAction: action => globalThis.orbRowMenuActions.push(action),
      }}
      state={{
        kind: "ready",
        page,
        renderCells: orb => ({
          name: orb.name, status: orb.state[0].toUpperCase() + orb.state.slice(1), image: orb.image?.name,
          size: `${orb.size?.name} · ${orb.millivcpu / 1000} vCPU · ${orb.ram_mib / 1024} GiB`,
          privateIp: <code>{orb.interface?.private_ip ?? "—"}</code>,
          publicIp: <code>{orb.interface?.public_ip?.address ?? "—"}</code>,
          node: orb.home_node.name, created: orb.created_at.slice(0, 10),
        }),
      }} />
  </AppShell>;
}

globalThis.orbRowMenuActions = [];
createRoot(document.getElementById("fixture")!).render(<Fixture {...globalThis.orbRowMenuData} />);
